import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { questRewardCatalog } from '../scripts/quest-rewards';
import { WINGS } from '../shared/dungeon-wings';
import {
  filterUpgrades,
  GEAR_FILES,
  inGroup,
  QUEST_REWARDS_FILE,
  recommendedLevel,
  reviewSlot,
  rewardsInLog,
  usefulFilters,
  waysTo,
  type GearCatalog,
  type GearItem,
  type GearQuest,
  type GearSource,
  type UpgradeFilter,
} from '../shared/gear-upgrades';
import { playstylesFor } from '../shared/playstyles';
import type { Character, EquipmentItem } from '../shared/types';
import { GearSlot } from '../src/components/CharacterTab';
import { QuestGearList } from '../src/components/QuestGear';
import { SlotUpgradeList } from '../src/components/SlotUpgrades';
import { en } from '../src/locales/en';

const style = playstylesFor('Shaman').find(({ id }) => id === 'elemental')!;

const hero = (extra: Partial<Character> = {}): Character => ({
  id: 1, slug: 'test-hero', name: 'Test', surname: 'Hero', region: 'us', level: 40,
  race: 'Dwarf', raceId: 3, class: 'Shaman', classId: 7, gender: 'MALE', faction: 'Alliance',
  ruleset: 'Normal', averageItemLevel: null, stats: [], professions: [], equipment: [],
  specialization: {
    name: 'Elemental Combat', spentPoints: 11, totalPoints: 11, unspentPoints: 0, talents: [],
    branches: [{ name: 'Elemental Combat', spentPoints: 11, talents: [] }],
  },
  questsInProgress: [], completedQuests: [], media: {}, appearance: {}, source: 'blizzard',
  fetchedAt: '', warnings: [], ...extra,
});
const worn = (slot: string, extra: Partial<EquipmentItem> = {}): EquipmentItem => ({
  id: 1, slot, slotName: slot, name: 'Old Piece', quality: 'UNCOMMON', itemLevel: 20, stats: [],
  enchantments: [],
  details: { lines: [{ text: '+5 Intellect' }], requirements: [], spells: [] },
  ...extra,
});
const piece = (sources: GearSource[], extra: Partial<GearItem> = {}): GearItem => ({
  name: 'Test Helm', icon: 'helm.jpg', quality: 'UNCOMMON', itemLevel: 35, requiredLevel: 30,
  type: 'Cloth', slot: 'Head', stats: { intellect: 20 },
  details: { binding: 'Binds when picked up' }, sources, ...extra,
});
const tradable = { details: { binding: 'Binds when equipped' } };
const quest = (extra: Partial<GearQuest> = {}): GearQuest => ({
  name: 'A Test Quest', level: 38, minLevel: 30, giver: 'Test Giver', zone: 'Wetlands', ...extra,
});
const catalogOf = (
  items: Record<string, GearItem>,
  extra: Partial<GearCatalog> = {},
): GearCatalog => ({
  build: '1', generatedAt: '2026-12-28T00:00:00.000Z', items, quests: { 7: quest() },
  dungeons: {
    low: { name: 'Low Dungeon', levels: [20, 30] },
    near: { name: 'Near Dungeon', levels: [35, 45] },
    high: { name: 'High Dungeon', levels: [48, 55] },
  },
  suffixes: {}, sets: {}, ...extra,
});
const fromQuest: GearSource = { kind: 'quest', quest: 7 };
const best = (source: GearSource, character = hero(), extra: Partial<GearItem> = {}, details?: GearQuest) =>
  waysTo(
    piece([source], extra),
    catalogOf({}, details ? { quests: { 7: details } } : {}),
    character,
  )[0];
const review = (items: Record<string, GearItem>, slot = 'HEAD', character = hero(), owned?: Set<number>) =>
  reviewSlot(catalogOf(items), character, style, slot, owned);

test('groups quests by how hard they are for this character', () => {
  assert.equal(best(fromQuest).group, 'easy');
  assert.equal(best(fromQuest, hero(), {}, quest({ level: 43 })).group, 'effort');
  assert.equal(best(fromQuest, hero(), {}, quest({ group: 'elite' })).group, 'effort');
  const chained = quest({ after: { ids: [3, 4], name: 'First Part' } });
  assert.deepEqual(
    [best(fromQuest, hero(), {}, chained)].map(({ group, after }) => ({ group, after })),
    [{ group: 'effort', after: 'First Part' }],
  );
  const started = hero({ completedQuests: [{ id: 4, name: 'First Part' }] });
  assert.equal(best(fromQuest, started, {}, chained).group, 'easy');
});

