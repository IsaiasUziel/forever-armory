import type { ItemStats, StatKey } from './item-stats';
import type { Character, Goal, Language } from './types';

export interface Playstyle {
  id: string;
  name: Record<Language, string>;
  branches: string[];
  value: Partial<Record<StatKey, number>>;
  weaponSlot: 'MAIN_HAND' | 'RANGED';
  usesShield?: boolean;
}

type Values = Playstyle['value'];

const SURVIVAL: Values = { stamina: 0.3, armor: 0.02 };
const CASTER: Values = {
  ...SURVIVAL, spellDamage: 1, intellect: 0.5, spirit: 0.25, mana5: 0.8,
  crit: 0.7, spellCrit: 0.7, hit: 0.9, spellPiercing: 0.3,
};
const HEALER: Values = {
  stamina: 0.15, armor: 0.01, healing: 1, intellect: 0.3, spirit: 0.2, mana5: 0.45,
  crit: 0.4, spellCrit: 0.4,
};
const MELEE: Values = {
  ...SURVIVAL, attackPower: 0.5, hit: 0.9, crit: 0.9, dps: 5,
};
const STRENGTH: Values = { ...MELEE, strength: 1, agility: 0.6 };
const AGILITY: Values = { ...MELEE, agility: 1, strength: 0.5 };
const TANK: Values = {
  stamina: 1, armor: 0.07, defense: 0.5, dodge: 0.15, parry: 0.15, blockValue: 0.7,
  strength: 0.55, agility: 0.5, hit: 0.4, crit: 0.4, attackPower: 0.25, health5: 0.1, dps: 1.2,
};

const style = (
  id: string, en: string, es: string, branches: string[], value: Values,
  weaponSlot: Playstyle['weaponSlot'] = 'MAIN_HAND',
): Playstyle => ({ id, name: { en, es }, branches, value, weaponSlot });

const shieldTank = (value: Values): Playstyle => ({
  ...style('tank', 'Tank', 'Tanque', ['Protection'], value),
  usesShield: true,
});

const PLAYSTYLES: Record<string, Playstyle[]> = {
  Warrior: [
    style('damage', 'Damage', 'Daño', ['Arms', 'Fury'], STRENGTH),
    shieldTank(TANK),
  ],
  Paladin: [
    style('holy', 'Holy healer', 'Sanador Holy', ['Holy'], {
      ...HEALER, intellect: 0.45, spirit: 0.1,
    }),
    style('shockadin', 'Shockadin (Holy damage)', 'Shockadin (daño Holy)', [], {
      ...CASTER, holyDamage: 1, spirit: 0.1, stamina: 0.5,
    }),
    style('retribution', 'Retribution', 'Retribution', ['Retribution'], {
      ...STRENGTH, spellDamage: 0.75, holyDamage: 0.75, intellect: 0.55, crit: 1.2, dps: 7,
    }),
    shieldTank({
      ...TANK, spellDamage: 0.4, holyDamage: 0.4, intellect: 0.3, block: 0.35, crit: 0.3,
      blockValue: 0.25,
    }),
  ],
  Hunter: [
    style('ranged', 'Ranged damage', 'Daño a distancia',
      ['Beast Mastery', 'Marksmanship', 'Survival'], {
        ...SURVIVAL, agility: 1, attackPower: 0.4, rangedAttackPower: 0.4, hit: 0.9,
        rangedHit: 0.9, crit: 0.8, intellect: 0.4, spirit: 0.15, mana5: 0.6, dps: 5,
      }, 'RANGED'),
  ],
  Rogue: [
    style('damage', 'Damage', 'Daño', ['Assassination', 'Combat', 'Subtlety'], AGILITY),
  ],
  Priest: [
    style('healer', 'Healer', 'Sanador', ['Discipline', 'Holy'], HEALER),
    style('shadow', 'Shadow', 'Shadow', ['Shadow', 'Shadow Magic'], {
      ...CASTER, shadowDamage: 1, spirit: 0.4,
    }),
  ],
  Shaman: [
    style('elemental', 'Elemental', 'Elemental', ['Elemental', 'Elemental Combat'], {
      ...CASTER, natureDamage: 0.8, fireDamage: 0.3,
    }),
    style('enhancement', 'Enhancement', 'Enhancement', ['Enhancement'], {
      ...STRENGTH, agility: 0.75, intellect: 1.1, spellDamage: 0.7, natureDamage: 0.35,
      fireDamage: 0.35, hit: 1.1, crit: 1.45, dps: 7,
    }),
    style('restoration', 'Restoration', 'Restoration', ['Restoration'], {
      ...HEALER, crit: 0.5, spellCrit: 0.5, intellect: 0.4, spirit: 0.1,
    }),
  ],
  Mage: [
    style('arcane', 'Arcane', 'Arcane', ['Arcane'], { ...CASTER, arcaneDamage: 1 }),
    style('fire', 'Fire', 'Fire', ['Fire'], { ...CASTER, fireDamage: 1 }),
    style('frost', 'Frost', 'Frost', ['Frost'], { ...CASTER, frostDamage: 1 }),
  ],
  Warlock: [
    style('shadow', 'Shadow damage', 'Daño Shadow', ['Affliction', 'Demonology'], {
      ...CASTER, shadowDamage: 1, stamina: 0.5, spirit: 0.15,
    }),
    style('destruction', 'Destruction', 'Destruction', ['Destruction'], {
      ...CASTER, shadowDamage: 0.8, fireDamage: 0.5, stamina: 0.4, spirit: 0.15,
    }),
  ],
  Druid: [
    style('balance', 'Balance', 'Balance', ['Balance'], {
      ...CASTER, natureDamage: 0.5, arcaneDamage: 0.5,
    }),
    style('cat', 'Feral (cat)', 'Feral (gato)', ['Feral Combat'], {
      ...AGILITY, strength: 1, dps: 4.5,
    }),
    style('bear', 'Feral (bear)', 'Feral (oso)', ['Feral Combat'], {
      ...TANK, armor: 0.15, defense: 0.8, dodge: 0.1, parry: 0, blockValue: 0, strength: 0.4,
      agility: 0.4, hit: 0.6, crit: 0.3, attackPower: 0.2, health5: 0.05, dps: 2.6,
    }),
    style('restoration', 'Restoration', 'Restoration', ['Restoration'], {
      ...HEALER, intellect: 0.45, spirit: 0.35, crit: 0.25, spellCrit: 0.25,
    }),
  ],
};

