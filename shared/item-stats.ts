import type { EquipmentItem } from './types';

export const SCHOOLS = ['arcane', 'fire', 'frost', 'holy', 'nature', 'shadow'] as const;

export const STAT_KEYS = [
  'strength', 'agility', 'stamina', 'intellect', 'spirit',
  'spellDamage', 'healing',
  'arcaneDamage', 'fireDamage', 'frostDamage', 'holyDamage', 'natureDamage', 'shadowDamage',
  'attackPower', 'rangedAttackPower', 'hit', 'rangedHit', 'crit', 'attackCrit', 'spellCrit',
  'haste', 'expertise', 'spellPiercing',
  'mana5', 'health5', 'defense', 'dodge', 'parry', 'block', 'blockValue',
  'armor', 'dps',
  'arcaneResistance', 'fireResistance', 'frostResistance', 'holyResistance',
  'natureResistance', 'shadowResistance',
] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type ItemStats = Partial<Record<StatKey, number>>;

export const RATING_PER_PERCENT = {
  hit: 10, rangedHit: 10, crit: 14, attackCrit: 14, spellCrit: 14, haste: 10, expertise: 10,
  dodge: 12, parry: 15, block: 5,
} as const satisfies Partial<Record<StatKey, number>>;

export const GAME_NAMES: Record<Exclude<StatKey, 'dps'>, string> = {
  strength: 'Strength', agility: 'Agility', stamina: 'Stamina', intellect: 'Intellect',
  spirit: 'Spirit', spellDamage: 'Spell Damage', healing: 'Spell Healing',
  arcaneDamage: 'Arcane Damage', fireDamage: 'Fire Damage', frostDamage: 'Frost Damage',
  holyDamage: 'Holy Damage', natureDamage: 'Nature Damage', shadowDamage: 'Shadow Damage',
  attackPower: 'Attack Power', rangedAttackPower: 'Ranged Attack Power', hit: 'Hit',
  rangedHit: 'Ranged Hit', crit: 'Critical Strike', attackCrit: 'Physical Critical Strike',
  spellCrit: 'Spell Critical Strike', haste: 'Haste', expertise: 'Expertise',
  spellPiercing: 'Spell Piercing', mana5: 'Mana Regeneration per 5 sec',
  health5: 'Health Regeneration per 5 sec', defense: 'Defense', dodge: 'Dodge', parry: 'Parry',
  block: 'Block', blockValue: 'Block Value', armor: 'Bonus Armor',
  arcaneResistance: 'Arcane Resistance', fireResistance: 'Fire Resistance',
  frostResistance: 'Frost Resistance', holyResistance: 'Holy Resistance',
  natureResistance: 'Nature Resistance', shadowResistance: 'Shadow Resistance',
};
const STATS_BY_LABEL = new Map<string, StatKey[]>([
  ...Object.entries(GAME_NAMES).map(
    ([key, name]): [string, StatKey[]] => [name.toLowerCase(), [key as StatKey]],
  ),
  ['spell power', ['spellDamage', 'healing']],
]);

const amount = (text: string | undefined) =>
  Number(/\d+(?:\.\d+)?/.exec(text?.replace(/,/g, '') ?? '')?.[0] ?? 0);

export function addStat(stats: ItemStats, key: StatKey, value: number) {
  if (value) stats[key] = Math.round(((stats[key] ?? 0) + value) * 10) / 10;
}

export function total(pieces: ItemStats[]): ItemStats {
  const sum: ItemStats = {};
  for (const stats of pieces)
    for (const [key, value] of Object.entries(stats)) addStat(sum, key as StatKey, value);
  return sum;
}

export interface EffectStats {
  steady: ItemStats;
  extra: ItemStats | null;
}

type Wording = [RegExp, ...StatKey[]];
const N = String.raw`(\d+(?:\.\d+)?)`;
const UP_TO = `by up to ${N}`;
const SPELLS = '(?:magical |magic |all |spell |spells |and )*(?:spells|effects)(?: and effects)?';
const wording = (text: string, ...keys: StatKey[]): Wording => [new RegExp(`^${text}`, 'i'), ...keys];