test('leaves a quest far above the character for later', () => {
  const { group, fromLevel } = best(fromQuest, hero(), {}, quest({ level: 53 }));
  assert.deepEqual({ group, fromLevel }, { group: 'later', fromLevel: 48 });
  assert.equal(best(fromQuest, hero(), {}, quest({ level: 58 })), undefined);
});

test('skips finished quests and those of another faction, race or class', () => {
  const done = hero({ completedQuests: [{ id: 7, name: 'A Test Quest' }] });
  assert.equal(best(fromQuest, done), undefined);
  for (const closed of [{ faction: 'Horde' }, { races: ['Gnome'] }, { classes: ['Mage'] }])
    assert.equal(best(fromQuest, hero(), {}, quest(closed)), undefined);
});

test('keeps a quest from the log whatever its level or its chain', () => {
  const active = hero({ questsInProgress: [{ id: 7, name: 'A Test Quest', area: 'Arathi Highlands' }] });
  const way = best(fromQuest, active, {}, quest({ level: 41, after: { ids: [3], name: 'First' } }));
  assert.deepEqual(way, {
    source: fromQuest, group: 'easy', fromLevel: null, inLog: true, area: 'Arathi Highlands',
  });
});

test('counts an outgrown dungeon as easy and a coming one as later', () => {
  const at = (dungeon: string) => best({ kind: 'dungeon', dungeon, bosses: [] });
  assert.deepEqual(
    ['low', 'near', 'high'].map((id) => [at(id).group, at(id).fromLevel]),
    [['easy', null], ['effort', null], ['later', 48]],
  );
});

test('joins the wings of a dungeon only when common enemies drop the piece in all of them', () => {
  const dungeons = {
    'stratholme-main-gate': { name: 'Main Gate', levels: [38, 45] as [number, number] },
    'stratholme-service-gate': { name: 'Service Gate', levels: [30, 35] as [number, number] },
    near: { name: 'Near Dungeon', levels: [35, 45] as [number, number] },
  };
  const ways = (...sources: [string, string[]][]) =>
    waysTo(
      piece(sources.map(([dungeon, bosses]) => ({ kind: 'dungeon', dungeon, bosses }))),
      catalogOf({}, { dungeons }), hero(),
    ).map(({ source, group, anyWing }) => [
      source.kind === 'dungeon' && source.dungeon, group, anyWing?.instance,
    ]);
  const [main, service] = WINGS.Stratholme;
  assert.deepEqual(ways([main, []], ['near', []], [service, []]), [
    [service, 'easy', 'Stratholme'], ['near', 'effort', undefined],
  ]);
  assert.equal(ways([main, []], [service, ['Test Boss']]).length, 2);
  assert.deepEqual(ways([main, []]), [[main, 'effort', undefined]]);
});

test('recommends a level until the character has outgrown it', () => {
  const dungeons = {
    'stratholme-main-gate': { name: 'Main Gate', levels: [38, 45] as [number, number] },
    'stratholme-service-gate': { name: 'Service Gate', levels: [30, 48] as [number, number] },
    near: { name: 'Near Dungeon', levels: [35, 45] as [number, number] },
  };
  const catalog = catalogOf({}, { dungeons });
  const at = (level: number, ...sources: GearSource[]) =>
    recommendedLevel(waysTo(piece(sources), catalog, hero({ level }))[0], catalog, level);
  const drop = (dungeon: string): GearSource => ({ kind: 'dungeon', dungeon, bosses: [] });
  assert.equal(at(35, fromQuest), '38');
  assert.equal(at(38, fromQuest), null);
  assert.equal(at(36, drop('near')), '35–45');
  assert.equal(at(45, drop('near')), null);
  assert.equal(at(40, ...WINGS.Stratholme.map(drop)), '30–48');
  assert.equal(at(40, { kind: 'world' }), null);
});

