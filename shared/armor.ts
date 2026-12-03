type Armor = 'cloth' | 'leather' | 'mail' | 'plate';

/** Classic proficiencies: [heaviest from level 1, heaviest from level 40]. */
const PROFICIENCY: Record<string, [Armor, Armor]> = {
  Warrior: ['mail', 'plate'],
  Paladin: ['mail', 'plate'],
  Hunter: ['leather', 'mail'],
  Shaman: ['leather', 'mail'],
  Rogue: ['leather', 'leather'],
  Druid: ['leather', 'leather'],
  Priest: ['cloth', 'cloth'],
  Mage: ['cloth', 'cloth'],
  Warlock: ['cloth', 'cloth'],
};

/** Null for classes without a Classic reference. */
export function heaviestArmor(
  characterClass: string,
  level: number,
): Armor | null {
  const entry = PROFICIENCY[characterClass];
  return entry ? entry[level >= 40 ? 1 : 0] : null;
}
