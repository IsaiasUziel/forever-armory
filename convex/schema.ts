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

export const saveKind = v.union(
  v.literal('character'),
  v.literal('talentPlan'),
  v.literal('collected'),
  v.literal('guidePlan'),
  v.literal('guideProgress'),
  v.literal('playstyle'),
  v.literal('spells'),
  v.literal('followedPlan'),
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
  searchVisits: defineTable({ key: v.string(), day: v.number() })
    .index('by_key', ['key'])
    .index('by_day', ['day']),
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
  users: defineTable({ name: v.string() }),
  saves: defineTable({
    userId: v.id('users'),
    kind: saveKind,
    key: v.string(),
    value: v.string(),
  }).index('by_user', ['userId', 'kind', 'key']),
});