test('offers crafted pieces by what the character or others can make', () => {
  const source: GearSource = { kind: 'crafted', profession: 'Tailoring' };
  const tailor = (recipes: { id: number; name: string }[]) =>
    hero({
      professions: [{ name: 'Tailoring', tiers: [{ name: 'Tailoring', level: 200, max: 225, recipes }] }] as unknown as Character['professions'],
    });
  assert.equal(best(source), undefined);
  assert.equal(best(source, hero(), tradable).group, 'luck');
  assert.equal(best(source, tailor([]), tradable).group, 'effort');
  assert.equal(best(source, tailor([{ id: 1, name: 'Test Helm' }])).group, 'easy');
  const goggles = { details: { requirements: ['Requires Tailoring (205)'] } };
  assert.equal(best({ kind: 'world' }, tailor([]), goggles), undefined);
  assert.equal(best({ kind: 'world' }, hero(), goggles), undefined);
});

test('separates plain vendor goods from the costly ones and checks the faction', () => {
  const vendor = (faction?: string): GearSource => ({
    kind: 'vendor', name: 'Test Vendor', place: 'Loch Modan', ...(faction ? { faction } : {}),
  });
  assert.equal(best(vendor()).group, 'easy');
  assert.equal(best(vendor(), hero(), { quality: 'RARE' }).group, 'effort');
  assert.equal(best(vendor('Horde')), undefined);
});

test('lists only pieces that improve the slot, the biggest gain first', () => {
  const items = {
    10: piece([fromQuest], { name: 'Good Helm' }),
    11: piece([fromQuest], { name: 'Better Helm', stats: { intellect: 30 } }),
    12: piece([fromQuest], { name: 'Worse Helm', stats: { intellect: 2 } }),
    13: piece([fromQuest], { name: 'Heavy Helm', type: 'Plate' }),
    14: piece([fromQuest], { name: 'Test Boots', slot: 'Feet' }),
    15: piece([], { name: 'Unknown Helm' }),
  };
  const names = (owned?: Set<number>) =>
    review(items, 'HEAD', hero({ equipment: [worn('HEAD')] }), owned).upgrades.map(
      ({ rating }) => rating.piece.name,
    );
  assert.deepEqual(names(), ['Better Helm', 'Good Helm']);
  assert.deepEqual(names(new Set([11])), ['Good Helm']);
});

test('compares a ring with the slot that was picked', () => {
  const rings = hero({
    equipment: [
      worn('FINGER_1', { details: { lines: [{ text: '+19 Intellect' }], requirements: [], spells: [] } }),
      worn('FINGER_2', { id: 2 }),
    ],
  });
  const items = { 10: piece([fromQuest], { slot: 'Finger', type: 'Miscellaneous' }) };
  assert.equal(review(items, 'FINGER_1', rings).upgrades.length, 0);
  assert.equal(review(items, 'FINGER_2', rings).upgrades[0].rating.slot, 'FINGER_2');
});

test('shows a random piece with the suffix that helps the playstyle most', () => {
  const catalog = catalogOf(
    { 10: piece([{ kind: 'world' }], { ...tradable, stats: {}, suffixes: [1, 2], budget: 30 }) },
    {
      suffixes: {
        1: { name: 'of Strength', shares: { strength: 10_000 } },
        2: { name: 'of Intellect', shares: { intellect: 10_000 } },
      },
    },
  );
  const [{ rating, suffix }] = reviewSlot(catalog, hero(), style, 'HEAD').upgrades;
  assert.equal(suffix, 'of Intellect');
  assert.equal(rating.piece.name, 'Test Helm of Intellect');
  assert.equal(rating.piece.stats.intellect, 30);
});

test('regroups a piece by the source that was picked', () => {
  const items = { 10: piece([{ kind: 'dungeon', dungeon: 'near', bosses: [] }, fromQuest]) };
  const { upgrades } = review(items);
  const only = (filter: UpgradeFilter) => filterUpgrades(upgrades, filter, { 7: quest() });
  assert.equal(inGroup(upgrades, 'easy').length, 1);
  assert.equal(inGroup(only('dungeon'), 'effort').length, 1);
  assert.equal(only('crafted').length, 0);
});

