import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import data from '../shared/dungeon-catalog.json';
import {
  canUse,
  collectionOf,
  reviewLoot,
  type LootCatalog,
  type LootItem,
} from '../shared/dungeon-loot';
import {
  isPartOf,
  reviewDungeonQuests,
  type DungeonCatalog,
  type SheetQuest,
} from '../shared/dungeon-sheet';
import lootData from '../shared/loot-catalog.json';
import { playstylesFor } from '../shared/playstyles';
import { usefulRewards } from '../shared/quest-rewards';
import type { Character } from '../shared/types';
import { goalId, planGoals } from '../shared/gear-goals';
import { DungeonSheet } from '../src/components/DungeonSheet';
import { readGearCatalogs } from './gear-catalogs';

const sheets = data as unknown as DungeonCatalog;
const loot = lootData as unknown as LootCatalog;
const hero = (extra: Partial<Character> = {}) =>
  ({
    region: 'us', name: 'Test', surname: 'Hero', class: 'Shaman', race: 'Dwarf',
    faction: 'Alliance', level: 30, equipment: [], questsInProgress: [], completedQuests: [],
    ...extra,
  }) as unknown as Character;
const GOAL_SLOTS = [
  'HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET',
  'FINGER_1', 'TRINKET_1', 'MAIN_HAND', 'RANGED',
];
const quest = (extra: Partial<SheetQuest> = {}): SheetQuest => ({
  name: 'Quest', level: 30, minLevel: 25, experience: 1000, giver: 'Giver', zone: 'Zone', ...extra,
});
const review = (quests: Record<number, SheetQuest>, character = hero()) =>
  reviewDungeonQuests(
    { id: 'test', name: 'The Test Keep' },
    {
      build: '1', items: {}, sets: {}, quests,
      dungeons: { test: { bosses: [], quests: Object.keys(quests).map(Number) } },
    },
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
    assert.ok(drops.some(({ bosses: from }) => from.some((boss) => known.has(boss))), id);
    assert.ok(quests.length > 0 && quests.every((entry) => sheets.quests[entry]), id);
  }
});

