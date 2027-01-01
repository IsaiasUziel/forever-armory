import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import dungeonCatalog from '../shared/dungeon-catalog.json';
import {
  reviewSlot,
  waysTo,
  type GearCatalog,
  type GearItem,
  type GearQuest,
  type GearSource,
} from '../shared/gear-upgrades';
import { entranceZones, isEnemyCity, upgradesIn, zoneCounts, zoneFinder } from '../shared/gear-zones';
import loot from '../shared/loot-catalog.json';
import { playstylesFor } from '../shared/playstyles';
import type { QuestChains } from '../shared/quest-chains';
import type { Character } from '../shared/types';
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
const piece = (name: string, sources: GearSource[]): GearItem => ({
  name, icon: 'helm.jpg', quality: 'UNCOMMON', itemLevel: 35, requiredLevel: 30,
  type: 'Cloth', slot: 'Head', stats: { intellect: 20 },
  details: { binding: 'Binds when picked up' }, sources,
});
const quest = (extra: Partial<GearQuest> = {}): GearQuest => ({
  name: 'A Test Quest', level: 38, minLevel: 30, giver: 'Test Giver', zone: 'Wetlands', ...extra,
});
const catalogOf = (items: Record<string, GearItem>, quests = { 7: quest() }): GearCatalog => ({
  build: '1', generatedAt: '2026-12-28T00:00:00.000Z', items, quests,
  dungeons: {
    uldaman: { name: 'Uldaman', levels: [35, 45] },
    ragefire: { name: 'Ragefire Chasm', levels: [35, 45] },
    spire: { name: 'Lower Blackrock Spire', levels: [35, 45] },
  },
  suffixes: {}, sets: {},
});
const fromQuest: GearSource = { kind: 'quest', quest: 7 };
const zones = (
  source: GearSource,
  character = hero(),
  details = quest(),
  chains: QuestChains | null = null,
) => {
  const catalog = catalogOf({}, { 7: details });
  return waysTo(piece('Helm', [source]), catalog, character).flatMap(
    zoneFinder(catalog, character, chains),
  );
};

test('places each source in the zone where the player has to go', () => {
  assert.deepEqual(zones(fromQuest), ['Wetlands']);
  assert.deepEqual(zones({ kind: 'creature', place: 'Ashenvale', names: [] }), ['Ashenvale']);
  assert.deepEqual(zones({ kind: 'vendor', name: 'Test', place: 'Stormwind City' }), ['Stormwind']);
  assert.deepEqual(zones({ kind: 'dungeon', dungeon: 'uldaman', bosses: [] }), ['Badlands']);
  assert.deepEqual(zones({ kind: 'dungeon', dungeon: 'spire', bosses: [] }), [
    'Burning Steppes', 'Searing Gorge',
  ]);
  for (const source of [
    { kind: 'world' }, { kind: 'pvp' }, { kind: 'reputation', reputation: 'Test', standing: 8 },
  ] as GearSource[])
    assert.deepEqual(zones(source), []);
});

test('sends a quest from the log to its area, or to its dungeon', () => {
  const active = (area: string) =>
    hero({ questsInProgress: [{ id: 7, name: 'A Test Quest', area }] });
  assert.deepEqual(zones(fromQuest, active('Uldaman')), ['Wetlands']);
  assert.deepEqual(zones(fromQuest, active('Shaman')), ['Wetlands']);
  assert.deepEqual(zones(fromQuest, active('Uldaman'), quest({ dungeon: 'Uldaman' })), ['Badlands']);
  const inLog = { source: fromQuest, group: 'easy', fromLevel: null, inLog: true } as const;
  const find = zoneFinder(
    { quests: { 7: quest(), 8: quest({ zone: 'Arathi Highlands' }) }, dungeons: {} }, hero(),
  );
  assert.deepEqual(find({ ...inLog, area: 'Arathi Highlands' }), ['Arathi Highlands']);
});

test('follows the next step of a chain, and a quest found inside a dungeon', () => {
  const chains: QuestChains = {
    build: '1', generatedAt: '',
    steps: {
      6: { name: 'First Part', giver: 'Other Giver', zone: 'Loch Modan' },
      7: { name: 'A Test Quest', giver: 'Test Giver', zone: 'Wetlands' },
    },
    chains: { 7: [[6], [7]] },
  };
  const started = hero({ completedQuests: [{ id: 6, name: 'First Part' }] });
  assert.deepEqual(zones(fromQuest, hero(), quest(), chains), ['Loch Modan']);
  assert.deepEqual(zones(fromQuest, started, quest(), chains), ['Wetlands']);
  const inside = quest({ zone: undefined, dungeon: 'Uldaman' });
  assert.deepEqual(zones(fromQuest, hero(), inside), ['Badlands']);
  const unknown = { ...chains, steps: { ...chains.steps, 6: { name: 'First Part' } } };
  assert.deepEqual(zones(fromQuest, hero(), inside, unknown), []);
});

const unratedHelm = (zone: string): GearItem => ({
  ...piece('Odd Helm', [{ kind: 'vendor', name: 'Odd Vendor', place: zone }]),
  stats: {}, effects: ['Use: Does something odd.'],
});
const items = {
  10: piece('Both Helm', [fromQuest, { kind: 'dungeon', dungeon: 'uldaman', bosses: [] }]),
  11: piece('Vendor Helm', [{ kind: 'vendor', name: 'Test Vendor', place: 'Wetlands' }]),
  12: piece('World Helm', [{ kind: 'world' }]),
};

