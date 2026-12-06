import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { assertServer, serverSecret } from './access';

const MAX_GUIDE_LENGTH = 200_000;

/** A stored plan for this exact request, or null. */
export const get = query({
  args: { secret: serverSecret, key: v.string() },
  handler: async (ctx, { secret, key }) => {
    assertServer(secret);
    const row = await ctx.db
      .query('guides')
      .withIndex('by_key', (q) => q.eq('key', key))
      .unique();
    return row && row.expiresAt > Date.now() ? row.guide : null;
  },
});

export const put = mutation({
  args: {
    secret: serverSecret,
    key: v.string(),
    guide: v.string(),
    ttlSeconds: v.number(),
  },
  handler: async (ctx, { secret, key, guide, ttlSeconds }) => {
    assertServer(secret);
    if (guide.length > MAX_GUIDE_LENGTH) throw new Error('Guide too large');
    const expiresAt = Date.now() + ttlSeconds * 1000;
    const existing = await ctx.db
      .query('guides')
      .withIndex('by_key', (q) => q.eq('key', key))
      .unique();
    if (existing) await ctx.db.patch(existing._id, { guide, expiresAt });
    else await ctx.db.insert('guides', { key, guide, expiresAt });
  },
});