const WORDINGS: Wording[] = [
  wording(`\\+${N} Attack Power`, 'attackPower'),
  wording(`\\+${N} ranged attack (?:power|strength)`, 'rangedAttackPower'),
  wording(`Attack power increased by ${N}`, 'attackPower'),
  wording(`Improves your chance to get a Critical Strike with Melee and Ranged attacks by ${N}%`, 'attackCrit'),
  wording(`Increases the critical strike chance of your melee and ranged attacks by ${N}%`, 'attackCrit'),
  wording(`Improves your chance to get a Critical Strike with Spells by ${N}%`, 'spellCrit'),
  wording(`(?:Improves your chance to get|Increases your chance to deal) a critical strike by ${N}%`, 'crit'),
  wording(`Increases your chance of hitting a target by ${N}%`, 'hit'),
  wording(`Improves your chance to hit with ranged weapons by ${N}%`, 'rangedHit'),
  wording(`Increases your haste by ${N}%`, 'haste'),
  wording(`Reduces the chance (?:of|for) your attacks (?:being|to be) dodged or parried by ${N}%`, 'expertise'),
  wording(`Increases damage and healing (?:done by|from) ${SPELLS} ${UP_TO}`, 'spellDamage', 'healing'),
  wording(`Increases damage and healing done ${UP_TO} for ${SPELLS}`, 'spellDamage', 'healing'),
  wording(`Increases spell damage and healing ${UP_TO}`, 'spellDamage', 'healing'),
  wording(`Increases healing (?:done )?${UP_TO} and damage (?:done )?${UP_TO} for ${SPELLS}`, 'healing', 'spellDamage'),
  wording(`Increases healing done by ${SPELLS} ${UP_TO} and damage ${UP_TO}`, 'healing', 'spellDamage'),
  ...SCHOOLS.map((school) =>
    wording(
      `Increases the damage done by ${school} spells and effects (?:by up to|to a maximum of) ${N}`,
      `${school}Damage`,
    ),
  ),
  wording(`Your spells pierce ${N} Magical Resistances`, 'spellPiercing'),
  wording(`Restores ${N} mana (?:per 5 sec|every 5 seconds)`, 'mana5'),
  wording(`Restores ${N} health (?:per 5 sec(?:onds)?|every 5 seconds)`, 'health5'),
  wording(`Increases your chance to block attacks with a shield by ${N}%`, 'block'),
  wording(`Increases the chance of you blocking attacks with your shield by ${N}%`, 'block'),
  wording(`Increases the block value of your shield by ${N}`, 'blockValue'),
  ...(['strength', 'agility', 'stamina', 'intellect', 'spirit'] as const).flatMap((stat) => [
    wording(`Increases ${stat} by ${N}`, stat),
    wording(`${stat} increase[sd] by ${N}`, stat),
  ]),
];
const AGAINST_SOME: Wording[] = [
  wording(`Attack power against [^.]+ increased by ${N}`, 'attackPower'),
  wording(`Increases attack power against [^.]+ by ${N}`, 'attackPower'),
  wording(`Increases (?:the )?damage (?:done|dealt) to [^.]+ by ${SPELLS} ${UP_TO}`, 'spellDamage'),
  wording(`Increases damage dealt by ${SPELLS} to [^.]+ ${UP_TO}`, 'spellDamage'),
];
const UNREAD: EffectStats = { steady: {}, extra: null };
const ENDS = /^(?: points)?(?:[.,]|$)\s*/;
const SOMETIMES = /^ (?:against|in|when|while) [^.]+(?:\.|$)\s*/i;
const CHANGES_NO_FIGHT = /^(?:allows (?:the acquisition|collection) of [^.]+\.?)?$/i;

const times = (stats: ItemStats, factor: number): ItemStats =>
  Object.fromEntries(Object.entries(stats).map(([key, value]) => [key, value * factor]));

function bonus(text: string, stats: ItemStats): ItemStats | null {
  if (CHANGES_NO_FIGHT.test(text)) return {};
  if (/\btripled\b/i.test(text)) return times(stats, 2);
  if (/\bdouble[sd]\b/i.test(text)) return stats;
  const [, more] = /\badditional (\d+(?:\.\d+)?)/i.exec(text) ?? [];
  const [key] = Object.keys(stats);
  return more ? { [key]: Number(more) } : null;
}

function found(wordings: Wording[], text: string) {
  for (const [pattern, ...keys] of wordings) {
    const match = pattern.exec(text);
    if (!match) continue;
    const stats: ItemStats = {};
    keys.forEach((key, index) => {
      const percent = match[0].endsWith('%');
      const rating = percent ? RATING_PER_PERCENT[key as keyof typeof RATING_PER_PERCENT] : 1;
      addStat(stats, key, Number(match[index + 1] ?? match[1]) * rating);
    });
    return { stats, rest: text.slice(match[0].length) };
  }
  return null;
}

export function effectStats(effect: string): EffectStats {
  const [, text] = /^Equip: (.+)$/is.exec(effect) ?? [];
  if (!text) return UNREAD;
  const always = found(WORDINGS, text);
  if (always && ENDS.test(always.rest))
    return { steady: always.stats, extra: bonus(always.rest.replace(ENDS, ''), always.stats) };
  const sometimes = always ?? found(AGAINST_SOME, text);
  const end = always ? SOMETIMES : ENDS;
  return sometimes && end.test(sometimes.rest) &&
    CHANGES_NO_FIGHT.test(sometimes.rest.replace(end, ''))
    ? { steady: {}, extra: sometimes.stats }
    : UNREAD;
}

export const isOnlyStats = (effect: string): boolean => {
  const { extra } = effectStats(effect);
  return extra !== null && !Object.keys(extra).length;
};

export const withEffects = (stats: ItemStats, effects: string[] = []): ItemStats =>
  total([stats, ...effects.map((effect) => effectStats(effect).steady)]);

export const weaponSpeed = (details: { speed?: string } | undefined) =>
  amount(details?.speed) || undefined;

export function wornStats({ details, stats: listed }: EquipmentItem): ItemStats {
  const stats: ItemStats = {};
  const lines = details ? details.lines.map(({ text }) => text) : listed;
  for (const line of lines) {
    const [, sign, value, label = ''] = /^([+-])([\d.,]+) (.+)$/.exec(line.trim()) ?? [];
    for (const key of STATS_BY_LABEL.get(label.toLowerCase()) ?? [])
      addStat(stats, key, sign === '-' ? -amount(value) : amount(value));
  }
  addStat(stats, 'armor', amount(details?.armor));
  addStat(stats, 'dps', amount(details?.dps));
  return withEffects(stats, details?.spells);
}