test('filters pieces by what the player wants to do', () => {
  const quests = {
    7: quest(),
    8: quest({ group: 'dungeon', dungeon: 'Near Dungeon' }),
    9: quest({ group: 'raid' }),
    10: quest({ group: 'elite' }),
  };
  const sources: Record<string, GearSource> = {
    questHelm: fromQuest,
    dungeonQuestHelm: { kind: 'quest', quest: 8 },
    raidQuestHelm: { kind: 'quest', quest: 9 },
    eliteHelm: { kind: 'quest', quest: 10 },
    oldDungeonHelm: { kind: 'dungeon', dungeon: 'low', bosses: [] },
    vendorHelm: { kind: 'vendor', name: 'Test Vendor', place: 'Loch Modan' },
    honorHelm: { kind: 'pvp' },
    worldHelm: { kind: 'world' },
    craftedHelm: { kind: 'crafted', profession: 'Tailoring' },
  };
  const items = Object.fromEntries([
    ...Object.entries(sources).map(([name, source], index) => [
      index, piece([source], { name, ...(name === 'honorHelm' ? {} : tradable) }),
    ]),
    [20, piece([{ kind: 'world' }], { name: 'boundHelm' })],
  ]) as Record<string, GearItem>;
  const { upgrades } = reviewSlot(catalogOf(items, { quests }), hero(), style, 'HEAD');
  const names = (filter: UpgradeFilter) =>
    filterUpgrades(upgrades, filter, quests).map(({ rating }) => rating.piece.name).sort();
  assert.deepEqual(names('easy'), ['oldDungeonHelm', 'questHelm', 'vendorHelm']);
  assert.deepEqual(names('noDungeons'), [
    'boundHelm', 'craftedHelm', 'eliteHelm', 'honorHelm', 'questHelm', 'vendorHelm', 'worldHelm',
  ]);
  assert.deepEqual(names('bought'), ['craftedHelm', 'honorHelm', 'vendorHelm', 'worldHelm']);
  assert.deepEqual(names('enemies'), ['boundHelm', 'worldHelm']);
});

test('offers only the filters that change the list', () => {
  const near: GearSource = { kind: 'dungeon', dungeon: 'near', bosses: [] };
  const offered = (...sources: GearSource[]) =>
    usefulFilters(review({ 10: piece(sources) }).upgrades, { 7: quest() });
  assert.deepEqual(offered(fromQuest), []);
  assert.deepEqual(offered(near), []);
  assert.deepEqual(offered(fromQuest, near), ['easy', 'noDungeons', 'quest', 'dungeon']);
});

test('keeps the generated files complete', () => {
  const kinds = new Set<string>();
  for (const file of GEAR_FILES) {
    const { items, quests, dungeons, suffixes, sets } = JSON.parse(
      readFileSync(new URL(`../shared/gear-upgrades/${file}.json`, import.meta.url), 'utf8'),
    ) as GearCatalog;
    assert.ok(Object.keys(items).length > 50, file);
    for (const [id, item] of Object.entries(items)) {
      assert.ok(item.sources.length, `${file} ${id}`);
      assert.ok(item.suffixes ? item.budget : true, `${file} ${id}`);
      for (const suffix of item.suffixes ?? []) assert.ok(suffixes[suffix], `${file} ${id}`);
      if (item.set !== undefined) assert.ok(sets[item.set], `${file} ${id}`);
      for (const source of item.sources) {
        kinds.add(source.kind);
        if (source.kind === 'quest') assert.ok(quests[source.quest], `${file} ${id}`);
        if (source.kind === 'dungeon') assert.ok(dungeons[source.dungeon], `${file} ${id}`);
      }
    }
  }
  assert.equal(kinds.size, 9);
});

test('shows where each piece comes from and how to get it', () => {
  const items = {
    10: piece([fromQuest], { name: 'Quest Helm' }),
    11: piece([{ kind: 'creature', place: 'Wetlands', names: ['Test Raptor'] }], {
      ...tradable, name: 'Raptor Helm',
    }),
    12: piece([{ kind: 'reputation', reputation: 'Test Faction', standing: 8 }], {
      name: 'Exalted Helm',
    }),
  };
  const html = renderToStaticMarkup(
    <SlotUpgradeList
      chosen={null}
      onChoose={() => {}}
      zone={null}
      onZone={() => {}}
      catalog={catalogOf(items)}
      character={hero({ level: 36 })}
      style={style}
      slot="HEAD"
      collected={new Set()}
      goals={[]}
      onGoals={() => {}}
    />,
  );
  for (const text of [
    'Quest: A Test Quest', 'Starts with Test Giver, Wetlands', 'Recommended level: 38',
    'Enemies in Wetlands',
    'Test Raptor', 'Test Faction: Exalted', ...Object.values(en.upgrades.groups).slice(0, 3),
  ])
    assert.ok(html.includes(text), text);
  assert.ok(!html.includes(en.upgrades.groups.later));
});

