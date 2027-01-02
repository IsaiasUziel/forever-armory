import { addStat, RATING_PER_PERCENT, type ItemStats, type StatKey } from '../shared/item-stats';
import type { EffectAverage, Trigger } from '../shared/temporary-effects';

export interface EffectRow {
  trigger: 'use' | 'equip' | 'weapon';
  text: string;
  isWeapon: boolean;
  averageHit?: number;
  perMinute?: number;
  chance?: number;
  restMs?: number;
  cooldownMs?: number;
  durationMs?: number;
}

const TRIES_PER_MINUTE = 30;
const N = String.raw`(\d+(?:\.\d+)?)`;
const RANGE = String.raw`${N}(?: to ${N})?`;
const KIND = String.raw`(?:[A-Z][a-z]+ |physical )?`;
const NOT_MEASURED =
  /absorb|protects you|attackers when|summon|call(?:s|ing)? (?:upon|forth)|charm|party|season|seated|cannot|guaranteed|whenever|until|but deals|\bif (?:this|finished|there)|landing 6|your own|bonus is reduced|\bpets?\b|next (?!swing)|you or your|(?:lowers|reducing) (?:Strength|Intellect)|damage taken by|at \d+ stacks|one of your/i;
const NAMES_SOMETHING =
  /\bor Wane\b|\b(?:Causes|casts of) [A-Z]|\b[Yy]our (?!(?:Attack|Block|Critical|Dodge|Parry|Strength|Agility|Stamina|Intellect|Spirit)\b)[A-Z]|[Aa]gainst [A-Z]\w+ have/;

const SPEEDS_ATTACKS = /increas[^.]*attack speed/i;
const ONLY_SOMEWHERE = /(?<=^|\. )In [A-Z]\w+ areas,[^.]*\.?/g;

const TRIGGER_WORDS: [RegExp, Trigger][] = [
  [/when (?:struck|damaged)/i, 'struck'],
  [/harmful spell or attack/i, 'hit'],
  [/harmful spell ?casts?|damaging spell/i, 'spell'],
  [/\b(?:attacks?|melee hit|chance on hit)\b/i, 'attack'],
];

const ATTRIBUTES: StatKey[] = ['strength', 'agility', 'stamina', 'intellect', 'spirit'];
const STAT_BY_NAME: Record<string, StatKey[]> = {
  'attack power': ['attackPower', 'rangedAttackPower'],
  strength: ['strength'], agility: ['agility'], stamina: ['stamina'],
  intellect: ['intellect'], spirit: ['spirit'], armor: ['armor'], defense: ['defense'],
};
const NAMED = String.raw`(attack power|strength|agility|stamina|intellect|spirit|armor|defense)`;

const NOT_LESS = String.raw`(?<!(?:reduc|decreas|slow)[^.]*)`;

const GAINS: [RegExp, (match: RegExpExecArray) => ItemStats][] = [
  [new RegExp(`increas(?:e|es|ing) (?:your )?(?:melee and ranged )?${NAMED} by ${N}`, 'gi'),
    ([, name, value]) => named(name, value)],
  [new RegExp(`(?<!additional |up to )${N} ${NAMED}(?! against)\\b`, 'gi'),
    ([, value, name]) => named(name, value)],
  [new RegExp(`defense \\+${N}`, 'gi'), ([, value]) => named('defense', value)],
  [new RegExp(`${NOT_LESS}all (?:your )?(?:stats|attributes) by ${N}`, 'gi'),
    ([, value]) => same(ATTRIBUTES, value)],
  [new RegExp(`damage and healing (?:done by magical spells and effects )?by up to ${N}`, 'gi'),
    ([, value]) => same(['spellDamage', 'healing'], value)],
  [new RegExp(`increases healing done by magical spells and effects by up to ${N}`, 'gi'),
    ([, value]) => same(['healing'], value)],
  [new RegExp(`${NOT_LESS}attack speed by ${N}%`, 'gi'), ([, value]) => percent('haste', value)],
  [new RegExp(`${NOT_LESS}critical strike chance (?:against them )?by ${N}%`, 'gi'),
    ([, value]) => percent('crit', value)],
  [new RegExp(`(dodge|block|parry)(?: chance| attacks)? by ${N}%`, 'gi'),
    ([, name, value]) => percent(name.toLowerCase() as 'dodge' | 'block' | 'parry', value)],
  [new RegExp(`${N} mana per 5 sec`, 'gi'), ([, value]) => same(['mana5'], value)],
  [new RegExp(`${N} mana every ${N} sec`, 'gi'),
    ([, value, seconds]) => ({ mana5: (Number(value) / Number(seconds)) * 5 })],
];

