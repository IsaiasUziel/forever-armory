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

export const GAME_NAMES: Record<Exclude<StatKey, 'dps'>, string> = {
  strength: 'Strength', agility: 'Agility', stamina: 'Stamina', intellect: 'Intellect',
  spirit: 'Spirit', spellDamage: 'Spell Damage', healing: 'Spell Healing',
  arcaneDamage: 'Arcane Damage', fireDamage: 'Fire Damage', frostDamage: 'Frost Damage',
  holyDamage: 'Holy Damage', natureDamage: 'Nature Damage', shadowDamage: 'Shadow Damage',
  attackPower: 'Attack Power', rangedAttackPower: 'Ranged Attack Power', hit: 'Hit',
  rangedHit: 'Ranged Hit', crit: 'Critical Strike', spellCrit: 'Spell Critical Strike',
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
  return stats;
}
