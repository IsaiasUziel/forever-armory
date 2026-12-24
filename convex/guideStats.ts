import { v } from 'convex/values';
import { internalQuery, mutation } from './_generated/server';
import { assertServer, serverSecret } from './access';
import { goal, guideCounters } from './schema';

const DAY_MS = 86_400_000;

export const record = mutation({
  args: {
    secret: serverSecret,
    model: v.string(),
    goal,
    maxLevel: v.boolean(),
    counters: v.object(guideCounters),
  },
  handler: async (ctx, { secret, model, goal, maxLevel, counters }) => {
    assertServer(secret);
    const day = new Date().toISOString().slice(0, 10);
    const existing = await ctx.db
      .query('guideStats')
      .withIndex('by_day', (q) =>
        q.eq('day', day).eq('model', model).eq('goal', goal).eq('maxLevel', maxLevel),
      )
      .unique();
    if (!existing) {
      await ctx.db.insert('guideStats', { day, model, goal, maxLevel, ...counters });
      return;
    }
    await ctx.db.patch(
      existing._id,
      Object.fromEntries(
        (Object.keys(counters) as (keyof typeof counters)[]).map((name) => [
          name,
          existing[name] + counters[name],
        ]),
      ),
    );
  },
});

export const summary = internalQuery({
  args: { days: v.optional(v.number()) },
  handler: async (ctx, { days = 30 }) => {
    const since = new Date(Date.now() - (days - 1) * DAY_MS).toISOString().slice(0, 10);
    const rows = await ctx.db
      .query('guideStats')
      .withIndex('by_day', (q) => q.gte('day', since))
      .collect();
    const totals = new Map<string, Record<string, string | number | boolean>>();
    for (const { _id, _creationTime, day: _day, model, goal, maxLevel, ...counters } of rows) {
      const key = JSON.stringify([model, goal, maxLevel]);
      const total = totals.get(key) ?? { model, goal, maxLevel };
      for (const [name, count] of Object.entries(counters))
        total[name] = Number(total[name] ?? 0) + count;
      totals.set(key, total);
    }
    return [...totals.values()];
  },
});
