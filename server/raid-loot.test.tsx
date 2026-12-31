import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { raidCatalog } from '../scripts/raid-pieces';
import { computedSteps } from '../shared/computed-steps';
import dungeonData from '../shared/dungeon-catalog.json';
import {
  canUse,
  rankDungeons,
  reviewDungeon,
  slotSource,
  type Dungeon,
  type LootCatalog,
  type LootItem,
} from '../shared/dungeon-loot';
import type { DungeonCatalog } from '../shared/dungeon-sheet';
import { RAIDS } from '../shared/endgame';
import { GEAR_FILES, type GearCatalog } from '../shared/gear-upgrades';
import lootData from '../shared/loot-catalog.json';
import { nextUpgrade } from '../shared/loot-outlook';
import { playstylesFor } from '../shared/playstyles';
import raidData from '../shared/raid-catalog.json';
import { withRaids } from '../shared/raid-loot';
import type { Character, EquipmentItem } from '../shared/types';
import { DungeonLoot } from '../src/components/DungeonsTab';
import { RaidSheet } from '../src/components/RaidSheet';
import { en } from '../src/locales/en';

const raids = raidData as unknown as LootCatalog;
const loot = lootData as unknown as LootCatalog;
const all = withRaids(loot, raids);
const style = (characterClass: string, id: string) =>
  playstylesFor(characterClass).find((entry) => entry.id === id)!;
const worn = (slot: string, stats: string[]) =>
  ({ id: 900, slot, name: `${slot} item`, quality: 'RARE', stats, enchantments: [] }) as unknown as EquipmentItem;
const hero = (extra: Partial<Character> = {}): Character =>
  ({
    name: 'Test', surname: 'Hero', region: 'us', level: 60, race: 'Human', class: 'Priest',
    faction: 'Alliance', equipment: [worn('HEAD', ['+5 Intellect'])], professions: [],
    questsInProgress: [], completedQuests: [],
    specialization: {
      name: 'Shadow', spentPoints: 51, totalPoints: 51, unspentPoints: 0, talents: [],
      branches: [{ name: 'Shadow', spentPoints: 51, talents: [] }],
    },
    ...extra,
  }) as unknown as Character;
const piece = (extra: Partial<LootItem> = {}): LootItem => ({
  name: 'Piece', quality: 'EPIC', itemLevel: 65, requiredLevel: 60, slot: 'Head', type: 'Cloth',
  icon: 'x.jpg', stats: { spellDamage: 30 }, details: {}, ...extra,
});
const place = (id: string, items: number[], raid = false): Dungeon => ({
  id, name: id, levels: raid ? [60, 60] : [55, 60], ...(raid ? { raid } : {}),
  drops: items.map((item) => ({ item, bosses: ['Boss'] })),
});
const shadow = style('Priest', 'shadow');

test('the catalog lists every open raid with the pieces of the slot lists', () => {
  const catalogs = GEAR_FILES.map((file): GearCatalog =>
    JSON.parse(readFileSync(new URL(`../shared/gear-upgrades/${file}.json`, import.meta.url), 'utf8')),
  );
  const derived = raidCatalog(catalogs);
  assert.deepEqual(raids.dungeons, derived.dungeons);
  assert.deepEqual(raids.dungeons.map(({ name }) => name), RAIDS.map(({ name }) => name));
  for (const [id, { set, ...item }] of Object.entries(raids.items)) {
    assert.deepEqual(item, derived.items[id]);
    if (set !== undefined) assert.ok(raids.sets[set].effects.length, item.name);
  }
  for (const { name, drops } of raids.dungeons) {
    assert.ok(drops.length, name);
    assert.ok(drops.every(({ item }) => raids.items[item]), name);
  }
  assert.equal(new Set(all.dungeons.map(({ id }) => id)).size, all.dungeons.length);
});

test('a dungeon that still helps comes before a raid, and a raid before one that does not', () => {
  const items = { 1: piece(), 2: piece({ stats: { spellDamage: 60 } }), 3: piece({ stats: {} }) };
  const reviews = [place('raid', [2], true), place('spent', [3]), place('useful', [1])].map(
    (entry) => reviewDungeon(entry, items, hero(), shadow),
  );
  assert.deepEqual(
    rankDungeons(reviews, 60).map(({ dungeon }) => dungeon.id), ['useful', 'raid', 'spent'],
  );
  const bare = reviews.map(({ dungeon }) =>
    reviewDungeon(dungeon, items, hero({ equipment: [] }), shadow),
  );
  assert.equal(slotSource(bare, 'HEAD')?.dungeon.id, 'useful');
});

