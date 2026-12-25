import {
  reviewLoot,
  wantedNow,
  wearCollected,
  type Dungeon,
  type DungeonReview,
  type LootCatalog,
  type RatedDrop,
} from './dungeon-loot';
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

export const placeKey = (name: string) => name.replace(/^The /, '').toLowerCase();

export function dungeonWithLoot(name: string): Dungeon | undefined {
  const wings = catalog.dungeons.filter((dungeon) =>
    placeKey(dungeon.name).includes(placeKey(name)),
  );
  return wings.length === 1 && wings[0].drops.length ? wings[0] : undefined;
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
): Character =>
  wearCollected(character, catalog.items, style, new Set(collected), character.level);

export function bestDrops(review: DungeonReview): RatedDrop[] {
  const best = new Map<string, RatedDrop>();
  for (const drop of wantedNow(review))
    if (drop.gain > (best.get(drop.slot)?.gain ?? 0)) best.set(drop.slot, drop);
  return [...best.values()].sort((a, b) => b.gain - a.gain);
}
