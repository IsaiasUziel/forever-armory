// Classic talent-tab ids, which name the in-game tree backgrounds. Keyed by
// the English class and tree names that Blizzard returns.
const TREE_ART: Record<string, Record<string, number>> = {
  Druid: { Balance: 283, 'Feral Combat': 281, Restoration: 282 },
  Hunter: { 'Beast Mastery': 361, Marksmanship: 363, Survival: 362 },
  Mage: { Arcane: 81, Fire: 41, Frost: 61 },
  Paladin: { Holy: 382, Protection: 383, Retribution: 381 },
  Priest: { Discipline: 201, Holy: 202, 'Shadow Magic': 203, Shadow: 203 },
  Rogue: { Assassination: 182, Combat: 181, Subtlety: 183 },
  Shaman: { 'Elemental Combat': 261, Elemental: 261, Enhancement: 263, Restoration: 262 },
  Warlock: { Affliction: 302, Demonology: 303, Destruction: 301 },
  Warrior: { Arms: 161, Fury: 164, Protection: 163 },
};

export const TREE_ART_IDS = new Set(
  Object.values(TREE_ART).flatMap((trees) => Object.values(trees)),
);

/** Same-origin URL of a tree's background, or undefined for unknown trees. */
export function treeArt(className: string, treeName: string): string | undefined {
  const id = TREE_ART[className]?.[treeName];
  return id ? `/api/game-art/talents/${id}.jpg` : undefined;
}

// Equipment slots map to the game's empty-slot icons. The back slot reuses
// the chest icon, as the game does.
const SLOT_ART: Record<string, string> = {
  HEAD: 'head',
  NECK: 'neck',
  SHOULDER: 'shoulder',
  BACK: 'chest',
  CHEST: 'chest',
  SHIRT: 'shirt',
  TABARD: 'tabard',
  WRIST: 'wrists',
  HANDS: 'hands',
  WAIST: 'waist',
  LEGS: 'legs',
  FEET: 'feet',
  FINGER_1: 'finger',
  FINGER_2: 'finger',
  TRINKET_1: 'trinket',
  TRINKET_2: 'trinket',
  MAIN_HAND: 'mainhand',
  OFF_HAND: 'offhand',
  RANGED: 'ranged',
};

export const SLOT_ART_NAMES = new Set([...Object.values(SLOT_ART), 'relic']);

export function emptySlotArt(slot: string): string | undefined {
  const name = SLOT_ART[slot];
  return name ? `/api/game-art/slots/${name}.jpg` : undefined;
}