test('the next piece comes from a raid only when no dungeon has a better one', () => {
  const items: LootCatalog['items'] = {
    1: piece(), 2: piece({ name: 'Raid helm', stats: { spellDamage: 90 } }),
    3: piece({ name: 'Dungeon helm', stats: { spellDamage: 60 } }),
  };
  const from = (dungeons: Dungeon[]) => {
    const [drop] = reviewDungeon(dungeons[0], items, hero(), shadow).suited;
    return nextUpgrade(drop, { ...loot, dungeons, items }, hero(), shadow)?.piece.name;
  };
  const start = place('start', [1]);
  assert.equal(from([start, place('raid', [2], true), place('other', [3])]), 'Dungeon helm');
  assert.equal(from([start, place('raid', [2], true)]), 'Raid helm');
});

test('thrown weapons are for classes whose attacks use them', () => {
  const knives = piece({ slot: 'Thrown', type: 'Thrown' });
  const users = ['Warrior', 'Rogue', 'Hunter', 'Mage'].filter((characterClass) =>
    canUse(knives, { class: characterClass, level: 60 }),
  );
  assert.deepEqual(users, ['Warrior', 'Rogue']);
});

const tab = (character: Character) =>
  renderToStaticMarkup(
    <DungeonLoot
      data={{ loot: all, sheets: dungeonData as unknown as DungeonCatalog }}
      style={shadow}
      character={character}
      collected={new Set()}
      goals={[]}
      onGoals={() => undefined}
      onCollected={() => undefined}
      onPlaystyle={() => undefined}
    />,
  );

test('raids have their own group, with shortcuts only for characters who can enter', () => {
  const group = `<optgroup label="${en.dungeons.raids}">`;
  const shortcuts = `aria-label="${en.dungeons.raids}"`;
  const capped = tab(hero());
  assert.ok(capped.includes(group) && capped.includes(shortcuts));
  assert.match(capped, /Hyjal Summit · 20 players · improves \d+ slots/);
  const leveling = tab(hero({ level: 45 }));
  assert.ok(leveling.includes(group) && !leveling.includes(shortcuts));
});

test('the raid sheet shows how to enter and the bosses that help most first', () => {
  const items = { 1: piece(), 2: piece({ slot: 'Neck' }), 3: piece({ stats: {} }) };
  const dungeon: Dungeon = {
    ...place("Onyxia's Lair", [], true),
    drops: [
      { item: 3, bosses: ['Alpha'] }, { item: 1, bosses: ['Omega'] }, { item: 2, bosses: ['Omega'] },
    ],
  };
  const html = renderToStaticMarkup(
    <RaidSheet
      review={reviewDungeon(dungeon, items, hero(), shadow)}
      loot={{ ...loot, items }}
      character={hero()}
      onOpen={() => undefined}
    />,
  );
  assert.ok(html.includes('40 players') && html.includes(en.endgame.requires('Drakefire Amulet')));
  assert.ok(html.indexOf('Omega') < html.indexOf('Alpha'));
});

test('the first raid of a plan names its best pieces and links to its loot', () => {
  const step = computedSteps(hero(), 'raids', 'en').find(({ id }) => id === 'first-raid')!;
  const [group] = step.action.groups!;
  const names = new Set(Object.values(raids.items).map(({ name }) => name));
  assert.ok(group.entries.length > 0 && group.entries.every(({ name }) => names.has(name)));
  assert.deepEqual(step.action.links, [
    { tab: 'dungeons', dungeon: { id: 'the-barrow-deeps', name: 'The Barrow Deeps' } },
  ]);
  const undressed = computedSteps(hero({ equipment: [] }), 'raids', 'en');
  assert.equal(undressed.find(({ id }) => id === 'first-raid')!.action.groups, undefined);
});

test('a raid piece ticked as collected is equipped by the plan and not sought again', () => {
  const plan = (collected: number[]) =>
    new Map(
      computedSteps(hero(), 'raids', 'en', [], null, collected).map(({ id, action }) => [id, action]),
    );
  const [{ item }] = plan([]).get('first-raid')!.groups![0].entries;
  const after = plan([item!.id]);
  assert.ok(after.get('equip-collected')!.nextStep.includes(item!.name));
  const entries = after.get('first-raid')!.groups?.flatMap((group) => group.entries) ?? [];
  assert.ok(entries.every(({ name }) => name !== item!.name));
});
