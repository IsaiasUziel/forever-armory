import { vDiscordProfile } from '@convex-dev/auth/methods/discord/server';
import { getAuthUserId } from '@convex-dev/auth/server';
import { v } from 'convex/values';
import { components } from './_generated/api';
import { internalMutation, mutation } from './_generated/server';

const method = v.object({ name: v.literal('discord'), profile: vDiscordProfile });

export const createFromDiscord = internalMutation({
  args: { method },
  returns: v.id('users'),
  handler: (ctx, { method: { profile } }) => ctx.db.insert('users', { name: profile.name }),
});

export const refreshFromDiscord = internalMutation({
  args: { method, userId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { method: { profile }, userId }) => {
    const user = await ctx.db.get(userId);
    if (user && user.name !== profile.name) await ctx.db.patch(userId, { name: profile.name });
    return null;
  },
});

export const deleteAccount = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const saves = await ctx.db
      .query('saves')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect();
    for (const save of saves) await ctx.db.delete(save._id);
    await ctx.runMutation(components.authDiscord.provider.deleteUser, { userId });
    const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId });
    await ctx.runMutation(components.auth.public.revokeSessions, {
      sessionIds: sessions.map(({ sessionId }) => sessionId),
    });
    await ctx.db.delete(userId);
    return null;
  },
});