const DAMAGE_OVER = new RegExp(`${N} ${KIND}damage over ${N} (sec|min)`, 'gi');
const DAMAGE_EVERY = new RegExp(
  `(?:${N} ${KIND}damage|(?:transfers|loses) ${N} health(?: and mana)?) every (?:${N} )?sec`, 'gi',
);
const DAMAGE_ONCE = new RegExp(
  `(?:${RANGE} ${KIND}damage|steal(?:s|ing) ${N} life)(?! over| every)`, 'gi',
);
const MANA_ONCE = new RegExp(`(?:restores?|energize you for) ${RANGE} mana(?! every)`, 'gi');
const EXTRA_ATTACK = /grants (?:1|an) extra attack/i;
const LASTS = new RegExp(`for ${N} (sec|min)`, 'i');

const same = (keys: StatKey[], value: string): ItemStats =>
  Object.fromEntries(keys.map((key) => [key, Number(value)]));
const named = (name: string, value: string) => same(STAT_BY_NAME[name.toLowerCase()], value);
const percent = (key: keyof typeof RATING_PER_PERCENT, value: string): ItemStats => ({
  [key]: Number(value) * RATING_PER_PERCENT[key],
});
const middle = (low: string, high?: string) => (Number(low) + Number(high ?? low)) / 2;
const inSeconds = (value: string, unit: string) => Number(value) * (unit === 'min' ? 60 : 1);

function triggerOf({ trigger, text, isWeapon }: EffectRow): Trigger | null {
  if (trigger === 'use' && SPEEDS_ATTACKS.test(text)) return 'attack';
  if (trigger !== 'equip') return trigger;
  if (isWeapon && /^chance (?:on hit|to strike)/i.test(text)) return 'weapon';
  return TRIGGER_WORDS.find(([words]) => words.test(text))?.[1] ?? null;
}

function timesPerSecond({ trigger, text, perMinute, chance, restMs = 0, cooldownMs }: EffectRow) {
  if (trigger === 'use') return cooldownMs ? 1000 / cooldownMs : 0;
  const [, stated] = /(\d+)% chance/i.exec(text) ?? [];
  const always = /^when struck in combat,? (?:you )?inflicts? /i.test(text) ? 1 : 0;
  const share = chance ?? (stated ? Number(stated) / 100 : always);
  const rate = (perMinute ?? share * TRIES_PER_MINUTE) / 60;
  return rate ? 1 / (1 / rate + restMs / 1000) : 0;
}

export function averageOf(row: EffectRow): EffectAverage | null {
  const { trigger, durationMs = 0, averageHit } = row;
  const text = row.text.replace(ONLY_SOMEWHERE, '');
  const when = triggerOf(row);
  const rate = timesPerSecond(row);
  if (!when || !rate || NOT_MEASURED.test(text) || NAMES_SOMETHING.test(text)) return null;
  const share = (seconds: number) =>
    trigger === 'use' ? Math.min(1, seconds * rate) : 1 - Math.exp(-rate * seconds);
  const lasting = ({ index, 0: { length } }: RegExpExecArray) => {
    const [, value, unit] = LASTS.exec(text.slice(index + length)) ?? [];
    return value ? inSeconds(value, unit) : Math.max(0, durationMs) / 1000;
  };
  const stats: ItemStats = {};
  for (const [pattern, gain] of GAINS)
    for (const match of text.matchAll(pattern))
      for (const [key, value] of Object.entries(gain(match)))
        addStat(stats, key as StatKey, value * share(lasting(match)));
  for (const [, low, high] of text.matchAll(MANA_ONCE))
    addStat(stats, 'mana5', middle(low, high) * rate * 5);
  let damage = 0;
  for (const [, value, length, unit] of text.matchAll(DAMAGE_OVER)) {
    const seconds = inSeconds(length, unit);
    damage += (Number(value) / seconds) * share(seconds);
  }
  for (const match of text.matchAll(DAMAGE_EVERY)) {
    const [, dealt, drained, seconds = 1] = match;
    damage += (Number(dealt ?? drained) / Number(seconds)) * share(lasting(match));
  }
  for (const [, low, high, stolen] of text.matchAll(DAMAGE_ONCE))
    damage += middle(stolen ?? low, high) * rate;
  if (EXTRA_ATTACK.test(text)) {
    if (!averageHit) return null;
    damage += averageHit * rate;
  }
  const rounded = Math.round(damage * 10) / 10;
  if (!rounded && !Object.keys(stats).length) return null;
  return {
    when,
    ...(Object.keys(stats).length ? { stats } : {}),
    ...(rounded ? { damage: rounded } : {}),
  };
}
