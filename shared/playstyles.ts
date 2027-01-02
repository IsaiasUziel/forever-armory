import { MAX_LEVEL } from './endgame';
import type { ItemStats, StatKey } from './item-stats';
import type { Character, Goal, Language } from './types';

type TalentPoints = (...talents: string[]) => number;

export interface Playstyle {
  id: string;
  name: Record<Language, string>;
  branches: string[];
  value: Partial<Record<StatKey, number>>;
  hitAtMaxLevel?: number;
  usesShield?: boolean;
  rangedDps?: number;
  strikes?: number;
  rangedStrikes?: number;
  fits?: (points: TalentPoints, branch: string) => boolean;
  trainsAs?: string[];
}

type Values = Playstyle['value'];

const SURVIVAL: Values = { stamina: 0.3, armor: 0.02 };
const CASTER: Values = {
  ...SURVIVAL, spellDamage: 1, intellect: 0.5, spirit: 0.25, mana5: 0.8,
  crit: 0.7, spellCrit: 0.7, hit: 0.9, haste: 0.75, spellPiercing: 0.3,
};
const HEALER: Values = {
  stamina: 0.15, armor: 0.01, healing: 1, intellect: 0.3, spirit: 0.2, mana5: 0.45,
  crit: 0.4, spellCrit: 0.4, haste: 0.3,
};
const MELEE: Values = {
  ...SURVIVAL, attackPower: 0.5, hit: 0.9, crit: 0.9, expertise: 0.4, haste: 0.3, dps: 5,
};
const STRENGTH: Values = { ...MELEE, strength: 1, agility: 0.6 };
const AGILITY: Values = { ...MELEE, agility: 1, strength: 0.5 };
const TANK: Values = {
  stamina: 1, armor: 0.07, defense: 0.5, dodge: 0.15, parry: 0.15, blockValue: 0.7,
  strength: 0.55, agility: 0.5, hit: 0.4, crit: 0.4, attackPower: 0.25, health5: 0.1, dps: 1.2,
  expertise: 0.9, haste: 0.15,
};

const PALADIN_HEALER: Values = { ...HEALER, intellect: 0.45, spirit: 0.1 };
const SHOCKADIN: Values = {
  ...SURVIVAL, spellDamage: 1, holyDamage: 1, strength: 1, agility: 0.6, intellect: 0.6,
  attackPower: 0.45, hit: 1.1, crit: 1.2, spellCrit: 0.5, mana5: 0.3, dps: 6,
  expertise: 0.85, haste: 0.3,
};

const CASTER_HIT_AT_MAX_LEVEL = 1.2;

const halfOfEach = (one: Values, other: Values): Values =>
  Object.fromEntries(
    (Object.keys({ ...one, ...other }) as StatKey[])
      .map((stat) => [stat, ((one[stat] ?? 0) + (other[stat] ?? 0)) / 2]),
  );

const style = (
  id: string, en: string, es: string, branches: string[], value: Values,
): Playstyle => ({ id, name: { en, es }, branches, value });

const caster = (...args: Parameters<typeof style>): Playstyle => ({
  ...style(...args),
  hitAtMaxLevel: CASTER_HIT_AT_MAX_LEVEL,
});

const shieldTank = (value: Values): Playstyle => ({
  ...style('tank', 'Tank', 'Tanque', ['Protection'], value),
  usesShield: true,
  strikes: 0.2,
});

const swingsWeapons = (points: TalentPoints) => points("Predator's Edge") > 0;
const staysInMelee = (points: TalentPoints) =>
  swingsWeapons(points) && points('Summon Hawk', 'Counterattack') > 0;
const fightsAsBear = (points: TalentPoints) =>
  points('Lacerate', 'Natural Reaction', 'Primal Bite') > 0;
const holyDamagePoints = (points: TalentPoints) =>
  points(
    'Improved Seals', 'Holy Conduit', 'Consecrated Ground', 'Improved Judgement',
    'Sanctified Judgement', 'Seal of Command', 'Sacred Arbiter', 'Vengeance',
    'Champion of the Light',
  );
const healsAllies = (points: TalentPoints) =>
  points('Healing Light', 'Oath of Light', 'Boundless Light', 'Holy Power', "Light's Vigil");
const holyHealingPoints = (points: TalentPoints) =>
  healsAllies(points) + points('Spiritual Focus', 'Illumination', 'Infusion of Light');
