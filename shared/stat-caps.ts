import {
  RATING_PER_PERCENT,
  SCHOOLS,
  wornStats,
  type ItemStats,
  type StatKey,
} from './item-stats';
import { survivalIsCore, type Playstyle } from './playstyles';
import type { Character } from './types';

export const ATTACK_HIT_PERCENT = 8;
export const SPELL_HIT_PERCENT = 17;
export const DUAL_WIELD_HIT_PERCENT = 27;
export const BOSS_DODGE_PERCENT = 6.5;
export const BOSS_PARRY_PERCENT = 16.5;
export const CRIT_IMMUNE_DEFENSE = 140;

const EXTRA_HIT_FOR_TWO_WEAPONS = 0.3;
const DEFENSE_WITHOUT_CRIT_IMMUNITY = 0.5;
const EXPERTISE_AGAINST_PARRIES_ONLY = 0.5;

interface StatCap {
  keys: StatKey[];
  full: number;
  beyond: number;
  end: number;
}

const HIT_TALENT =
  /(?:hit chance|chance to hit)(?: with (?:all )?(?:(\w+) )?spells)? by ([\d.]+)%/i;
const DEFENSE_TALENT = /increases your defense skill by (\d+)/i;
const EXPERTISE_TALENT = /attacks to be dodged or parried by ([\d.]+)%/i;

const castsSpells = ({ value }: Playstyle) =>
  value.spellCrit !== undefined && value.dps === undefined;

function talentHit(description: string, style: Playstyle): number {
  const [match, named, percent] = HIT_TALENT.exec(description) ?? [];
  if (!match) return 0;
  if (!/spells/i.test(match)) return Number(percent);
  if (!castsSpells(style)) return 0;
  const school = SCHOOLS.find((name) => name === named?.toLowerCase());
  return !named || (school && style.value[`${school}Damage`]) ? Number(percent) : 0;
}

function fromTalents({ specialization }: Pick<Character, 'specialization'>, style: Playstyle) {
  const descriptions = (specialization?.branches ?? []).flatMap(({ talents }) =>
    talents.map(({ description }) => description ?? ''),
  );
  const sum = (read: (description: string) => number) =>
    descriptions.reduce((total, description) => total + read(description), 0);
  return {
    hit: sum((description) => talentHit(description, style)) * RATING_PER_PERCENT.hit,
    expertise:
      sum((description) => Number(EXPERTISE_TALENT.exec(description)?.[1] ?? 0)) *
      RATING_PER_PERCENT.expertise,
    defense: sum((description) => Number(DEFENSE_TALENT.exec(description)?.[1] ?? 0)),
  };
}

function capsFor(style: Playstyle, twoWeapons: boolean): StatCap[] {
  const { hit, rangedHit, expertise, defense } = style.value;
  const percent = castsSpells(style) ? SPELL_HIT_PERCENT : ATTACK_HIT_PERCENT;
  const swingsBoth = twoWeapons && !castsSpells(style) && style.value.dps !== undefined;
  return [
    ...(hit
      ? [{
          keys: ['hit', ...(rangedHit ? ['rangedHit' as const] : [])] as StatKey[],
          full: percent * RATING_PER_PERCENT.hit,
          beyond: swingsBoth ? EXTRA_HIT_FOR_TWO_WEAPONS : 0,
          end: DUAL_WIELD_HIT_PERCENT * RATING_PER_PERCENT.hit,
        }]
      : []),
    ...(expertise
      ? [{
          keys: ['expertise'] as StatKey[],
          full: BOSS_DODGE_PERCENT * RATING_PER_PERCENT.expertise,
          beyond: survivalIsCore(style) ? EXPERTISE_AGAINST_PARRIES_ONLY : 0,
          end: BOSS_PARRY_PERCENT * RATING_PER_PERCENT.expertise,
        }]
      : []),
    ...(defense
      ? [{
          keys: ['defense'] as StatKey[],
          full: CRIT_IMMUNE_DEFENSE,
          beyond: DEFENSE_WITHOUT_CRIT_IMMUNITY,
          end: Infinity,
        }]
      : []),
  ];
}

const useful = (amount: number, { full, beyond, end }: StatCap) =>
  Math.min(amount, full) + Math.max(0, Math.min(amount, end) - full) * beyond;

const held = (stats: ItemStats, keys: StatKey[]) =>
  keys.reduce((total, key) => total + (stats[key] ?? 0), 0);

export interface CappedStats {
  stats: ItemStats;
  capped: StatKey[];
}

export type CapReader = (stats: ItemStats, freed: ReadonlySet<string>) => CappedStats;

export function statCaps(
  character: Pick<Character, 'equipment' | 'specialization'>,
  style: Playstyle,
): CapReader {
  const twoWeapons = character.equipment.some(
    ({ slot, details }) => slot === 'OFF_HAND' && details?.dps !== undefined,
  );
  const talents: ItemStats = fromTalents(character, style);
  const pieces = character.equipment.map((item) => ({ slot: item.slot, stats: wornStats(item) }));
  const caps = capsFor(style, twoWeapons).map((cap) => ({
    cap,
    bySlot: pieces.map(({ slot, stats }) => ({ slot, amount: held(stats, cap.keys) })),
    talents: held(talents, cap.keys),
  }));
  return (stats, freed) => {
    const read: CappedStats = { stats: { ...stats }, capped: [] };
    for (const { cap, bySlot, talents: learned } of caps) {
      const amount = held(stats, cap.keys);
      if (amount <= 0) continue;
      const already = bySlot.reduce(
        (total, piece) => (freed.has(piece.slot) ? total : total + piece.amount), learned,
      );
      const share = (useful(already + amount, cap) - useful(already, cap)) / amount;
      if (share === 1) continue;
      for (const key of cap.keys) {
        if (!stats[key]) continue;
        read.stats[key] = stats[key] * share;
        read.capped.push(key);
      }
    }
    return read;
  };
}
