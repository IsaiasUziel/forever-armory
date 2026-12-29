import { characterPath } from './character-path';
import { isTalentPlan, MAX_NAME_LENGTH, MAX_POINTS, NO_POINTS, type TalentPlan } from './talent-plan';
import type { Character } from './types';

const HASH_PREFIX = '#plan=';
const VERSION = '1';
const MAX_CODE_LENGTH = 2000;
const ITEM = /^(\d{1,7})(?:x(\d{1,2}))?$/;

type Item = [id: number, count: number];

const writeItems = (items: Item[]) =>
  items.map(([id, count]) => (count === 1 ? `${id}` : `${id}x${count}`)).join('.');

const countsOf = (counts: Record<number, number>) =>
  Object.entries(counts).flatMap(([id, count]): Item[] => (count ? [[Number(id), count]] : []));

const runsOf = (order: number[]) =>
  order.reduce<Item[]>((runs, id) => {
    const last = runs.at(-1);
    if (last?.[0] === id) last[1] += 1;
    else runs.push([id, 1]);
    return runs;
  }, []);

export function planCode({ start, base, order }: TalentPlan): string {
  const from =
    start === 'current'
      ? [writeItems(countsOf(base.ranks)), writeItems(countsOf(base.trees)), base.total]
      : [];
  return [VERSION, start, ...from, order.length, writeItems(runsOf(order))].join('-');
}

function readItems(text: string): Item[] | null {
  if (!text) return [];
  const items = text.split('.').map((item) => ITEM.exec(item));
  return items.every((match) => match !== null)
    ? items.map(([, id, count]): Item => [Number(id), Number(count ?? 1)])
    : null;
}

export function parsePlanCode(code: string): TalentPlan | null {
  if (code.length > MAX_CODE_LENGTH) return null;
  const [version, start, ...parts] = code.split('-');
  if (version !== VERSION || parts.length !== (start === 'current' ? 5 : 2)) return null;
  const order = readItems(parts.at(-1) ?? '');
  const [ranks, trees] = start === 'current' ? parts.map(readItems) : [[], []];
  if (!order || !ranks || !trees) return null;
  const points = order.reduce((total, [, count]) => total + count, 0);
  if (points > MAX_POINTS || `${points}` !== parts.at(-2)) return null;
  const plan = {
    start,
    base:
      start === 'current'
        ? {
            ranks: Object.fromEntries(ranks),
            trees: Object.fromEntries(trees),
            total: /^\d{1,2}$/.test(parts[2]) ? Number(parts[2]) : -1,
          }
        : NO_POINTS,
    order: order.flatMap(([id, count]) => Array<number>(count).fill(id)),
  };
  return isTalentPlan(plan) ? plan : null;
}

const NUMBERED_NAME = /^Plan \d+$/;

function sharedName(text: string | null | undefined): string | undefined {
  const name = [...(text ?? '').replace(/[\p{C}\s]+/gu, ' ').trim()]
    .slice(0, MAX_NAME_LENGTH)
    .join('')
    .trim();
  return name && !NUMBERED_NAME.test(name) ? name : undefined;
}

export interface PlanLink {
  code: string;
  name?: string;
}

export function planPath(
  character: Pick<Character, 'region' | 'name' | 'surname'>,
  plan: TalentPlan,
): string {
  const name = sharedName(plan.name);
  const query = new URLSearchParams({ plan: planCode(plan), ...(name ? { name } : {}) });
  return `${characterPath(character, 'talents')}?${query}`;
}

export function planLinkIn({ search, hash }: Pick<URL, 'search' | 'hash'>): PlanLink | null {
  if (hash.startsWith(HASH_PREFIX)) return { code: hash.slice(HASH_PREFIX.length) };
  const query = new URLSearchParams(search);
  const code = query.get('plan');
  return code === null ? null : { code, name: sharedName(query.get('name')) };
}

export function planInLink({ code, name }: PlanLink): TalentPlan | null {
  const plan = parsePlanCode(code);
  return plan && name ? { ...plan, name } : plan;
}

export function withoutPlanLink({ pathname, search, hash }: Pick<URL, 'pathname' | 'search' | 'hash'>) {
  const query = new URLSearchParams(search);
  query.delete('plan');
  query.delete('name');
  const rest = query.toString();
  return `${pathname}${rest ? `?${rest}` : ''}${hash.startsWith(HASH_PREFIX) ? '' : hash}`;
}
