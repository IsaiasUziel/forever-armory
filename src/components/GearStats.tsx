import { useState, type RefObject } from 'react';
import { Shield } from 'lucide-react';
import { statsOf, type Rating, type StatChange } from '../../shared/dungeon-loot';
import {
  RATING_PER_PERCENT,
  SCHOOLS,
  STAT_KEYS,
  type ItemStats,
  type StatKey,
} from '../../shared/item-stats';
import { worth, type Playstyle } from '../../shared/playstyles';
import { useI18n } from '../i18n';

const MAIN_GAINS = 2;
const COMMON_RESISTANCES = new Set<StatKey>(
  SCHOOLS.filter((school) => school !== 'holy').map((school) => `${school}Resistance` as const),
);
const PERCENT_STATS = new Set<StatKey>(['dodge', 'parry', 'block']);

export function useStatText() {
  const { t, lang } = useI18n();
  return (key: ShownKey, value: number, signed = true) => {
    const percent = PERCENT_STATS.has(key as StatKey);
    const size = Math.abs(
      percent ? value / RATING_PER_PERCENT[key as keyof typeof RATING_PER_PERCENT] : value,
    ).toLocaleString(lang, { maximumFractionDigits: 1 });
    const sign = value < 0 ? '−' : signed ? '+' : '';
    return `${sign}${size}${percent ? '%' : ''} ${t.dungeons.stats[key]}`;
  };
}

type ShownKey = StatKey | 'spellPower' | 'allResistances';

interface ShownStat {
  key: ShownKey;
  value: number;
}

export function merged(entries: StatChange[]): ShownStat[] {
  const damage = entries.find(({ key }) => key === 'spellDamage');
  const healing = entries.find(({ key }) => key === 'healing');
  const both = damage && healing && damage.value === healing.value;
  const resistances = entries.filter(({ key }) => COMMON_RESISTANCES.has(key));
  const [{ value: resistance } = { value: 0 }] = resistances;
  const allResistances =
    resistances.length === COMMON_RESISTANCES.size &&
    resistances.every(({ value }) => value === resistance);
  const shown = [...entries]
    .filter(({ key }) => !allResistances || !COMMON_RESISTANCES.has(key))
    .sort((a, b) => STAT_KEYS.indexOf(a.key) - STAT_KEYS.indexOf(b.key))
    .flatMap((entry): ShownStat[] =>
      !both || (entry !== damage && entry !== healing)
        ? [entry]
        : entry === damage
          ? [{ key: 'spellPower', value: entry.value }]
          : [],
    );
  return allResistances ? [...shown, { key: 'allResistances', value: resistance }] : shown;
}

const statsBehind = ({ key, value }: ShownStat) =>
  key === 'spellPower'
    ? { spellDamage: value, healing: value }
    : key === 'allResistances'
      ? Object.fromEntries([...COMMON_RESISTANCES].map((resistance) => [resistance, value]))
      : { [key]: value };

const mostUseful = (shown: ShownStat[], value: (stat: ShownStat) => number) =>
  shown
    .filter((stat) => value(stat) > 0)
    .sort((a, b) => value(b) - value(a))
    .slice(0, MAIN_GAINS);

export function mainGains(
  { piece, changes, capped, counted, slot }: Rating,
  style: Playstyle,
): ShownStat[] {
  const usefulShare = (key: ShownKey) => {
    const stat = capped.find((entry) => entry === key);
    return stat ? (counted[stat] ?? 0) / (statsOf(piece)[stat] ?? 1) : 1;
  };
  return mostUseful(
    merged(changes.filter((change) => change.value > 0)),
    (gain) => worth(statsBehind(gain), style, slot) * usefulShare(gain.key),
  );
}

export const mainStats = (stats: ItemStats, style: Playstyle, slot: string): ShownStat[] =>
  mostUseful(
    merged(Object.entries(stats).map(([key, value]) => ({ key: key as StatKey, value }))),
    (stat) => worth(statsBehind(stat), style, slot),
  );

export function ItemIcon({ src, anchor }: { src?: string; anchor?: RefObject<HTMLSpanElement | null> }) {
  const [missing, setMissing] = useState<string | null>(null);
  return (
    <span className="item-icon" ref={anchor}>
      {src && src !== missing ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setMissing(src)}
        />
      ) : (
        <Shield size={18} />
      )}
    </span>
  );
}
