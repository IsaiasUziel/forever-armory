import { v } from 'convex/values';
import { similarCharacters } from '../shared/similar-names';
import type { Doc } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import { region } from './schema';
import { assertServer, serverSecret } from './access';

const TOP_SIZE = 10;
const COMPARED_CHARACTERS = 1000;

const listed = (row: Doc<'characters'>) => ({
  region: row.region,
  name: row.name,
  surname: row.surname,
  level: row.level,
  className: row.className,
  race: row.race,
  faction: row.faction,
  avatar: row.avatar,
  searches: row.searches,
});

/** Stores what the top list shows of a character Blizzard just returned. */
export const saveCharacter = mutation({
  args: {
    secret: serverSecret,
    character: v.object({
      key: v.string(),
      region,
      name: v.string(),
      surname: v.string(),
      level: v.number(),
      className: v.string(),
      race: v.string(),
      faction: v.string(),
      avatar: v.optional(v.string()),
    }),
  },
  handler: async (ctx, { secret, character }) => {
    assertServer(secret);
    const existing = await ctx.db
      .query('characters')
      .withIndex('by_key', (q) => q.eq('key', character.key))
      .unique();
    if (!existing) {
      await ctx.db.insert('characters', {
        ...character,
        searches: 0,
        updatedAt: Date.now(),
      });
      return;
    }
    const changed = (Object.keys(character) as (keyof typeof character)[]).some(
      (field) => existing[field] !== character[field],
    );
    // An unchanged write would still wake every reader of the top list.
    if (changed)
      await ctx.db.patch(existing._id, { ...character, updatedAt: Date.now() });
  },
});

/**
 * Counts one search, at most once per visitor, character and day. Characters
 * the server has not seen on Blizzard are ignored, so made-up names never
 * reach the list.
 */
export const record = mutation({
  args: {
    secret: serverSecret,
    characterKey: v.string(),
    visitKey: v.string(),
    day: v.number(),
  },
  handler: async (ctx, { secret, characterKey, visitKey, day }) => {
    assertServer(secret);
    const character = await ctx.db
      .query('characters')
      .withIndex('by_key', (q) => q.eq('key', characterKey))
      .unique();
    if (!character) return false;
    const seen = await ctx.db
      .query('searchVisits')
      .withIndex('by_key', (q) => q.eq('key', visitKey))
      .first();
    if (seen) return false;
    await ctx.db.insert('searchVisits', { key: visitKey, day });
    await ctx.db.patch(character._id, {
      searches: character.searches + 1,
      lastSearchedAt: Date.now(),
    });
    return true;
  },
});

export const top = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query('characters')
      .withIndex('by_searches', (q) => q.gt('searches', 0))
      .order('desc')
      .take(TOP_SIZE);
    return rows.map(listed);
  },
});

export const similar = query({
  args: { secret: serverSecret, region, name: v.string(), surname: v.string() },
  handler: async (ctx, { secret, ...target }) => {
    assertServer(secret);
    const rows = await ctx.db
      .query('characters')
      .withIndex('by_searches', (q) => q.gt('searches', 0))
      .order('desc')
      .take(COMPARED_CHARACTERS);
    return similarCharacters(target, rows.map(listed));
  },
});