const dealsHolyDamage = (points: TalentPoints, branch: string) =>
  branch === 'Holy'
    ? holyDamagePoints(points) > holyHealingPoints(points)
    : points('Holy Shock') > 0;
const healsAndDealsHolyDamage = (points: TalentPoints, branch: string) => {
  const damage = holyDamagePoints(points);
  const healing = holyHealingPoints(points);
  return (
    healsAllies(points) > 0 &&
    Math.min(damage, healing) * 2 > Math.max(damage, healing) &&
    (branch === 'Holy' || points('Holy Shock') > 0)
  );
};

const smitesEnemies = (points: TalentPoints) =>
  points('Power in Light', 'Holy Precision', 'Searing Light') >
  points(
    'Improved Renew', 'Inspiration', 'Improved Healing', 'Holy Binding', 'Litany of Light',
    'Spiritual Healing', 'Prayer of Mending', 'Renewed Hope', 'Divine Aegis',
  );
const castsFire = (points: TalentPoints, branch: string) =>
  branch === 'Demonology'
    ? points('Demonic Brand') > 0 &&
      points('Improved Imp', 'Aftermath') > points('Improved Sayaad', 'Improved Shadow Bolt')
    : points('Incinerate') > 0;

const PLAYSTYLES: Record<string, Playstyle[]> = {
  Warrior: [
    { ...style('damage', 'Damage', 'Daño', ['Arms', 'Fury'], STRENGTH), hitAtMaxLevel: 2.3, strikes: 0.6 },
    { ...shieldTank(TANK), hitAtMaxLevel: 0.6 },
  ],
  Paladin: [
    style('holy', 'Holy healer', 'Sanador Holy', ['Holy'], PALADIN_HEALER),
    {
      ...style('hybrid', 'Hybrid (healing and damage)', 'Híbrido (curación y daño)',
        ['Holy', 'Retribution'], halfOfEach(PALADIN_HEALER, SHOCKADIN)),
      hitAtMaxLevel: 1.25,
      strikes: 0.7,
      fits: healsAndDealsHolyDamage,
      trainsAs: ['Hybrid'],
    },
    {
      ...style('shockadin', 'Shockadin (Holy damage)', 'Shockadin (daño sagrado)',
        ['Holy', 'Retribution'], SHOCKADIN),
      hitAtMaxLevel: 2.5,
      strikes: 0.7,
      fits: dealsHolyDamage,
      trainsAs: ['Shockadin'],
    },
    {
      ...style('retribution', 'Retribution', 'Retribution', ['Retribution'], {
        ...STRENGTH, spellDamage: 0.75, holyDamage: 0.75, intellect: 0.55, crit: 1.2, dps: 7,
        expertise: 0.75,
      }),
      hitAtMaxLevel: 2.5,
      strikes: 0.7,
    },
    shieldTank({
      ...TANK, spellDamage: 0.4, holyDamage: 0.4, intellect: 0.3, block: 0.35, crit: 0.3,
      blockValue: 0.25, expertise: 1, haste: 0.35,
    }),
  ],
  Hunter: [
    {
      ...style('ranged', 'Ranged damage', 'Daño a distancia',
        ['Beast Mastery', 'Marksmanship', 'Survival'], {
          ...SURVIVAL, agility: 1, attackPower: 0.4, rangedAttackPower: 0.4, hit: 0.9,
          rangedHit: 0.9, crit: 0.8, haste: 0.55, intellect: 0.4, spirit: 0.15, mana5: 0.6,
        }),
      hitAtMaxLevel: 1.3,
      rangedDps: 5,
      rangedStrikes: 0.2,
      trainsAs: ['Marksmanship', 'Beast Mastery'],
    },
    {
      ...style('melee', 'Melee damage', 'Daño cuerpo a cuerpo', ['Survival'], {
        ...SURVIVAL, agility: 1, strength: 0.4, attackPower: 0.35, rangedAttackPower: 0.1,
        hit: 1.5, crit: 1.1, expertise: 1.2, haste: 0.75, intellect: 0.5, mana5: 0.2, dps: 4.2,
      }),
      hitAtMaxLevel: 2.3,
      strikes: 0.5,
      fits: staysInMelee,
    },
    {
      ...style('weaving', 'Ranged and melee', 'Distancia y cuerpo a cuerpo', ['Survival'], {
        ...SURVIVAL, agility: 1, strength: 0.25, attackPower: 0.2, rangedAttackPower: 0.2,
        hit: 1, rangedHit: 0.5, crit: 0.8, expertise: 0.45, haste: 0.35, intellect: 0.4,
        mana5: 0.1, dps: 2.1,
      }),
      hitAtMaxLevel: 1.4,
      rangedDps: 1.7,
      strikes: 1,
      rangedStrikes: 0.8,
      fits: swingsWeapons,
    },
  ],
  Rogue: [
    {
      ...style('damage', 'Damage', 'Daño', ['Assassination', 'Combat', 'Subtlety'], AGILITY),
      hitAtMaxLevel: 2.5,
      strikes: 0.5,
    },
  ],
  Priest: [
    style('healer', 'Healer', 'Sanador', ['Discipline', 'Holy'], HEALER),
    {
      ...style('smite', 'Smite (Holy damage)', 'Smite (daño sagrado)', ['Discipline', 'Holy'], {
        ...SURVIVAL, spellDamage: 1, holyDamage: 0.8, shadowDamage: 0.2, intellect: 0.6,
        spirit: 0.55, mana5: 1.45, hit: 0.4, crit: 0.3, spellCrit: 0.3, haste: 0.45,
      }),
      fits: smitesEnemies,
      trainsAs: ['Smite'],
    },
    caster('shadow', 'Shadow', 'Shadow', ['Shadow', 'Shadow Magic'], {
      ...CASTER, shadowDamage: 1, spirit: 0.4, haste: 0,
    }),
  ],
  Shaman: [
    caster('elemental', 'Elemental', 'Elemental', ['Elemental', 'Elemental Combat'], {
      ...CASTER, natureDamage: 0.8, fireDamage: 0.3, haste: 0.9,
    }),
    {
      ...style('enhancement', 'Enhancement', 'Enhancement', ['Enhancement'], {
        ...STRENGTH, agility: 0.75, intellect: 1.1, spellDamage: 0.7, natureDamage: 0.35,
        fireDamage: 0.35, hit: 1.1, crit: 1.45, expertise: 0.7, haste: 0.35, dps: 7,
      }),
      hitAtMaxLevel: 3.5,
      strikes: 0.7,
    },
    style('restoration', 'Restoration', 'Restoration', ['Restoration'], {
      ...HEALER, crit: 0.5, spellCrit: 0.5, intellect: 0.4, spirit: 0.1,
    }),
  ],
  Mage: [
    caster('arcane', 'Arcane', 'Arcane', ['Arcane'], { ...CASTER, arcaneDamage: 1 }),
    caster('fire', 'Fire', 'Fire', ['Fire'], { ...CASTER, fireDamage: 1 }),
    caster('frost', 'Frost', 'Frost', ['Frost'], { ...CASTER, frostDamage: 1 }),
  ],
  Warlock: [
    caster('shadow', 'Shadow damage', 'Daño Shadow', ['Affliction', 'Demonology'], {
      ...CASTER, shadowDamage: 1, stamina: 0.5, spirit: 0.15, haste: 0.45,
    }),
    caster('destruction', 'Destruction', 'Destruction', ['Destruction'], {
      ...CASTER, shadowDamage: 0.8, fireDamage: 0.5, stamina: 0.4, spirit: 0.15,
    }),
    {
      ...caster('fire', 'Fire damage', 'Daño Fire', ['Demonology', 'Destruction'], {
        ...CASTER, fireDamage: 0.8, shadowDamage: 0.2, stamina: 0.4, spirit: 0.15,
      }),
      fits: castsFire,
      trainsAs: ['Fire'],
    },
  ],
  Druid: [
    caster('balance', 'Balance', 'Balance', ['Balance'], {
      ...CASTER, natureDamage: 0.5, arcaneDamage: 0.5,
    }),
    style('cat', 'Feral (cat)', 'Feral (gato)', ['Feral Combat'], {
      ...AGILITY, strength: 1, dps: 4.5, expertise: 0.9, haste: 0.35,
    }),
    {
      ...style('bear', 'Feral (bear)', 'Feral (oso)', ['Feral Combat'], {
        ...TANK, armor: 0.15, defense: 0.8, dodge: 0.1, parry: 0, blockValue: 0, strength: 0.4,
        agility: 0.4, hit: 0.6, crit: 0.3, attackPower: 0.2, health5: 0.05, dps: 2.6,
        expertise: 1.8,
      }),
      fits: fightsAsBear,
    },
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

type Build = Pick<Character, 'class' | 'specialization'>;

function styleOfBranch({ class: characterClass, specialization }: Build, branch?: string) {
  const styles = playstylesFor(characterClass);
  const suited = styles.filter(({ branches }) => branch && branches.includes(branch));
  const spent = specialization?.branches.flatMap(({ talents }) => talents) ?? [];
  const points: TalentPoints = (...names) =>
    spent.reduce((total, { name, rank }) => (names.includes(name) ? total + rank : total), 0);
  return (
    suited.find(({ fits }) => branch && fits?.(points, branch)) ??
    suited.find(({ fits }) => !fits) ??
    styles[0]
  );
}

function leadingBranches({ class: characterClass, specialization }: Build): string[] {
  const branches = specialization?.branches ?? [];
  const most = Math.max(0, ...branches.map(({ spentPoints }) => spentPoints));
  return most > 0
    ? branches.filter(({ spentPoints }) => spentPoints === most).map(({ name }) => name)
    : playstylesFor(characterClass).flatMap((style) => style.branches);
}

export const likelyPlaystyle = (character: Build): Playstyle | undefined =>
  styleOfBranch(character, leadingBranches(character)[0]);

export const gearPlaystyle = (
  character: Build,
  picked?: string | null,
): Playstyle | undefined =>
  playstylesFor(character.class).find(({ id }) => id === picked) ?? likelyPlaystyle(character);

export function plannedPlaystyle(
  character: Build,
  picked?: string | null,
): Playstyle | undefined {
  const chosen = playstylesFor(character.class).find(({ id }) => id === picked);
  if (chosen) return chosen;
  const [style, ...others] = new Set(
    leadingBranches(character).map((branch) => styleOfBranch(character, branch)),
  );
  return others.length ? undefined : style;
}

export function distinctPlaystyle(
  character: Build,
  picked?: string | null,
): Playstyle | undefined {
  const style = plannedPlaystyle(character, picked);
  return style?.fits && style;
}

const HIT_GROWS_FROM_LEVEL = 40;

export function playstyleAt(style: Playstyle, level: number): Playstyle {
  const { value, hitAtMaxLevel } = style;
  const { hit, rangedHit, expertise, haste } = value;
  if (!hit || !hitAtMaxLevel || level <= HIT_GROWS_FROM_LEVEL) return style;
  const progress = Math.min(
    1, (level - HIT_GROWS_FROM_LEVEL) / (MAX_LEVEL - HIT_GROWS_FROM_LEVEL),
  );
  const growth = 1 + progress * (hitAtMaxLevel / hit - 1);
  return {
    ...style,
    value: {
      ...value,
      hit: hit * growth,
      ...(rangedHit ? { rangedHit: rangedHit * growth } : {}),
      ...(expertise ? { expertise: expertise * growth } : {}),
      ...(haste ? { haste: haste * growth } : {}),
    },
  };
}

const OFF_HAND_DAMAGE = 0.3;
const TYPICAL_SPEED = 3;

export const strikeShare = ({ strikes = 0, rangedStrikes = 0 }: Playstyle, slot: string) =>
  slot === 'MAIN_HAND' ? strikes : slot === 'RANGED' ? rangedStrikes : 0;

export function usefulDps(
  dps: number,
  speed: number | undefined,
  style: Playstyle,
  slot: string,
): number {
  if (slot === 'OFF_HAND') return dps * OFF_HAND_DAMAGE;
  const relativeSpeed = (speed ?? TYPICAL_SPEED) / TYPICAL_SPEED;
  return dps * (1 + strikeShare(style, slot) * (relativeSpeed - 1));
}

export function worth(stats: ItemStats, { value, rangedDps }: Playstyle, slot: string): number {
  const weights: Values = {
    ...value,
    ...(slot === 'RANGED' ? { dps: rangedDps } : {}),
    attackCrit: value.attackPower ? value.crit : 0,
  };
  return Object.entries(stats).reduce(
    (total, [key, points]) => total + points * (weights[key as StatKey] ?? 0),
    0,
  );
}

export const survivalIsCore = ({ value }: Playstyle) => value.stamina === TANK.stamina;

export function coreWorth(
  { stamina = 0, armor = 0, ...core }: ItemStats,
  style: Playstyle,
  slot: string,
): number {
  return worth(survivalIsCore(style) ? { ...core, stamina, armor } : core, style, slot);
}
