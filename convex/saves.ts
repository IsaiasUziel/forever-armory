import { getAuthUserId } from '@convex-dev/auth/server';
import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { saveKind } from './schema';

const MAX_SAVES = 300;
const MAX_KEY_LENGTH = 200;
const MAX_VALUE_LENGTH = 4000;

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    const user = userId && (await ctx.db.get(userId));
    if (!user) return null;
    const rows = await ctx.db
      .query('saves')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect();
    return {
      user: { id: user._id, name: user.name },
      saves: rows.map(({ kind, key, value }) => ({ kind, key, value })),
    };
  },
});

export const replace = mutation({
  args: {
    kind: saveKind,
    key: v.string(),
    expected: v.union(v.string(), v.null()),
    value: v.union(v.string(), v.null()),
  },
  returns: v.union(
    v.literal('stored'),
    v.literal('stale'),
    v.literal('refused'),
    v.literal('signed-out'),
  ),
  handler: async (ctx, { kind, key, expected, value }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return 'signed-out';
    if (key.length > MAX_KEY_LENGTH || (value?.length ?? 0) > MAX_VALUE_LENGTH) return 'refused';
    const saved = await ctx.db
      .query('saves')
      .withIndex('by_user', (q) => q.eq('userId', userId).eq('kind', kind).eq('key', key))
      .unique();
    if ((saved?.value ?? null) !== expected) return 'stale';
    if (saved && value === null) await ctx.db.delete(saved._id);
    else if (saved && value !== null) await ctx.db.patch(saved._id, { value });
    else if (value !== null) {
      const rows = await ctx.db
        .query('saves')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(MAX_SAVES);
      if (rows.length >= MAX_SAVES) return 'refused';
      await ctx.db.insert('saves', { userId, kind, key, value });
    }
    return 'stored';
  },
});
