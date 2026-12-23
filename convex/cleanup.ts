import { internal } from './_generated/api';
import { internalMutation } from './_generated/server';

const BATCH = 500;
const DAY_MS = 86_400_000;
const STATS_DAYS = 180;

export const purge = internalMutation({
  args: {},
  handler: async (ctx) => {
    const today = Math.floor(Date.now() / DAY_MS);
    const visits = await ctx.db
      .query('searchVisits')
      .withIndex('by_day', (q) => q.lt('day', today - 1))
      .take(BATCH);
    const guides = await ctx.db
      .query('guides')
      .withIndex('by_expiry', (q) => q.lt('expiresAt', Date.now()))
      .take(BATCH);
    const oldest = new Date(Date.now() - STATS_DAYS * DAY_MS).toISOString().slice(0, 10);
    const stats = await ctx.db
      .query('guideStats')
      .withIndex('by_day', (q) => q.lt('day', oldest))
      .take(BATCH);
    for (const row of [...visits, ...guides, ...stats]) await ctx.db.delete(row._id);
    if ([visits, guides, stats].some((rows) => rows.length === BATCH))
      await ctx.scheduler.runAfter(0, internal.cleanup.purge, {});
  },
});
