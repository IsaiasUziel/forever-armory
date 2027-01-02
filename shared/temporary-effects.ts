import averages from './effect-averages.json';
import { effectStats, total, type ItemStats } from './item-stats';
import { survivalIsCore, worth, type Playstyle } from './playstyles';

export const TRIGGERS = ['use', 'weapon', 'attack', 'spell', 'hit', 'struck'] as const;
export type Trigger = (typeof TRIGGERS)[number];

export interface EffectAverage {
  when: Trigger;
  stats?: ItemStats;
  damage?: number;
}

export interface EffectGain {
  stats: ItemStats;
  damage: number;
}

const items = averages.items as Record<string, EffectAverage[]>;

const ATTACK_POWER_PER_DAMAGE = 10;
const SPELL_DAMAGE_PER_DAMAGE = 3;
const TEMPORARY =
  /^(?:Use|Chance on hit):|^Equip: .*(?:\bchance\b|\bwhen\b|\bafter\b|\bstruck\b|\bfor \d+ sec|have a)/i;

export const isTemporary = (effect: string): boolean =>
  TEMPORARY.test(effect) && effectStats(effect).extra === null;

export const unratedEffects = (item: number, effects: string[] = []): string[] =>
  items[item] ? effects.filter((effect) => !isTemporary(effect)) : effects;

const attacks = ({ value }: Playstyle) => (value.attackPower ?? 0) > 0;
const castsDamage = (style: Playstyle) => !attacks(style) && (style.value.spellDamage ?? 0) > 0;

const HAPPENS: Record<Trigger, (style: Playstyle, slot: string) => boolean> = {
  use: () => true,
  weapon: ({ value, rangedDps }, slot) => Boolean(slot === 'RANGED' ? rangedDps : value.dps),
  attack: attacks,
  spell: castsDamage,
  hit: (style) => attacks(style) || castsDamage(style),
  struck: survivalIsCore,
};

const damageValue = ({ value }: Playstyle) =>
  Math.max(
    (value.attackPower ?? 0) * ATTACK_POWER_PER_DAMAGE,
    (value.spellDamage ?? 0) * SPELL_DAMAGE_PER_DAMAGE,
  );

export function effectGain(item: number, style: Playstyle, slot: string): EffectGain {
  const active = (items[item] ?? []).filter(({ when }) => HAPPENS[when](style, slot));
  const useful = Object.entries(total(active.flatMap(({ stats }) => stats ?? []))).filter(
    ([key, value]) => worth({ [key]: value }, style, slot) > 0,
  );
  const damage = active.reduce((sum, entry) => sum + (entry.damage ?? 0), 0);
  return {
    stats: Object.fromEntries(useful),
    damage: damageValue(style) ? Math.round(damage * 10) / 10 : 0,
  };
}

export const isFelt = ({ stats, damage }: EffectGain): boolean =>
  damage > 0 || Object.keys(stats).length > 0;

export const effectWorth = (
  { stats, damage }: EffectGain,
  style: Playstyle,
  slot: string,
  worthOf = worth,
): number => worthOf(stats, style, slot) + damage * damageValue(style);
