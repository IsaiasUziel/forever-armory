import {
  reviewLoot,
  wantedNow,
  wearCollected,
  type DungeonReview,
  type LootCatalog,
  type RatedDrop,
} from './dungeon-loot';
import data from './loot-catalog.json';
import type { Playstyle } from './playstyles';
import type { Character } from './types';

const catalog = data as unknown as LootCatalog;

export const rankedLoot = (
  character: Character,
  style: Playstyle,
  collected: number[],
): DungeonReview[] => reviewLoot(catalog, character, style, new Set(collected));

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
