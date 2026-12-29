import { armorWeight, heaviestArmor } from './armor';
import { reviewGear } from './endgame';
import catalog from './gear-catalog.json';
import type { Character } from './types';

export interface ArmorRecipe {
  name: string;
  slot: string;
  type: string;
  itemLevel: number;
  requiredLevel: number;
  classes?: string[];
}

export interface RatedPiece {
  slot: string;
  name: string;
  itemLevel: number;
}

export interface LevelingGearReview {
  emptySlots: string[];
  outdated: RatedPiece[];
  craftable: RatedPiece[];
  nothingToCraft: boolean;
}

const itemLevels: Record<string, number> = catalog.itemLevels;
const armorRecipes: Record<string, ArmorRecipe> = catalog.armorRecipes;

const OUTDATED_BY_LEVELS = 10;
const ITEM_LEVEL_ABOVE_REQUIREMENT = 5;
const CLEAR_UPGRADE = 5;
const SLOT_COMMON_FROM: Record<string, number> = {
  SHOULDER: 25, HEAD: 30, NECK: 35, FINGER_1: 25, FINGER_2: 25, OFF_HAND: 20,
  TRINKET_1: Infinity, TRINKET_2: Infinity,
};

const lowestFirst = (a: RatedPiece, b: RatedPiece) =>
  a.itemLevel - b.itemLevel || a.name.localeCompare(b.name);
const highestFirst = (a: RatedPiece, b: RatedPiece) =>
  b.itemLevel - a.itemLevel || a.name.localeCompare(b.name);

export function reviewLevelingGear(
  character: Pick<Character, 'class' | 'level' | 'equipment' | 'professions'>,
): LevelingGearReview {
  const { equipment, level } = character;
  const worn = new Map(equipment.map((item) => [item.slot, item]));
  const heaviest = armorWeight(heaviestArmor(character.class, level) ?? undefined);
  const recipes = character.professions
    .flatMap(({ tiers }) => tiers.flatMap((tier) => tier.recipes))
    .flatMap(({ id }) => armorRecipes[id ?? ''] ?? [])
    .filter(({ classes }) => !classes || classes.includes(character.class));

  const usable = recipes.filter(
    ({ requiredLevel, type }) => requiredLevel <= level && armorWeight(type) <= heaviest,
  );
  const noBetter = ({ slot, itemLevel }: ArmorRecipe) => {
    const current = worn.get(slot);
    return current !== undefined && itemLevel < itemLevels[current.id] + CLEAR_UPGRADE;
  };
  const improves = (recipe: ArmorRecipe) => {
    const current = worn.get(recipe.slot);
    return (
      !current ||
      (recipe.itemLevel >= itemLevels[current.id] + CLEAR_UPGRADE &&
        armorWeight(recipe.type) >= armorWeight(current.details?.subclass))
    );
  };

  const best = new Map<string, RatedPiece>();
  for (const { slot, name, itemLevel } of usable.filter(improves).sort(highestFirst))
    if (!best.has(slot)) best.set(slot, { slot, name, itemLevel });

  return {
    emptySlots: reviewGear(equipment).emptySlots.filter(
      (slot) => best.has(slot) || level >= (SLOT_COMMON_FROM[slot] ?? 0),
    ),
    outdated: equipment
      .flatMap(({ id, slot, name }) => {
        const itemLevel = itemLevels[id];
        return itemLevel !== undefined &&
          itemLevel - ITEM_LEVEL_ABOVE_REQUIREMENT + OUTDATED_BY_LEVELS <= level
          ? [{ slot, name, itemLevel }]
          : [];
      })
      .sort(lowestFirst),
    craftable: [...best.values()].sort(highestFirst),
    nothingToCraft: recipes.length > 0 && usable.every(noBetter),
  };
}

const MOST_WEAK_SLOTS = 3;

export function weakSlots(
  character: Pick<Character, 'class' | 'level' | 'equipment' | 'professions'>,
): string[] {
  if (!character.equipment.length) return [];
  const { emptySlots, outdated } = reviewLevelingGear(character);
  return [...emptySlots, ...outdated.map(({ slot }) => slot)].slice(0, MOST_WEAK_SLOTS);
}
