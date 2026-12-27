import data from './dungeon-catalog.json';
import { collectionOf, type Dungeon, type LootCatalog, type RatedDrop } from './dungeon-loot';
import { reviewDungeonQuests, type DungeonCatalog, type QuestLead } from './dungeon-sheet';
import { lootEquipment } from './loot-equipment';
import lootData from './loot-catalog.json';
import type { Playstyle } from './playstyles';
import { usefulRewards } from './quest-rewards';
import type { Character, EquipmentItem } from './types';

const catalog = data as unknown as DungeonCatalog;
const { items: loot } = lootData as unknown as LootCatalog;

export interface RewardLead {
  drop: RatedDrop;
  quest: QuestLead;
  options?: number;
  active: boolean;
}

const byGain = (a: RewardLead, b: RewardLead) => b.drop.gain - a.drop.gain;

export function questRewards(
  dungeon: Pick<Dungeon, 'id' | 'name'>,
  character: Character,
  style: Playstyle,
  collected: number[],
): RewardLead[] {
  const { active, ready, historyKnown } = reviewDungeonQuests(dungeon, catalog, character);
  const collection = collectionOf(character, loot, style, new Set(collected));
  const from = (quest: QuestLead, isActive: boolean): RewardLead[] => {
    const useful = usefulRewards(quest, catalog.items, character, style, collection)
      .filter(({ drop }) => drop.fromLevel === null)
      .map((reward) => ({ ...reward, quest, active: isActive }))
      .sort(byGain);
    const [choice] = useful.filter(({ options }) => options);
    return [...useful.filter(({ options }) => !options), ...(choice ? [choice] : [])];
  };
  const leads = [
    ...active.flatMap((quest) => from(quest, true)),
    ...(historyKnown
      ? ready.filter(({ giver }) => giver).flatMap((quest) => from(quest, false))
      : []),
  ].sort(byGain);
  const slots = new Set<string>();
  return leads.filter(({ drop }) => !slots.has(drop.slot) && slots.add(drop.slot));
}

export const rewardItem = (
  { item, slot, piece }: RatedDrop,
  character: Character,
): EquipmentItem => lootEquipment({ item, slot, piece }, catalog.sets, character);
