import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { weakSlots } from '../shared/gear-catalog';
import { WINGS } from '../shared/dungeon-wings';
import gearData from '../shared/gear-catalog.json';
import {
  goalId, goalsReachedSince, isGoal, MAX_GOALS, openGoals, parseGoal, planGoals, toggleGoal,
} from '../shared/gear-goals';
import type { GearCatalog, GearItem, GearSource } from '../shared/gear-upgrades';
import lootCatalog from '../shared/loot-catalog.json';
import type { QuestChains } from '../shared/quest-chains';
import { playstylesFor } from '../shared/playstyles';
import type { Character, EquipmentItem } from '../shared/types';
import { GearSlot } from '../src/components/CharacterTab';
import { GoalRoute } from '../src/components/GearGoals';
import { dungeonOfQuest, sharedName } from '../scripts/quest-dungeons';
import { SlotUpgradeList } from '../src/components/SlotUpgrades';
import { en } from '../src/locales/en';
import { readGearCatalogs } from './gear-catalogs';

const style = playstylesFor('Shaman').find(({ id }) => id === 'elemental')!;
const worn = (slot: string, id: number): EquipmentItem => ({
  id, slot, slotName: slot, name: `Worn ${slot}`, quality: 'UNCOMMON', itemLevel: null, stats: [],
  enchantments: [], details: { lines: [], requirements: [], spells: [] },
});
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
const piece = (name: string, sources: GearSource[], extra: Partial<GearItem> = {}): GearItem => ({
  name, icon: 'helm.jpg', quality: 'UNCOMMON', itemLevel: 35, requiredLevel: 30, type: 'Cloth',
  slot: 'Head', stats: { intellect: 20 }, details: { binding: 'Binds when picked up' }, sources,
  ...extra,
});
const catalogs = new Map<string, GearCatalog>([
  ['head', {
    build: '1', generatedAt: '2026-12-28T00:00:00.000Z',
    items: {
      10: piece('Quest Helm', [{ kind: 'quest', quest: 7 }]),
      11: piece('Dungeon Helm', [{ kind: 'dungeon', dungeon: 'near', bosses: ['Test Boss'] }]),
      12: piece('Second Dungeon Helm', [{ kind: 'dungeon', dungeon: 'near', bosses: [] }]),
      13: piece('Market Helm', [{ kind: 'world' }], { details: { binding: 'Binds when equipped' } }),
      14: piece('Lost Helm', [{ kind: 'quest', quest: 8 }]),
    },
    quests: {
      7: { name: 'A Test Quest', level: 38, minLevel: 30, giver: 'Test Giver', zone: 'Wetlands' },
      8: { name: 'A Finished Quest', level: 38, minLevel: 30, zone: 'Wetlands' },
    },
    dungeons: { near: { name: 'Near Dungeon', levels: [35, 45] } },
    suffixes: {}, sets: {},
  }],
]);
const monastery = WINGS['Scarlet Monastery'];
const goals = [13, 11, 14, 12, 10].map((item) => goalId('HEAD', item));
const finished = hero({ completedQuests: [{ id: 8, name: 'A Finished Quest' }] });
const plan = (
  character = finished,
  collected = new Set<number>(),
  chains: QuestChains | null = null,
) => planGoals(goals, catalogs, character, style, collected, chains);
const outline = ({ stops }: ReturnType<typeof plan>) =>
  stops.map(({ place, kind, goals: entries }) => [
    place ?? kind, ...entries.map(({ upgrade }) => upgrade.rating.piece.name),
  ]);

test('groups the goals by place, the easiest place first', () => {
  assert.deepEqual(outline(plan()), [
    ['Wetlands', 'Quest Helm'],
    ['Near Dungeon', 'Dungeon Helm', 'Second Dungeon Helm'],
    ['world', 'Market Helm'],
    ['unknown', 'Lost Helm'],
  ]);
});

const wingCatalog: GearCatalog = {
  ...catalogs.get('head')!,
  items: {
    20: piece('Any Wing Helm', monastery.map((dungeon) => ({ kind: 'dungeon', dungeon, bosses: [] })), {
      requiredLevel: 20,
    }),
    21: piece('Two Wing Helm', monastery.slice(2).map((dungeon) => ({ kind: 'dungeon', dungeon, bosses: [] })), {
      requiredLevel: 20,
    }),
    22: piece('Cathedral Helm', [{ kind: 'dungeon', dungeon: monastery[3], bosses: ['Test Boss'] }], {
      requiredLevel: 20,
    }),
  },
  dungeons: Object.fromEntries(
    lootCatalog.dungeons.map(({ id, name, levels }) => [id, { name, levels: [levels[0], levels[1]] }]),
  ),
};
const planWings = (level: number, ...items: number[]) =>
  planGoals(
    items.map((item) => goalId('HEAD', item)), new Map([['head', wingCatalog]]),
    hero({ level }), style, new Set(),
  );

