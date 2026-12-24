import type { EquipmentItem } from './types';

export const SCHOOLS = ['arcane', 'fire', 'frost', 'holy', 'nature', 'shadow'] as const;

export const STAT_KEYS = [
  'strength', 'agility', 'stamina', 'intellect', 'spirit',
  'spellDamage', 'healing',
  'arcaneDamage', 'fireDamage', 'frostDamage', 'holyDamage', 'natureDamage', 'shadowDamage',
  'attackPower', 'rangedAttackPower', 'hit', 'rangedHit', 'crit', 'spellCrit', 'spellPiercing',
  'mana5', 'health5', 'defense', 'dodge', 'parry', 'block', 'blockValue',
  'armor', 'dps',
  'arcaneResistance', 'fireResistance', 'frostResistance', 'holyResistance',
  'natureResistance', 'shadowResistance',
] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type ItemStats = Partial<Record<StatKey, number>>;

export const RATING_PER_PERCENT = {
  hit: 10, rangedHit: 10, crit: 14, spellCrit: 14, dodge: 12, parry: 15, block: 5,
} as const satisfies Partial<Record<StatKey, number>>;

const GAME_LABELS: Record<string, StatKey[]> = {
  strength: ['strength'], agility: ['agility'], stamina: ['stamina'],
  intellect: ['intellect'], spirit: ['spirit'],
  'spell power': ['spellDamage', 'healing'], 'spell damage': ['spellDamage'],
  'spell healing': ['healing'],
  'attack power': ['attackPower'], 'ranged attack power': ['rangedAttackPower'],
  hit: ['hit'], 'critical strike': ['crit'], 'spell piercing': ['spellPiercing'],
  'mana regeneration per 5 sec': ['mana5'], 'health regeneration per 5 sec': ['health5'],
  defense: ['defense'], dodge: ['dodge'], parry: ['parry'], block: ['block'],
  'bonus armor': ['armor'],
  ...Object.fromEntries(
    SCHOOLS.flatMap((school) => [
      [`${school} damage`, [`${school}Damage`]],
      [`${school} resistance`, [`${school}Resistance`]],
    ]),
  ),
};

const amount = (text: string | undefined) =>
  Number(/\d+(?:\.\d+)?/.exec(text?.replace(/,/g, '') ?? '')?.[0] ?? 0);

export function addStat(stats: ItemStats, key: StatKey, value: number) {
  if (value) stats[key] = Math.round(((stats[key] ?? 0) + value) * 10) / 10;
}

export function wornStats({ details, stats: listed }: EquipmentItem): ItemStats {
  const stats: ItemStats = {};
  const lines = details ? details.lines.map(({ text }) => text) : listed;
  for (const line of lines) {
    const [, value, label] = /^\+([\d.,]+) (.+)$/.exec(line.trim()) ?? [];
    for (const key of GAME_LABELS[label?.toLowerCase() ?? ''] ?? []) addStat(stats, key, amount(value));
  }
  addStat(stats, 'armor', amount(details?.armor));
  addStat(stats, 'dps', amount(details?.dps));
  return stats;
}