test('keeps the chosen filter only in slots that offer it', () => {
  const list = (chosen: UpgradeFilter) =>
    renderToStaticMarkup(
      <SlotUpgradeList
        chosen={chosen}
        onChoose={() => {}}
        zone={null}
        onZone={() => {}}
        catalog={catalogOf({
          10: piece([fromQuest], { name: 'Quest Helm' }),
          11: piece([{ kind: 'world' }], { ...tradable, name: 'World Helm' }),
        })}
        character={hero()}
        style={style}
        slot="HEAD"
        collected={new Set()}
        goals={[]}
        onGoals={() => {}}
      />,
    );
  const pressed = (html: string) => /aria-pressed="true">([^<]+)/.exec(html)?.[1];
  assert.equal(pressed(list('quest')), en.upgrades.filters.quest);
  assert.ok(!list('quest').includes('World Helm'));
  assert.equal(pressed(list('crafted')), en.upgrades.all);
  assert.ok(list('crafted').includes('World Helm'));
});

test('says so when nothing known improves the slot', () => {
  const html = renderToStaticMarkup(
    <SlotUpgradeList
      chosen={null}
      onChoose={() => {}}
      zone={null}
      onZone={() => {}}
      catalog={catalogOf({})}
      character={hero()}
      style={style}
      slot="HEAD"
      collected={new Set()}
      goals={[]}
      onGoals={() => {}}
    />,
  );
  assert.ok(html.includes(en.upgrades.nothing));
  assert.ok(html.includes(en.upgrades.emptyBasis(style.name.en)));
});

test('lets every gear slot open its upgrades, also the empty ones', () => {
  const character = hero({ equipment: [worn('MAIN_HAND', { twoHanded: true })] });
  const isDisabled = (slot: string) =>
    renderToStaticMarkup(
      <GearSlot slot={slot} character={character} side="right" select={() => {}} upgrade={() => {}} />,
    ).includes('disabled=""');
  assert.deepEqual(
    ['HEAD', 'MAIN_HAND', 'OFF_HAND', 'SHIRT'].map(isDisabled),
    [false, false, true, true],
  );
});

const inLog = (...ids: number[]) =>
  hero({ questsInProgress: ids.map((id) => ({ id, name: `Quest ${id}`, area: 'Wetlands' })) });
const rewards = (items: Record<string, GearItem>, character: Character, owned?: Set<number>) =>
  rewardsInLog(
    catalogOf(items, { quests: { 7: quest(), 8: quest({ name: 'Another Quest' }) } }),
    character, style, owned,
  ).map(({ rating }) => rating.item);

test('finds the active quests whose reward improves the gear, best first', () => {
  const items = {
    10: piece([fromQuest]),
    11: piece([{ kind: 'quest', quest: 8 }], { slot: 'Legs', stats: { intellect: 30 } }),
    12: piece([{ kind: 'quest', quest: 8 }], { slot: 'Feet', type: 'Plate' }),
    13: piece([{ kind: 'quest', quest: 9 }], { slot: 'Waist' }),
  };
  assert.deepEqual(rewards(items, inLog(7, 8)), [11, 10]);
  assert.deepEqual(rewards(items, inLog(7)), [10]);
  assert.deepEqual(rewards(items, hero()), []);
  assert.deepEqual(rewards(items, inLog(7, 8), new Set([11])), [10]);
  const better = { ...inLog(7), equipment: [
    worn('HEAD', { details: { lines: [{ text: '+40 Intellect' }], requirements: [], spells: [] } }),
  ] };
  assert.deepEqual(rewards(items, better), []);
});

test('a quest that lets you choose shows only its best piece', () => {
  const choice: GearSource = { kind: 'quest', quest: 7, options: 2 };
  const items = {
    10: piece([choice]),
    11: piece([choice], { slot: 'Legs', stats: { intellect: 30 } }),
    12: piece([fromQuest], { slot: 'Feet' }),
  };
  assert.deepEqual(rewards(items, inLog(7)), [11, 12]);
});

test('a reward the character cannot wear yet comes last and says from which level', () => {
  const items = {
    10: piece([fromQuest]),
    11: piece([fromQuest], { slot: 'Legs', stats: { intellect: 60 }, requiredLevel: 44 }),
  };
  assert.deepEqual(rewards(items, inLog(7)), [10, 11]);
});

