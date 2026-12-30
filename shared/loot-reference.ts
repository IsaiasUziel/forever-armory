import {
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
import type { Character, EquipmentItem } from './types';

const catalog = data as unknown as LootCatalog;

export const rankedLoot = (
  character: Character,
  style: Playstyle,
  collected: number[],
): DungeonReview[] => reviewLoot(catalog, character, style, new Set(collected));

export const dungeonWithId = (id: string): Dungeon | undefined =>
  catalog.dungeons.find((dungeon) => dungeon.id === id);

export function dungeonNamed(name: string): Dungeon | undefined {
  const wings = catalog.dungeons.filter((dungeon) => isPartOf(dungeon.name, name));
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
