import {
  GEAR_GROUPS,
  gearFile,
  upgradeOf,
  type GearCatalog,
  type SourceKind,
  type Upgrade,
  type Way,
} from './gear-upgrades';
import type { Playstyle } from './playstyles';
import type { Character } from './types';

export const MAX_GOALS = 100;

const GOAL = /^([A-Z_0-9]+):([1-9]\d*)$/;

export const goalId = (slot: string, item: number) => `${slot}:${item}`;

export function parseGoal(goal: string): { slot: string; item: number } | null {
  const [, slot, item] = GOAL.exec(goal) ?? [];
  return slot && gearFile(slot) ? { slot, item: Number(item) } : null;
}

export const isGoal = (value: unknown): value is string =>
  typeof value === 'string' && parseGoal(value) !== null;

export const goalFiles = (goals: string[]): string[] => [
  ...new Set(goals.flatMap((goal) => gearFile(parseGoal(goal)?.slot ?? '') ?? [])),
];

const isWorn = (goal: string, { equipment }: Pick<Character, 'equipment'>) =>
  equipment.some(({ id }) => id === parseGoal(goal)?.item);

export const openGoals = (goals: string[], character: Pick<Character, 'equipment'>) =>
  goals.filter((goal) => !isWorn(goal, character));

export const hasGoal = (goals: string[], item: number) =>
  goals.some((goal) => parseGoal(goal)?.item === item);

export function toggleGoal(
  goals: string[],
  goal: string,
  character: Pick<Character, 'equipment'>,
): string[] {
  const open = openGoals(goals, character);
  const item = parseGoal(goal)?.item;
  if (item !== undefined && hasGoal(open, item))
    return open.filter((entry) => parseGoal(entry)?.item !== item);
  return open.length < MAX_GOALS ? [...open, goal] : open;
}

export type StopKind = SourceKind | 'unknown';

export interface Goal {
  id: string;
  upgrade: Upgrade;
}

export interface GoalStop {
  kind: StopKind;
  place: string | null;
  goals: Goal[];
}

function stopOf(way: Way | undefined, catalog: GearCatalog): Omit<GoalStop, 'goals'> {
  if (!way) return { kind: 'unknown', place: null };
  const { source } = way;
  switch (source.kind) {
    case 'quest': {
      const { dungeon, zone } = catalog.quests[source.quest];
      return { kind: 'quest', place: dungeon ?? way.area ?? zone ?? null };
    }
    case 'dungeon':
      return { kind: 'dungeon', place: catalog.dungeons[source.dungeon].name };
    case 'raid':
    case 'creature':
    case 'vendor':
      return { kind: source.kind, place: source.place };
    case 'crafted':
      return { kind: 'crafted', place: source.profession };
    case 'reputation':
      return { kind: 'reputation', place: source.reputation };
    case 'world':
    case 'pvp':
      return { kind: source.kind, place: null };
  }
}

const effortOf = ({ goals }: GoalStop) =>
  Math.min(
    ...goals.map(({ upgrade: { ways } }) =>
      ways.length ? GEAR_GROUPS.indexOf(ways[0].group) : GEAR_GROUPS.length,
    ),
  );

const easiestFirst = (a: GoalStop, b: GoalStop) =>
  effortOf(a) - effortOf(b) ||
  b.goals.length - a.goals.length ||
  (a.place ?? '').localeCompare(b.place ?? '');

export function planGoals(
  goals: string[],
  catalogs: ReadonlyMap<string, GearCatalog>,
  character: Character,
  style: Playstyle,
  collected: ReadonlySet<number>,
): { stops: GoalStop[]; done: Goal[] } {
  const stops = new Map<string, GoalStop>();
  const done: Goal[] = [];
  for (const id of openGoals(goals, character)) {
    const parsed = parseGoal(id);
    const catalog = parsed && catalogs.get(gearFile(parsed.slot)!);
    const upgrade =
      parsed && catalog && upgradeOf(catalog, character, style, parsed.slot, parsed.item);
    if (!upgrade) continue;
    if (collected.has(parsed.item)) {
      done.push({ id, upgrade });
      continue;
    }
    const { kind, place } = stopOf(upgrade.ways[0], catalog);
    const key = place ?? kind;
    const stop = stops.get(key) ?? { kind, place, goals: [] };
    stop.goals.push({ id, upgrade });
    stops.set(key, stop);
  }
  return { stops: [...stops.values()].sort(easiestFirst), done };
}
