const ARMOR_WEIGHT = ['cloth', 'leather', 'mail', 'plate'] as const;
type Armor = (typeof ARMOR_WEIGHT)[number];

const CLASSIC_PROFICIENCY: Record<string, { fromLevel1: Armor; fromLevel40: Armor }> = {
  Warrior: { fromLevel1: 'mail', fromLevel40: 'plate' },
  Paladin: { fromLevel1: 'mail', fromLevel40: 'plate' },
  Hunter: { fromLevel1: 'leather', fromLevel40: 'mail' },
  Shaman: { fromLevel1: 'leather', fromLevel40: 'mail' },
  Rogue: { fromLevel1: 'leather', fromLevel40: 'leather' },
  Druid: { fromLevel1: 'leather', fromLevel40: 'leather' },
  Priest: { fromLevel1: 'cloth', fromLevel40: 'cloth' },
  Mage: { fromLevel1: 'cloth', fromLevel40: 'cloth' },
  Warlock: { fromLevel1: 'cloth', fromLevel40: 'cloth' },
};

export const HEAVIER_ARMOR_LEVEL = 40;

export function heaviestArmor(characterClass: string, level: number): Armor | null {
  const entry = CLASSIC_PROFICIENCY[characterClass];
  return entry ? (level >= HEAVIER_ARMOR_LEVEL ? entry.fromLevel40 : entry.fromLevel1) : null;
}

export const armorWeight = (type: string | undefined): number =>
  ARMOR_WEIGHT.indexOf(type?.toLowerCase() as Armor);
