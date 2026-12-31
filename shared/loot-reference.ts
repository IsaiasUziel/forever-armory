import {
  collectionOf,
  reviewDungeon,
  reviewLoot,
  wantedNow,
  wearCollected,
  type Dungeon,
  type DungeonReview,
  type LootCatalog,
  type RatedDrop,
} from './dungeon-loot';
import { isPartOf } from './dungeon-sheet';
import data from './loot-catalog.json';
import { lootEquipment } from './loot-equipment';
import type { Playstyle } from './playstyles';
import raidData from './raid-catalog.json';
import { withRaids } from './raid-loot';
import type { Character, EquipmentItem } from './types';

const { dungeons } = data as unknown as LootCatalog;
const raids = raidData as unknown as LootCatalog;
const catalog = withRaids(data as unknown as LootCatalog, raids);

export const lootItems = catalog.items;

export const rankedLoot = (
  character: Character,
  style: Playstyle,
  collected: number[],
): DungeonReview[] =>
  reviewLoot({ ...catalog, dungeons }, character, style, new Set(collected));

export const raidNamed = (name: string): Dungeon | undefined =>
  raids.dungeons.find((raid) => raid.name === name);

export const raidLoot = (
  raid: Dungeon,
  character: Character,
  style: Playstyle,
  collected: number[],
): DungeonReview =>
  reviewDungeon(
    raid, catalog.items, character, style,
    collectionOf(character, catalog.items, style, new Set(collected)),
  );

export const dungeonWithId = (id: string): Dungeon | undefined =>
  dungeons.find((dungeon) => dungeon.id === id);

export function dungeonNamed(name: string): Dungeon | undefined {
  const wings = dungeons.filter((dungeon) => isPartOf(dungeon.name, name));
  return wings.length === 1 ? wings[0] : undefined;
}

export const lootItem = (
  { item, slot }: Pick<RatedDrop, 'item' | 'slot'>,
  character: Character,
): EquipmentItem =>
  lootEquipment({ item, slot, piece: catalog.items[item] }, catalog.sets, character);

export const dressCollected = (
  character: Character,
  style: Playstyle,
  collected: number[],
  others: LootCatalog['items'] = {},
): Character =>
  wearCollected(
    character, { ...others, ...catalog.items }, style, new Set(collected), character.level,
  );

export function bestDrops(review: DungeonReview): RatedDrop[] {
  const best = new Map<string, RatedDrop>();
  for (const drop of wantedNow(review))
    if (drop.gain > (best.get(drop.slot)?.gain ?? 0)) best.set(drop.slot, drop);
  return [...best.values()].sort((a, b) => b.gain - a.gain);
}
