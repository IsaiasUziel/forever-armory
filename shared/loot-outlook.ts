import { HEAVIER_ARMOR_LEVEL } from './armor';
import {
  canUse,
  competesFor,
  enemyLand,
  equip,
  rate,
  type Dungeon,
  type LootCatalog,
  type LootItem,
  type RatedDrop,
} from './dungeon-loot';
import type { Playstyle } from './playstyles';
import type { Character } from './types';

export interface NextUpgrade {
  piece: LootItem;
  dungeon: Dungeon;
  level: number;
  immediate: boolean;
}

function wearing(drop: RatedDrop, character: Character): Character {
  const outfit = equip(character, drop);
  const pair = /^(FINGER|TRINKET)_/.exec(drop.slot)?.[1];
  const worn = outfit.equipment.find(({ slot }) => slot === drop.slot);
  if (!pair || !worn) return outfit;
  return {
    ...outfit,
    equipment: [
      ...outfit.equipment.filter(({ slot }) => !slot.startsWith(pair)),
      { ...worn, slot: `${pair}_1` },
      { ...worn, slot: `${pair}_2` },
    ],
  };
}

export function nextUpgrade(
  drop: RatedDrop,
  { dungeons, items }: LootCatalog,
  character: Character,
  style: Playstyle,
): NextUpgrade | null {
  const usableFrom = drop.fromLevel ?? character.level;
  const outfit = wearing(drop, character);
  const [best] = dungeons
    .filter((dungeon) => enemyLand(dungeon, character) !== 'city')
    .flatMap((dungeon) =>
      dungeon.drops.flatMap((entry) => {
        const piece = items[entry.item];
        if (!piece || entry.item === drop.item || !competesFor(piece, drop.slot)) return [];
        const reachable = Math.max(usableFrom, piece.requiredLevel, dungeon.levels[0]);
        const level = [reachable, Math.max(reachable, HEAVIER_ARMOR_LEVEL)].find((from) =>
          canUse(piece, { class: character.class, level: from }),
        );
        if (level === undefined) return [];
        const { verdict, replaces, gain } = rate(entry, piece, outfit, style);
        return verdict === 'better' && replaces.some(({ id }) => id === drop.item)
          ? [{ piece, dungeon, level, gain }]
          : [];
      }),
    )
    .sort(
      (a, b) =>
        a.level - b.level ||
        Number(a.dungeon.raid ?? false) - Number(b.dungeon.raid ?? false) ||
        b.gain - a.gain ||
        a.dungeon.levels[0] - b.dungeon.levels[0],
    );
  return best
    ? {
        piece: best.piece,
        dungeon: best.dungeon,
        level: best.level,
        immediate: best.level === usableFrom,
      }
    : null;
}