test('the quest log names the slot and the quest of each useful reward', () => {
  const list = (character: Character) =>
    renderToStaticMarkup(
      <QuestGearList
        catalog={catalogOf({ 10: piece([fromQuest, { kind: 'world' }]) })}
        character={character}
        style={style}
        collected={new Set()}
        goals={[]}
        onGoals={() => undefined}
      />,
    );
  const html = list(inLog(7));
  assert.ok(html.includes(en.quests.gear));
  assert.match(html, /Head · A Test Quest/);
  assert.match(html, /<small>Wetlands<\/small>/);
  assert.match(html, /\+20 Intellect/);
  assert.ok(!html.includes(en.upgrades.inLog) && !html.includes(en.upgrades.ways.world));
  assert.equal(list(hero()), '');
});

test('the quest reward file matches the slot files', () => {
  const read = (file: string): GearCatalog =>
    JSON.parse(
      readFileSync(new URL(`../shared/gear-upgrades/${file}.json`, import.meta.url), 'utf8'),
    );
  const { generatedAt, ...expected } = questRewardCatalog(GEAR_FILES.map(read));
  const { generatedAt: _, ...written } = read(QUEST_REWARDS_FILE);
  assert.deepEqual(written, JSON.parse(JSON.stringify(expected)));
  assert.ok(Object.keys(written.items).length > 1000);
});

test('a special effect leaves a piece without comparison only when it may help', () => {
  const plain = { stats: { intellect: 5 } };
  const wearing = hero({ equipment: [worn('HEAD')] });
  const items = {
    10: piece([fromQuest], { ...plain, effects: ['Equip: Increases movement speed slightly.'] }),
    11: piece([fromQuest], { ...plain, effects: ['Use: Stuns the target for 5 sec.'] }),
  };
  const { upgrades, unrated } = review(items, 'HEAD', wearing);
  assert.deepEqual(upgrades, []);
  assert.deepEqual(unrated.map(({ rating }) => rating.item), [11]);
});

test('a bonus against some enemies leaves a piece without comparison only when it could be enough', () => {
  const details = { lines: [{ text: '+20 Strength' }], requirements: [], spells: [] };
  const wearing = hero({ class: 'Warrior', equipment: [worn('HEAD', { details })] });
  const against = (amount: number) =>
    piece([fromQuest], {
      stats: { strength: 10 }, effects: [`Equip: Attack power against undead increased by ${amount}.`],
    });
  const damage = playstylesFor('Warrior').find(({ id }) => id === 'damage')!;
  const { upgrades, unrated } = reviewSlot(
    catalogOf({ 10: against(10), 11: against(60) }), wearing, damage, 'HEAD',
  );
  assert.deepEqual(upgrades, []);
  assert.deepEqual(unrated.map(({ rating }) => rating.item), [11]);
});

test('the list says how many pieces cannot be compared, also those it does not show', () => {
  const stuns = { stats: { intellect: 1 }, effects: ['Use: Stuns the target for 5 sec.'] };
  const items = (count: number) =>
    Object.fromEntries(
      Array.from({ length: count }, (_, index) => [100 + index, piece([fromQuest], stuns)]),
    );
  const wearing = hero({ equipment: [worn('HEAD')] });
  const shown = (count: number) =>
    renderToStaticMarkup(
      <SlotUpgradeList
        slot="HEAD" catalog={catalogOf(items(count))} character={wearing} style={style}
        collected={new Set()} chosen={null} onChoose={() => {}} zone={null} onZone={() => {}}
        goals={[]} onGoals={() => {}}
      />,
    );
  assert.match(shown(25), /25 pieces with effects we cannot compare/);
  assert.equal(shown(25).match(/class="loot-row/g)?.length, 20);
  assert.ok(shown(25).includes(en.upgrades.highest(20)));
  assert.ok(!shown(20).includes(en.upgrades.highest(20)));
});

test('pieces with expertise or haste keep them in the catalog', () => {
  const statsIn = (file: string, item: number) =>
    (JSON.parse(
      readFileSync(new URL(`../shared/gear-upgrades/${file}.json`, import.meta.url), 'utf8'),
    ) as GearCatalog).items[item].stats;
  const EDGEMASTERS_HANDGUARDS = 14551;
  const DEEPWELL_ARMGUARDS = 278657;
  const RING_OF_ROOT_AND_STAR = 278506;
  assert.equal(statsIn('hands', EDGEMASTERS_HANDGUARDS).expertise, 10);
  assert.equal(statsIn('wrist', DEEPWELL_ARMGUARDS).haste, 10);
  assert.equal(statsIn('finger', RING_OF_ROOT_AND_STAR).expertise, 11);
});