export const playstylesFor = (characterClass: string): Playstyle[] =>
  PLAYSTYLES[characterClass] ?? [];

export const chosenPlaystyle = (
  character: Pick<Character, 'class'>,
  goal: Goal,
  picked?: string | null,
): Playstyle | undefined =>
  goal === 'pvp' ? undefined : playstylesFor(character.class).find(({ id }) => id === picked);

export function likelyPlaystyle(
  character: Pick<Character, 'class' | 'specialization'>,
): Playstyle | undefined {
  const styles = playstylesFor(character.class);
  const [lead] = [...(character.specialization?.branches ?? [])]
    .filter(({ spentPoints }) => spentPoints > 0)
    .sort((a, b) => b.spentPoints - a.spentPoints);
  return styles.find(({ branches }) => lead && branches.includes(lead.name)) ?? styles[0];
}

export function plannedPlaystyle(
  character: Pick<Character, 'class' | 'specialization'>,
  picked?: string | null,
): Playstyle | undefined {
  const styles = playstylesFor(character.class);
  const chosen = styles.find(({ id }) => id === picked);
  if (chosen || styles.length === 1) return chosen ?? styles[0];
  const [lead = 0, second = 0] = (character.specialization?.branches ?? [])
    .map(({ spentPoints }) => spentPoints)
    .sort((a, b) => b - a);
  return lead > second ? likelyPlaystyle(character) : undefined;
}

export function worth(stats: ItemStats, { value, weaponSlot }: Playstyle, slot: string): number {
  const weaponCounts = (slot === 'RANGED') === (weaponSlot === 'RANGED');
  return Object.entries(stats).reduce(
    (total, [key, points]) =>
      key === 'dps' && !weaponCounts ? total : total + points * (value[key as StatKey] ?? 0),
    0,
  );
}

export function coreWorth(
  { stamina = 0, armor = 0, ...core }: ItemStats,
  style: Playstyle,
  slot: string,
): number {
  const survivalIsCore = style.value.stamina === TANK.stamina;
  return worth(survivalIsCore ? { ...core, stamina, armor } : core, style, slot);
}
