import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export const region = v.union(
  v.literal('us'),
  v.literal('eu'),
  v.literal('kr'),
  v.literal('tw'),
);

export const goal = v.union(
  v.literal('leveling'),
  v.literal('raids'),
  v.literal('dungeons'),
  v.literal('pvp'),
);

export const guideCounters = {
  delivered: v.number(),
  failed: v.number(),
  actionsWritten: v.number(),
  actionsDropped: v.number(),
  stepsExpected: v.number(),
  stepsSkipped: v.number(),
  evidenceCorrected: v.number(),
  trainersRemoved: v.number(),
  sourcesRemoved: v.number(),
  gapsRemoved: v.number(),
};

export default defineSchema({
  // Characters the armory has found on Blizzard, with how often people
  // searched for them. Only the server writes here.
  characters: defineTable({
    key: v.string(),
    region,
    name: v.string(),
    surname: v.string(),
    level: v.number(),
    className: v.string(),
    race: v.string(),
    faction: v.string(),
    avatar: v.optional(v.string()),
    searches: v.number(),
    lastSearchedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index('by_key', ['key'])
    .index('by_searches', ['searches']),
  // One row per visitor, character and day, so a visitor counts once a day.
  // The key is a salted hash; rows are purged after two days.
  searchVisits: defineTable({ key: v.string(), day: v.number() })
    .index('by_key', ['key'])
    .index('by_day', ['day']),
  // Generated plans, reused only for an identical request.
  guides: defineTable({
    key: v.string(),
    guide: v.string(),
    expiresAt: v.number(),
  })
    .index('by_key', ['key'])
    .index('by_expiry', ['expiresAt']),
  guideStats: defineTable({
    day: v.string(),
    model: v.string(),
    goal,
    maxLevel: v.boolean(),
    ...guideCounters,
  }).index('by_day', ['day', 'model', 'goal', 'maxLevel']),
});
