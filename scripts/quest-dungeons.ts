import type { GearQuest } from '../shared/gear-upgrades';
import dungeonCatalog from '../shared/dungeon-catalog.json';
import lootCatalog from '../shared/loot-catalog.json';

const INSTANCED = new Set<GearQuest['group']>(['dungeon', 'raid']);

const wings = new Map<number, string[]>();
for (const { id, name } of lootCatalog.dungeons)
  for (const quest of (dungeonCatalog.dungeons as Record<string, { quests: number[] }>)[id].quests)
    wings.set(quest, [...(wings.get(quest) ?? []), name]);

function sharedStart(names: string[][]): string[] {
  const [first] = names;
  const end = first.findIndex((word, index) => names.some((words) => words[index] !== word));
  return end < 0 ? first : first.slice(0, end);
}

export function sharedName(names: string[]): string | undefined {
  const words = names.map((name) => name.split(' '));
  const start = sharedStart(words);
  const end = sharedStart(words.map((list) => list.toReversed())).toReversed();
  return (start.length ? start : end).join(' ') || undefined;
}

export function dungeonOfQuest(id: number, group: GearQuest['group']): string | undefined {
  const names = wings.get(id);
  return names && INSTANCED.has(group) ? sharedName(names) : undefined;
}
