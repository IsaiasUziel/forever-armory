import { getAuthUserId } from '@convex-dev/auth/server';
import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { saveKind } from './schema';

type SaveKind = Doc<'saves'>['kind'];

const LIMITS: Record<SaveKind, { rows: number; length: number }> = {
  character: { rows: 300, length: 4000 },
  talentPlan: { rows: 300, length: 4000 },
  collected: { rows: 300, length: 4000 },
  gearGoals: { rows: 300, length: 4000 },
  guideProgress: { rows: 300, length: 4000 },
  playstyle: { rows: 300, length: 4000 },
  followedPlan: { rows: 300, length: 4000 },
  spells: { rows: 300, length: 8000 },
  guidePlan: { rows: 100, length: 60_000 },
};
const MAX_KEY_LENGTH = 200;
const FREQUENT_KINDS = [
  'character',
  'talentPlan',
  'collected',
  'gearGoals',
  'guideProgress',
  'playstyle',
  'followedPlan',
  'spells',
] as const;

async function savesOf(ctx: QueryCtx, userId: Doc<'users'>['_id'], kind: SaveKind) {
  const rows = await ctx.db
    .query('saves')
    .withIndex('by_user', (q) => q.eq('userId', userId).eq('kind', kind))
    .collect();
  return rows.map(({ key, value }) => ({ kind, key, value }));
}

const characterKeyOf = (key: string) => key.split('|', 2).join('|');

const saveAt = (ctx: QueryCtx, userId: Doc<'users'>['_id'], kind: SaveKind, key: string) =>
  ctx.db
    .query('saves')
    .withIndex('by_user', (q) => q.eq('userId', userId).eq('kind', kind).eq('key', key))
    .unique();

async function forgetCharacter(ctx: MutationCtx, userId: Doc<'users'>['_id'], character: string) {
  for (const kind of [...FREQUENT_KINDS, 'guidePlan'] as const) {
    const rows = await ctx.db
      .query('saves')
      .withIndex('by_user', (q) =>
        q.eq('userId', userId).eq('kind', kind).gte('key', character).lt('key', `${character}}`),
      )
      .collect();
    for (const row of rows)
      if (characterKeyOf(row.key) === character) await ctx.db.delete(row._id);
  }
}

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    const user = userId && (await ctx.db.get(userId));
    if (!user) return null;
    const saves = await Promise.all(FREQUENT_KINDS.map((kind) => savesOf(ctx, user._id, kind)));
    return { user: { id: user._id, name: user.name }, saves: saves.flat() };
  },
});

export const guidePlans = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    return userId ? savesOf(ctx, userId, 'guidePlan') : null;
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
    if (key.length > MAX_KEY_LENGTH || (value?.length ?? 0) > LIMITS[kind].length)
      return 'refused';
    const saved = await saveAt(ctx, userId, kind, key);
    if ((saved?.value ?? null) !== expected) return 'stale';
    if (
      kind !== 'character' &&
      value !== null &&
      !(await saveAt(ctx, userId, 'character', characterKeyOf(key)))
    )
      return 'stale';
    if (kind === 'character' && value === null) await forgetCharacter(ctx, userId, key);
    else if (saved && value === null) await ctx.db.delete(saved._id);
    else if (saved && value !== null) await ctx.db.patch(saved._id, { value });
    else if (value !== null) {
      const rows = await ctx.db
        .query('saves')
        .withIndex('by_user', (q) => q.eq('userId', userId).eq('kind', kind))
        .take(LIMITS[kind].rows);
      if (rows.length >= LIMITS[kind].rows) return 'refused';
      await ctx.db.insert('saves', { userId, kind, key, value });
    }
    return 'stored';
  },
});
