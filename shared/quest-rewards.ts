import {
  isWanted,
  reviewDungeon,
  type Collection,
  type LootCatalog,
  type RatedDrop,
} from './dungeon-loot';
import type { QuestLead } from './dungeon-sheet';
import type { Playstyle } from './playstyles';
import type { Character } from './types';

export interface UsefulReward {
  drop: RatedDrop;
  options?: number;
}

export function usefulRewards(
  { name, rewards = [] }: Pick<QuestLead, 'name' | 'rewards'>,
  items: LootCatalog['items'],
  character: Character,
  style: Playstyle,
  collection?: Collection,
): UsefulReward[] {
  const { suited } = reviewDungeon(
    {
      id: name, name, levels: [0, 0],
      drops: rewards.map(({ item }) => ({ item, bosses: [] })),
    },
    items, character, style, collection,
  );
  return suited.filter(isWanted).map((drop) => ({
    drop,
    options: rewards.find(({ item }) => item === drop.item)?.options,
  }));
}
