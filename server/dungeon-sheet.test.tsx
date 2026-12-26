import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import data from '../shared/dungeon-catalog.json';
import { reviewLoot, type LootCatalog } from '../shared/dungeon-loot';
import {
  isPartOf,
  reviewDungeonQuests,
  type DungeonCatalog,
  type SheetQuest,
} from '../shared/dungeon-sheet';
import lootData from '../shared/loot-catalog.json';
import { playstylesFor } from '../shared/playstyles';
import type { Character } from '../shared/types';
import { DungeonSheet } from '../src/components/DungeonSheet';

const sheets = data as unknown as DungeonCatalog;
const loot = lootData as unknown as LootCatalog;
const hero = (extra: Partial<Character> = {}) =>
  ({
    region: 'us', name: 'Test', surname: 'Hero', class: 'Shaman', race: 'Dwarf',
    faction: 'Alliance', level: 30, equipment: [], questsInProgress: [], completedQuests: [],
    ...extra,
  }) as unknown as Character;
const quest = (extra: Partial<SheetQuest> = {}): SheetQuest => ({
  name: 'Quest', level: 30, minLevel: 25, experience: 1000, giver: 'Giver', zone: 'Zone', ...extra,
});
const review = (quests: Record<number, SheetQuest>, character = hero()) =>
  reviewDungeonQuests(
    { id: 'test', name: 'The Test Keep' },
    { build: '1', dungeons: { test: { bosses: [], quests: Object.keys(quests).map(Number) } }, quests },
    character,
  );
const names = (quests: { name: string }[]) => quests.map(({ name }) => name);

test('quests of the log, ready ones and later ones are told apart', () => {
  const { active, ready, later, experience } = review(
    {
      1: quest({ name: 'Logged' }),
      2: quest({ name: 'Ready' }),
      3: quest({ name: 'Too soon', minLevel: 40 }),
      4: quest({ name: 'Second part', after: { ids: [90, 91], name: 'First part' } }),
      5: quest({ name: 'Finished' }),
      6: quest({ name: 'Unlocked', after: { ids: [92, 93], name: 'Earlier' } }),
    },
    hero({
      questsInProgress: [{ id: 1, name: 'Logged' }],
      completedQuests: [{ id: 5, name: 'Finished' }, { id: 93, name: 'Earlier' }],
    }),
  );
  assert.deepEqual(names(active), ['Logged']);
  assert.deepEqual(names(ready), ['Ready', 'Unlocked']);
  assert.deepEqual(names(later), ['Second part', 'Too soon']);
  assert.equal(later[0].after, 'First part');
  assert.equal(later[1].fromLevel, 40);
  assert.equal(experience, 1000);
});

test('only quests the character can take are offered', () => {
  const quests = {
    1: quest({ name: 'Horde', faction: 'Horde' }),
    2: quest({ name: 'Alliance', faction: 'Alliance' }),
    3: quest({ name: 'Trolls', races: ['Orc', 'Troll'] }),
    4: quest({ name: 'Healers', classes: ['Priest', 'Shaman'] }),
    5: quest({ name: 'Rogues', classes: ['Rogue'] }),
  };
  assert.deepEqual(names(review(quests).ready), ['Alliance', 'Healers']);
  assert.deepEqual(
    names(review(quests, hero({ faction: 'Horde', race: 'Troll', class: 'Rogue' })).ready),
    ['Horde', 'Rogues', 'Trolls'],
  );
});

test('versions of one quest appear once and count as done together', () => {
  const quests = { 1: quest({ name: 'Secrets' }), 2: quest({ name: 'Secrets', giver: 'Other' }) };
  assert.equal(review(quests).ready.length, 1);
  assert.deepEqual(
    review(quests, hero({ completedQuests: [{ id: 2, name: 'Secrets' }] })).ready, [],
  );
  assert.deepEqual(
    review(quests, hero({ questsInProgress: [{ id: 1, name: 'Secrets' }] })).ready, [],
  );
});

test('a logged quest the reference does not know counts by its area', () => {
  const log = (area?: string) =>
    review({}, hero({ questsInProgress: [{ id: 7, name: 'New', area }] })).active.length;
  assert.equal(log('Test Keep'), 1);
  assert.equal(log('Elsewhere'), 0);
  assert.equal(log(''), 0);
  assert.equal(log(), 0);
});

test('an unreadable quest history is not taken as an empty one', () => {
  assert.equal(review({}).historyKnown, true);
  assert.equal(review({}, hero({ completedQuests: undefined })).historyKnown, false);
});

test('every dungeon has a sheet with its bosses and only known quests', () => {
  assert.deepEqual(Object.keys(sheets.dungeons).sort(), loot.dungeons.map(({ id }) => id).sort());
  for (const { id, drops } of loot.dungeons) {
    const { bosses, quests } = sheets.dungeons[id];
    const known = new Set(bosses.map(({ name }) => name));
    assert.ok(known.size > 0, id);
    assert.equal(known.size, bosses.length, id);
    for (const { boss } of drops) assert.ok(boss === null || known.has(boss), `${id}: ${boss}`);
    assert.ok(quests.length > 0 && quests.every((entry) => sheets.quests[entry]), id);
  }
});

test('a wing belongs to its dungeon whatever article the name has', () => {
  assert.ok(isPartOf('Scarlet Monastery Library', 'Scarlet Monastery'));
  assert.ok(isPartOf("Shaper's Terrace", "The Shaper's Terrace"));
  assert.ok(!isPartOf('Uldaman', 'Maraudon'));
});

test('the sheet lists facts, quests and what each boss has for the character', () => {
  const [style] = playstylesFor('Shaman');
  const sheet = (id: string, character: Character) =>
    renderToStaticMarkup(
      <DungeonSheet
        review={reviewLoot(loot, character, style, new Set()).find(({ dungeon }) => dungeon.id === id)!}
        catalog={sheets}
        sets={loot.sets}
        character={character}
        onOpen={() => undefined}
      />,
    );
  const deadmines = sheet('the-deadmines', hero({ level: 20 }));
  assert.match(deadmines, /Westfall/);
  assert.match(deadmines, /Edwin VanCleef/);
  assert.match(deadmines, /Starts with Wilder Thistlenettle, Stormwind/);
  assert.match(deadmines, /class="sheet-drop/);
  assert.ok(!deadmines.includes('opposing faction'));
  const horde = sheet('the-deadmines', hero({ level: 20, faction: 'Horde', race: 'Orc' }));
  assert.match(horde, /zone of the opposing faction/);
  const unknown = sheet('hall-of-thanes', hero({ level: 15 }));
  assert.match(unknown, /Durgen Dirgehammer/);
  assert.ok(!unknown.includes('class="sheet-drop'));
});
