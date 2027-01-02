import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isTemporary, type EffectAverage } from '../shared/temporary-effects';
import { averageOf, type EffectRow } from './effect-averages';
import { readSimDatabase, simCommit, SIM_REPOSITORY } from './sim-database';

interface SimItem {
  id: number;
  name: string;
  weaponSpeed?: number;
  scalingOptions?: Record<string, { weaponDamageMin?: number; weaponDamageMax?: number }>;
  itemEffects?: {
    buffId: number;
    effectDurationMs?: number;
    proc?: { ppm?: number; procChance?: number; icdMs?: number };
  }[];
  procRate?: { kind: number; rate?: number; icdMs?: number; spells?: number[] };
}
type Value = number | { fx: { b?: number } } | { a: Value[]; o: string };
type Part = string | { n?: Value; p?: number; abs?: boolean };
interface Tooltips {
  spells: Record<string, { d?: Part[] }>;
  items: Record<string, { e?: [trigger: number, spell: number, cooldownMs: number][] }>;
}

const TRIGGERS: EffectRow['trigger'][] = ['use', 'equip', 'weapon'];
const PREFIXES = { use: 'Use', equip: 'Equip', weapon: 'Chance on hit' };
const PER_MINUTE = 1;
const PERCENT = 2;
const UNKNOWN = '?';

const OPERATIONS: Record<string, (a: number, b: number) => number> = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b,
};

function numberIn(value: Value | undefined): number {
  if (typeof value === 'number') return value;
  if (!value) return NaN;
  if ('fx' in value) return value.fx.b ?? NaN;
  const operation = OPERATIONS[value.o];
  return operation && value.a ? value.a.map(numberIn).reduce(operation) : NaN;
}

const textOf = (parts: Part[] = []) =>
  parts
    .map((part) => {
      if (typeof part === 'string') return part;
      const value = numberIn(part.n);
      if (Number.isNaN(value)) return UNKNOWN;
      return String(Number((part.abs ? Math.abs(value) : value).toFixed(part.p ?? 0)));
    })
    .join('');

const [{ items }, tooltips, commit] = await Promise.all([
  readSimDatabase<{ items: SimItem[] }>('db'),
  readSimDatabase<Tooltips>('tooltips'),
  simCommit(),
]);

function rowsOf(item: SimItem): EffectRow[] {
  const { id, weaponSpeed, itemEffects = [], procRate } = item;
  const { weaponDamageMin = 0, weaponDamageMax = 0 } = item.scalingOptions?.['0'] ?? {};
  return (tooltips.items[id]?.e ?? []).flatMap(([kind, spell, cooldownMs]) => {
    const trigger = TRIGGERS[kind];
    const text = textOf(tooltips.spells[spell]?.d);
    if (!trigger || !isTemporary(`${PREFIXES[trigger]}: ${text}`)) return [];
    const effect = itemEffects.find(({ buffId }) => buffId === spell);
    const shown = procRate?.spells?.includes(spell) ? procRate : undefined;
    return [{
      trigger, text, cooldownMs,
      isWeapon: weaponSpeed !== undefined,
      averageHit: (weaponDamageMin + weaponDamageMax) / 2,
      perMinute: shown?.kind === PER_MINUTE ? shown.rate : effect?.proc?.ppm,
      chance:
        shown?.kind === PERCENT && shown.rate ? shown.rate / 100 : effect?.proc?.procChance,
      restMs: shown?.icdMs ?? effect?.proc?.icdMs,
      durationMs: effect?.effectDurationMs,
    }];
  });
}

const rated: [number, EffectAverage[]][] = [];
const unrated: string[] = [];
for (const item of items.toSorted((a, b) => a.id - b.id)) {
  const rows = rowsOf(item);
  const averages = rows.flatMap((row) => averageOf(row) ?? []);
  if (!rows.length) continue;
  if (averages.length === rows.length) rated.push([item.id, averages]);
  else unrated.push(item.name);
  if (process.env.SHOW_EFFECTS)
    rows.forEach((row) => console.log(JSON.stringify(averageOf(row)), '|', item.id, item.name, '|', row.text));
}
if (!rated.length) throw new Error(`${SIM_REPOSITORY} has no temporary effects`);
const target = join(import.meta.dir, '..', 'shared', 'effect-averages.json');
await writeFile(
  target,
  `${JSON.stringify({
    source: `https://github.com/${SIM_REPOSITORY} (MIT)`, commit, items: Object.fromEntries(rated),
  })}\n`,
);
console.log(`Wrote ${target}: ${rated.length} items, ${unrated.length} left unrated`);
