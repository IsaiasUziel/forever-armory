import {
  rankDungeons,
  reviewDungeon,
  type DungeonReview,
  type LootCatalog,
  type RatedDrop,
} from './dungeon-loot';
import data from './loot-catalog.json';
import type { Playstyle } from './playstyles';
import type { Character } from './types';

const catalog = data as unknown as LootCatalog;

export const rankedLoot = (character: Character, style: Playstyle): DungeonReview[] =>
  rankDungeons(
    catalog.dungeons.map((dungeon) => reviewDungeon(dungeon, catalog.items, character, style)),
    character.level,
  );

export function bestDrops({ suited }: DungeonReview): RatedDrop[] {
  const best = new Map<string, RatedDrop>();
  for (const drop of suited)
    if (drop.fromLevel === null && drop.gain > (best.get(drop.slot)?.gain ?? 0))
      best.set(drop.slot, drop);
  return [...best.values()].sort((a, b) => b.gain - a.gain);
}
