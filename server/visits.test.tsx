import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Character, EquipmentItem } from '../shared/types';
import { SinceLastVisit } from '../src/components/SinceLastVisit';
import {
  nextVisit,
  recordVisit,
  dismissChanges,
  forgetVisits,
  snapshotOf,
  VISIT_GAP_MS,
  visitChanges,
} from '../src/lib/visits';

const item = (slot: string, id: number, name = `Item ${id}`): EquipmentItem => ({
  slot, id, name, slotName: slot, quality: 'UNCOMMON', itemLevel: 20, stats: [], enchantments: [],
});
const quest = (id: number) => ({ id, name: `Quest ${id}` });
const skill = (name: string, level: number) => ({
  id: null, name, kind: 'primary' as const, tiers: [{ name, level, max: 150, recipes: [] }],
});
const hero = (extra: Partial<Character> = {}): Character => ({
  id: 1, slug: 'test-hero', name: 'Test', surname: 'Hero', region: 'us', level: 25,
  race: 'Dwarf', raceId: 3, class: 'Shaman', classId: 7, gender: 'MALE', faction: 'Alliance',
  ruleset: 'Normal', averageItemLevel: null, stats: [], specialization: null,
  questsInProgress: [], media: {}, appearance: {}, source: 'blizzard', fetchedAt: '', warnings: [],
  equipment: [item('CHEST', 1), item('FINGER_1', 2), item('FINGER_2', 3)],
  professions: [skill('Cooking', 102)],
  completedQuests: [quest(1), quest(2)],
  ...extra,
});
const compare = (before: Character, after: Character) =>
  visitChanges(snapshotOf(before, 1), after);
const later = VISIT_GAP_MS + 1;

function withStorage(run: (stored: Map<string, string>) => void) {
  const stored = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    },
  });
  try {
    run(stored);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
}

test('an unchanged character has nothing to show', () => {
  assert.equal(compare(hero(), hero()), null);
});

test('levels, gear, finished quests and professions are compared', () => {
  const changes = compare(
    hero(),
    hero({
      level: 27,
      equipment: [item('CHEST', 9), item('FINGER_1', 2), item('FINGER_2', 3), item('HEAD', 8)],
      professions: [skill('Cooking', 110), skill('Fishing', 5)],
      completedQuests: [quest(1), quest(2), quest(3)],
    }),
  );
  assert.deepEqual(changes?.level, { from: 25, to: 27 });
  assert.deepEqual(
    changes?.gear.map((entry) => [entry.item.id, entry.replaced]),
    [[9, 'Item 1'], [8, null]],
  );
  assert.deepEqual(changes?.quests, [quest(3)]);
  assert.deepEqual(changes?.skills, [
    { name: 'Cooking', from: 102, to: 110 },
    { name: 'Fishing', from: null, to: 5 },
  ]);
});

test('swapped rings are not new, and another suffix or a second copy is', () => {
  const rings = (first: EquipmentItem, second: EquipmentItem) =>
    hero({ equipment: [item('CHEST', 1), first, second] });
  assert.equal(compare(hero(), rings(item('FINGER_1', 3), item('FINGER_2', 2))), null);
  const names = (after: Character) => compare(hero(), after)?.gear.map((entry) => entry.item.slot);
  assert.deepEqual(names(rings(item('FINGER_1', 2, 'Band of the Owl'), item('FINGER_2', 3))), ['FINGER_1']);
  assert.deepEqual(names(rings(item('FINGER_1', 2), item('FINGER_2', 2))), ['FINGER_2']);
});

test('data Blizzard did not return is never reported as a change', () => {
  const empty = hero({ equipment: [], professions: [], completedQuests: undefined });
  assert.equal(compare(hero(), empty), null);
  assert.equal(compare(empty, hero()), null);
  const { latest } = nextVisit(nextVisit(null, snapshotOf(hero(), 1)), snapshotOf(empty, 2));
  assert.deepEqual({ ...latest, at: 1 }, snapshotOf(hero(), 1));
});

test('changes stay through refreshes and make way at the next visit', () =>
  withStorage(() => {
    const grown = hero({ level: 26 });
    assert.equal(recordVisit(hero(), 0), null);
    assert.equal(recordVisit(grown, later)?.level?.to, 26);
    assert.equal(recordVisit(grown, later + 1000)?.level?.to, 26);
    assert.equal(recordVisit(grown, later * 3), null);
  }));

test('changes can be hidden, and forgetting a character starts over', () =>
  withStorage((stored) => {
    recordVisit(hero(), 0);
    recordVisit(hero({ level: 26 }), later);
    dismissChanges(hero());
    assert.equal(recordVisit(hero({ level: 26 }), later + 1000), null);
    assert.equal(recordVisit(hero({ level: 27 }), later + 2000)?.level?.from, 26);
    forgetVisits(hero());
    assert.equal(recordVisit(hero({ level: 30 }), later * 3), null);
    const [key, value] = [...stored][0];
    stored.set(key, value.replaceAll('"level":30', '"level":"x"'));
    assert.equal(recordVisit(hero({ level: 31 }), later * 5), null);
  }));

test('goals the new levels put within reach say where to get them', () => {
  const helm = { ...item('HEAD', 9), name: 'Goal Helm' };
  const html = renderToStaticMarkup(
    <SinceLastVisit
      changes={compare(hero(), hero({ level: 27 }))!}
      reached={[
        { id: 'HEAD:9', item: helm, kind: 'dungeon', place: 'Near Dungeon' },
        { id: 'HEAD:8', item: item('HEAD', 8), kind: 'world', place: null },
      ]}
      onSelect={() => undefined}
      onDismiss={() => undefined}
    />,
  );
  assert.match(html, /2 goals within reach/);
  assert.match(html, /Goal Helm.*Head · Near Dungeon.*Head · Auction house/);
});

test('long lists are folded', () => {
  const changes = compare(hero(), hero({ completedQuests: [1, 2, 3, 4, 5, 6, 7, 8].map(quest) }));
  const html = renderToStaticMarkup(
    <SinceLastVisit
      changes={changes!}
      reached={[]}
      onSelect={() => undefined}
      onDismiss={() => undefined}
    />,
  );
  assert.match(html, /6 quests finished/);
  assert.match(html, /Quest 5<.*3 more.*Quest 6</);
  assert.doesNotMatch(html, /Professions|levels gained/);
});