test('a piece from every wing goes under the dungeon, or with the goals of a wing within reach', () => {
  assert.deepEqual(outline(planWings(40, 20)), [['Scarlet Monastery', 'Any Wing Helm']]);
  assert.deepEqual(outline(planWings(40, 21)), [['Scarlet Monastery Armory', 'Two Wing Helm']]);
  assert.deepEqual(outline(planWings(40, 20, 22)), [
    ['Scarlet Monastery Cathedral', 'Cathedral Helm', 'Any Wing Helm'],
  ]);
  assert.deepEqual(outline(planWings(32, 20, 22)), [
    ['Scarlet Monastery', 'Any Wing Helm'],
    ['Scarlet Monastery Cathedral', 'Cathedral Helm'],
  ]);
  const [{ goals: [, joined] }] = planWings(40, 20, 22).stops;
  assert.deepEqual(joined.upgrade.ways[0].source, {
    kind: 'dungeon', dungeon: 'scarlet-monastery-cathedral', bosses: [],
  });
});

test('every wing of the reference belongs to its dungeon', () => {
  for (const [instance, wings] of Object.entries(WINGS))
    assert.deepEqual(
      lootCatalog.dungeons.filter(({ name }) => name.includes(instance)).map(({ id }) => id).sort(),
      wings.toSorted(),
    );
});

test('finds the goals that the levels gained put within reach', () => {
  const reached = (from: number, to: number, collected: number[] = [], saved = goals) =>
    goalsReachedSince(
      from, saved, catalogs, { ...finished, level: to }, style, new Set(collected),
    ).map(({ upgrade, place }) => [upgrade.rating.piece.name, place]);
  const dungeon = [['Dungeon Helm', 'Near Dungeon'], ['Second Dungeon Helm', 'Near Dungeon']];
  assert.deepEqual(reached(31, 34), [['Quest Helm', 'Wetlands']]);
  assert.deepEqual(reached(34, 35), dungeon);
  assert.deepEqual(reached(29, 40), [['Quest Helm', 'Wetlands'], ...dungeon, ['Market Helm', null]]);
  assert.deepEqual(reached(34, 35, [11]), [dungeon[1]]);
  assert.deepEqual(reached(34, 35, [], []), []);
  assert.deepEqual(reached(35, 45), []);
});

test('sends a quest from the log to the area where the player has it', () => {
  const active = { ...finished, questsInProgress: [{ id: 7, name: 'A Test Quest', area: 'Arathi Highlands' }] };
  assert.equal(plan(active).stops[0].place, 'Arathi Highlands');
});

test('groups a quest of a chain under the zone of the next step', () => {
  const chains: QuestChains = {
    build: '1', generatedAt: '', chains: { 7: [[1], [2], [3]] },
    steps: {
      1: { name: 'First Part', giver: 'Test Giver', zone: 'Desolace' },
      2: { name: 'Second Part' },
      3: { name: 'Third Part', zone: 'Duskwood' },
    },
  };
  const placeWith = (done: number[], active: Character['questsInProgress'] = []) => {
    const character = hero({
      questsInProgress: active,
      completedQuests: [8, ...done].map((id) => ({ id, name: '' })),
    });
    const { stops } = plan(character, new Set(), chains);
    return stops.find((stop) => stop.goals.some(({ id }) => id === 'HEAD:10'))!.place;
  };
  assert.equal(placeWith([]), 'Desolace');
  assert.equal(placeWith([1]), 'Wetlands');
  assert.equal(placeWith([1, 2]), 'Duskwood');
  assert.equal(placeWith([1, 2, 3]), 'Wetlands');
  assert.equal(placeWith([], [{ id: 1, name: 'First Part', area: 'Ashenvale' }]), 'Ashenvale');
  assert.equal(placeWith([], [{ id: 7, name: 'A Test Quest', area: 'Arathi Highlands' }]), 'Arathi Highlands');
  const reached = goalsReachedSince(
    29, goals, catalogs, { ...finished, level: 40 }, style, new Set(), chains,
  );
  assert.equal(reached.find(({ id }) => id === 'HEAD:10')?.place, 'Desolace');
});

test('moves collected pieces out of the route and drops the worn ones', () => {
  const { stops, done } = plan(finished, new Set([10]));
  assert.ok(stops.every(({ place }) => place !== 'Wetlands'));
  assert.deepEqual(done.map(({ id }) => id), ['HEAD:10']);
  const dressed = hero({ equipment: [worn('HEAD', 11)] });
  assert.ok(!openGoals(goals, dressed).includes('HEAD:11'));
  assert.ok(!toggleGoal(goals, 'HEAD:15', dressed).includes('HEAD:11'));
});