test('counts the pieces of each zone and keeps only the ways that are there', () => {
  const catalog = catalogOf(items);
  const { upgrades } = reviewSlot(catalog, hero(), style, 'HEAD');
  const zonesOf = zoneFinder(catalog, hero());
  assert.deepEqual(zoneCounts(upgrades, [], zonesOf), [['Badlands', 1], ['Wetlands', 2]]);
  assert.deepEqual(
    upgradesIn('Badlands', upgrades, zonesOf).map(({ rating, ways }) => [
      rating.piece.name, ways.map(({ source }) => source.kind),
    ]),
    [['Both Helm', ['dungeon']]],
  );
});

test('the list follows the chosen zone, also in a slot with nothing there', () => {
  const list = (zone: string | null) =>
    renderToStaticMarkup(
      <SlotUpgradeList
        chosen={null}
        onChoose={() => {}}
        zone={zone}
        onZone={() => {}}
        catalog={catalogOf(items)}
        character={hero()}
        style={style}
        slot="HEAD"
        collected={new Set()}
        goals={[]}
        onGoals={() => {}}
      />,
    );
  const shown = (html: string) =>
    Object.values(items).map(({ name }) => name).filter((name) => html.includes(name));
  assert.deepEqual(shown(list(null)), ['Both Helm', 'Vendor Helm', 'World Helm']);
  assert.deepEqual(shown(list('Wetlands')), ['Both Helm', 'Vendor Helm']);
  const empty = list('Desolace');
  assert.deepEqual(shown(empty), []);
  assert.ok(empty.includes(en.upgrades.nothingIn('Desolace')));
  assert.ok(empty.includes('>Desolace</option>'));
  assert.ok(empty.includes('Wetlands (2)'));
});

test('the number of a zone leaves out the pieces that cannot be compared', () => {
  const labels = (zone: string) => {
    const html = renderToStaticMarkup(
      <SlotUpgradeList
        chosen={null}
        onChoose={() => {}}
        zone={null}
        onZone={() => {}}
        catalog={catalogOf({ ...items, 14: unratedHelm(zone) })}
        character={hero()}
        style={style}
        slot="HEAD"
        collected={new Set()}
        goals={[]}
        onGoals={() => {}}
      />,
    );
    assert.ok(html.includes('Odd Helm'));
    return [...html.matchAll(/<option value="[^"]+"[^>]*>([^<]*)</g)].map(([, label]) => label);
  };
  assert.deepEqual(labels('Desolace'), ['Badlands (1)', 'Desolace', 'Wetlands (2)']);
  assert.deepEqual(labels('Wetlands'), ['Badlands (1)', 'Wetlands (2)']);
});

test('cities of the opposing faction come last, in their own group', () => {
  const list = (faction: string, zone: string | null = null) =>
    renderToStaticMarkup(
      <SlotUpgradeList
        chosen={null}
        onChoose={() => {}}
        zone={zone}
        onZone={() => {}}
        catalog={catalogOf({
          ...items,
          13: piece('Chasm Helm', [{ kind: 'dungeon', dungeon: 'ragefire', bosses: [] }]),
        })}
        character={hero({ faction })}
        style={style}
        slot="HEAD"
        collected={new Set()}
        goals={[]}
        onGoals={() => {}}
      />,
    );
  const options = (html: string) => {
    const [open, enemy = ''] = html.split(`<optgroup label="${en.upgrades.enemyCities}">`);
    return [open, enemy].map((part) => [...part.matchAll(/<option value="([^"]+)"/g)].map(([, name]) => name));
  };
  assert.deepEqual(options(list('Alliance')), [['Badlands', 'Wetlands'], ['Orgrimmar']]);
  assert.deepEqual(options(list('Horde')), [['Badlands', 'Orgrimmar', 'Wetlands'], []]);
  assert.deepEqual(options(list('Alliance', 'The Undercity')), [
    ['Badlands', 'Wetlands'], ['The Undercity', 'Orgrimmar'],
  ]);
  const enemies = (faction: string) =>
    ['Darnassus', 'Ironforge', 'Stormwind', 'Orgrimmar', 'The Undercity', 'Thunder Bluff', 'Wetlands']
      .filter((zone) => isEnemyCity(zone, { faction }));
  assert.deepEqual(enemies('Alliance'), ['Orgrimmar', 'The Undercity', 'Thunder Bluff']);
  assert.deepEqual(enemies('Horde'), ['Darnassus', 'Ironforge', 'Stormwind']);
  assert.deepEqual(enemies('Unknown'), []);
});

test('every dungeon with a known place has the same entrance here', () => {
  const places = dungeonCatalog.dungeons as Record<string, { place?: string }>;
  const unknown = loot.dungeons.flatMap(({ id, name }) => {
    const { place } = places[id];
    const entrance = entranceZones(name);
    if (place && place !== 'Blackrock Mountain') assert.deepEqual(entrance, [place], name);
    return entrance.length ? [] : [name];
  });
  assert.deepEqual(unknown, ['The Drowned City']);
});

test('no zone of the gear files is taken for a dungeon', () => {
  const folder = new URL('../shared/gear-upgrades/', import.meta.url);
  for (const file of readdirSync(folder)) {
    const { quests, items } = JSON.parse(readFileSync(new URL(file, folder), 'utf8')) as GearCatalog;
    const named = [
      ...Object.values(quests).flatMap(({ zone }) => zone ?? []),
      ...Object.values(items).flatMap(({ sources }) =>
        sources.flatMap((source) => (source.kind === 'creature' || source.kind === 'vendor' ? source.place : [])),
      ),
    ];
    assert.deepEqual(
      [...new Set(named)].filter((zone) => entranceZones(zone).length && zone !== 'Blackrock Mountain'),
      [], file,
    );
  }
});