test('no boss appears under the internal name of the game files', () => {
  const internal = [
    'Infurnus', 'The Butcher', 'Deathless Guardians', 'Ravasaur Hunters', 'Guzzler', 'Dark Coffer',
  ];
  const listed = Object.values(sheets.dungeons).flatMap(({ bosses }) => names(bosses));
  const sources = loot.dungeons.flatMap(({ drops }) => drops.flatMap(({ bosses }) => bosses));
  assert.deepEqual([...listed, ...sources].filter((name) => internal.includes(name)), []);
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
        loot={loot}
        style={style}
        collected={new Set()}
        character={character}
        onOpen={() => undefined}
        goals={[]}
        onGoals={() => undefined}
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
  const forever = sheet('hall-of-thanes', hero({ level: 15 }));
  assert.match(forever, /Durgen Dirgehammer/);
  assert.match(forever, /class="sheet-drop/);
});

const reward = (extra: Partial<LootItem> = {}): LootItem => ({
  name: 'Reward', quality: 'RARE', itemLevel: 30, requiredLevel: 1, slot: 'Head', type: 'Cloth',
  icon: 'x.jpg', stats: { intellect: 9 }, details: {}, ...extra,
});
const caster = playstylesFor('Shaman').find(({ id }) => id === 'elemental')!;

test('only the rewards that improve the gear are named, with how many can be chosen', () => {
  const items = {
    1: reward(),
    2: reward({ slot: 'Chest', stats: { strength: 9 } }),
    3: reward({ slot: 'Legs', type: 'Plate' }),
    4: reward({ slot: 'Feet', requiredLevel: 40 }),
  };
  const useful = usefulRewards(
    { name: 'Quest', rewards: [1, 2, 3].map((item) => ({ item, options: 3 })) },
    items, hero(), caster,
  );
  assert.deepEqual(useful.map(({ drop, options }) => [drop.item, options]), [[1, 3]]);
  const [given] = usefulRewards({ name: 'Quest', rewards: [{ item: 4 }] }, items, hero(), caster);
  assert.equal(given.options, undefined);
  assert.equal(given.drop.fromLevel, 40);
  assert.deepEqual(usefulRewards({ name: 'Quest' }, items, hero(), caster), []);
});

test('a reward no better than a collected piece is not worth naming', () => {
  const items = { 1: reward(), 900: reward({ stats: { intellect: 20 } }) };
  const quests = { name: 'Quest', rewards: [{ item: 1 }] };
  const collected = collectionOf(hero(), items, caster, new Set([900]));
  assert.equal(usefulRewards(quests, items, hero(), caster).length, 1);
  assert.equal(usefulRewards(quests, items, hero(), caster, collected).length, 0);
});

test('every reward of the reference can be shown and someone can use it', () => {
  const classes = ['Warrior', 'Paladin', 'Hunter', 'Rogue', 'Priest', 'Shaman', 'Mage', 'Warlock', 'Druid'];
  const offered = Object.values(sheets.quests).flatMap(({ rewards = [] }) => rewards);
  assert.ok(offered.length > 200);
  for (const { item, options } of offered) {
    const piece = sheets.items[item];
    assert.ok(piece, String(item));
    assert.ok(options === undefined || options > 1, String(item));
    assert.ok(classes.some((name) => canUse(piece, { class: name, level: 60 })), piece.name);
    assert.ok(piece.set === undefined || sheets.sets[piece.set], piece.name);
  }
  assert.ok(sheets.dungeons['hall-of-thanes'].quests.every((id) => sheets.quests[id].unknownReward));
});

test('the sheet shows a useful reward under its quest and lets it be a goal', () => {
  const sheet = (goals: string[]) => renderToStaticMarkup(
    <DungeonSheet
      review={reviewLoot(loot, hero({ level: 20 }), caster, new Set()).find(({ dungeon }) => dungeon.id === 'the-deadmines')!}
      catalog={sheets}
      loot={loot}
      style={caster}
      collected={new Set()}
      character={hero({ level: 20, questsInProgress: [{ id: 166, name: 'The Defias Brotherhood' }] })}
      onOpen={() => undefined}
      goals={goals}
      onGoals={() => undefined}
    />,
  );
  const html = sheet([]);
  const marks = (markup: string, isGoal: boolean) =>
    markup.match(new RegExp(`goal-toggle" aria-pressed="${isGoal}" aria-label="Add to my goals: Staff of Westfall"`, 'g'))?.length ?? 0;
  const [staff] = Object.entries(sheets.items).find(([, { name }]) => name === 'Staff of Westfall')!;
  assert.deepEqual([marks(html, false), marks(html, true)], [1, 0]);
  const marked = sheet([goalId('MAIN_HAND', Number(staff))]);
  assert.deepEqual([marks(marked, false), marks(marked, true)], [0, 1]);
  assert.match(html, /The Defias Brotherhood.*Rewards that improve your gear.*Staff of Westfall.*Choose 1 of 3/);
});

test('every useful reward marked as a goal keeps a known way to get it', async () => {
  const catalogs = await readGearCatalogs(GOAL_SLOTS.map((slot) => goalId(slot, 1)));
  const lost = new Set<string>();
  let checked = 0;
  for (const name of ['Shaman', 'Warrior', 'Mage', 'Hunter'])
    for (const faction of ['Alliance', 'Horde'])
      for (const level of [18, 30, 42, 55]) {
        const [style] = playstylesFor(name);
        const race = faction === 'Horde' ? 'Orc' : 'Dwarf';
        const character = hero({ class: name, race, faction, level });
        for (const { dungeon } of reviewLoot(loot, character, style, new Set())) {
          const { active, ready, later } = reviewDungeonQuests(dungeon, sheets, character);
          for (const lead of [...active, ...ready, ...later])
            for (const { drop } of usefulRewards(lead, sheets.items, character, style)) {
              const goal = goalId(drop.slot, drop.item);
              const { stops } = planGoals([goal], catalogs, character, style, new Set());
              checked += 1;
              if (!stops.length || stops[0].kind === 'unknown')
                lost.add(`${name} ${level} ${drop.piece.name} from ${drop.fromLevel}, quest from ${lead.fromLevel}`);
            }
        }
      }
  assert.ok(checked > 200, String(checked));
  assert.deepEqual([...lost], []);
});