test('adds a goal once, removes it again and stops at the limit', () => {
  const [added, full] = [
    toggleGoal([], 'HEAD:10', hero()),
    Array.from({ length: MAX_GOALS }, (_, index) => goalId('LEGS', index + 1)),
  ];
  assert.deepEqual(added, ['HEAD:10']);
  assert.deepEqual(toggleGoal(added, 'HEAD:10', hero()), []);
  assert.deepEqual(toggleGoal(['FINGER_1:30'], 'FINGER_2:30', hero()), []);
  assert.deepEqual(toggleGoal(full, 'HEAD:500', hero()), full);
  assert.equal(toggleGoal(full, 'LEGS:1', hero()).length, MAX_GOALS - 1);
});

test('refuses saved goals that name no known slot or item', () => {
  assert.deepEqual(parseGoal('FINGER_2:30'), { slot: 'FINGER_2', item: 30 });
  for (const broken of ['HEAD', 'HEAD:0', 'SHIRT:5', 'head:5', 'HEAD:5:6', 5, null])
    assert.equal(isGoal(broken), false, String(broken));
});

test('shows the route with a tick to collect each piece and a way to remove it', () => {
  const html = renderToStaticMarkup(
    <GoalRoute
      catalogs={catalogs}
      style={style}
      character={finished}
      goals={goals}
      collected={new Set([10])}
      onGoals={() => {}}
      onCollected={() => {}}
    />,
  );
  for (const text of [
    '<span lang="en">Near Dungeon</span>', `${en.goals.got}: Dungeon Helm`, en.goals.stops.world,
    en.goals.stops.unknown, en.goals.noWay, en.goals.remove, en.goals.done(1),
  ])
    assert.ok(html.includes(text), text);
  assert.equal(html.match(/checked=""/g)?.length, 1);
});

test('shows in the slot list which pieces are goals', () => {
  const html = renderToStaticMarkup(
    <SlotUpgradeList
      chosen={null}
      onChoose={() => {}}
      zone={null}
      onZone={() => {}}
      catalog={catalogs.get('head')!}
      character={finished}
      style={style}
      slot="HEAD"
      collected={new Set()}
      goals={['HEAD:11']}
      onGoals={() => {}}
    />,
  );
  assert.deepEqual(
    [...html.matchAll(/aria-pressed="true" aria-label="([^"]+)"/g)].map(([, label]) => label),
    [`${en.goals.add}: Dungeon Helm`],
  );
});

const withItemLevel = (level: number) =>
  Number(Object.entries(gearData.itemLevels).find(([, itemLevel]) => itemLevel === level)![0]);

test('names empty slots and then the oldest pieces as the weakest, three at most', () => {
  const old = [worn('LEGS', withItemLevel(24)), worn('WRIST', withItemLevel(20)), worn('FEET', withItemLevel(22))];
  const recent = worn('CHEST', withItemLevel(42));
  const filled = ['HEAD', 'NECK', 'SHOULDER', 'BACK', 'HANDS', 'WAIST', 'FINGER_1', 'FINGER_2', 'MAIN_HAND', 'OFF_HAND']
    .map((slot) => worn(slot, 0));
  const weakest = (equipment: EquipmentItem[]) => weakSlots(hero({ equipment }));
  assert.deepEqual(weakest([...filled, ...old, recent]), ['WRIST', 'FEET', 'LEGS']);
  assert.deepEqual(weakest([...filled.slice(1), ...old, recent]), ['HEAD', 'WRIST', 'FEET']);
  assert.deepEqual(weakest([...filled, recent, ...old.map((item) => ({ ...item, id: 0 }))]), []);
  assert.deepEqual(weakest([]), []);
});

test('marks a weak slot in the armory, also for screen readers', () => {
  const render = (weak: string[]) =>
    renderToStaticMarkup(
      <GearSlot
        slot="HEAD"
        character={{ ...hero(), weakSlots: weak }}
        side="right"
        select={() => {}}
        upgrade={() => {}}
      />,
    );
  assert.ok(render(['HEAD']).includes(`aria-label="Head: Empty. ${en.character.weakSlot}"`));
  assert.ok(!render(['LEGS']).includes('weak-mark'));
});

test('wings that share a quest go under the name they have in common', () => {
  assert.equal(sharedName(['Test Keep']), 'Test Keep');
  assert.equal(sharedName(['Test Keep East', 'Test Keep West']), 'Test Keep');
  assert.equal(sharedName(['Lower Test Spire', 'Upper Test Spire']), 'Test Spire');
  assert.equal(sharedName(['One', 'Two']), undefined);
});

test('the gear files name the dungeon of every quest the dungeon sheets list', async () => {
  const files = await readGearCatalogs(
    ['HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET',
      'FINGER_1', 'TRINKET_1', 'MAIN_HAND', 'RANGED'].map((slot) => goalId(slot, 1)),
  );
  const named = new Set<string>();
  for (const { quests } of files.values())
    for (const [id, { group, dungeon }] of Object.entries(quests)) {
      assert.equal(dungeon, dungeonOfQuest(Number(id), group), id);
      if (dungeon) named.add(id);
    }
  assert.ok(named.size > 150, String(named.size));
});
