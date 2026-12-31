import {
  GEAR_GROUPS,
  gearFile,
  upgradeOf,
  type GearCatalog,
  type SourceKind,
  type Upgrade,
  type Way,
} from './gear-upgrades';
import { lootEquipment } from './loot-equipment';
import type { Playstyle } from './playstyles';
import { nextStep, type ChainPlayer, type NextStep, type QuestChains } from './quest-chains';
import type { Character, EquipmentItem } from './types';

export const MAX_GOALS = 100;

export type GearCatalogs = ReadonlyMap<string, GearCatalog>;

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

export type PlacedGoal = Goal & Pick<GoalStop, 'kind' | 'place'>;

export const stepBefore = (
  { upgrade: { ways: [way] } }: Goal,
  chains: QuestChains | null,
  player: ChainPlayer,
): NextStep | null =>
  chains && way?.source.kind === 'quest' && !way.inLog
    ? nextStep(chains, way.source.quest, player)
    : null;

function stopOf(
  way: Way | undefined,
  catalog: GearCatalog,
  step: NextStep | null,
): Omit<GoalStop, 'goals'> {
  if (!way) return { kind: 'unknown', place: null };
  const { source, anyWing } = way;
  switch (source.kind) {
    case 'quest': {
      const { dungeon, zone } = catalog.quests[source.quest];
      return { kind: 'quest', place: step?.zone ?? dungeon ?? way.area ?? zone ?? null };
    }
    case 'dungeon':
      return { kind: 'dungeon', place: anyWing?.instance ?? catalog.dungeons[source.dungeon].name };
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

function wingToShare(
  { upgrade }: Goal,
  dungeons: GearCatalog['dungeons'],
  stops: ReadonlyMap<string, GoalStop>,
): { stop: GoalStop; upgrade: Upgrade } | null {
  const [{ anyWing }, ...others] = upgrade.ways;
  for (const wing of anyWing!.wings) {
    const stop =
      wing.source.kind === 'dungeon' && stops.get(dungeons[wing.source.dungeon].name);
    if (stop && (wing.group !== 'later' || wing === anyWing!.wings[0]))
      return { stop, upgrade: { ...upgrade, ways: [{ ...wing, anyWing }, ...others] } };
  }
  return null;
}

export function planGoals(
  goals: string[],
  catalogs: GearCatalogs,
  character: Character,
  style: Playstyle,
  collected: ReadonlySet<number>,
  chains: QuestChains | null = null,
): { stops: GoalStop[]; done: Goal[] } {
  const stops = new Map<string, GoalStop>();
  const done: Goal[] = [];
  const inAnyWing: { goal: Goal; catalog: GearCatalog }[] = [];
  const place = (goal: Goal, catalog: GearCatalog) => {
    const where = stopOf(goal.upgrade.ways[0], catalog, stepBefore(goal, chains, character));
    const key = where.place ?? where.kind;
    const stop = stops.get(key) ?? { ...where, goals: [] };
    stop.goals.push(goal);
    stops.set(key, stop);
  };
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
    const goal = { id, upgrade };
    if (upgrade.ways[0]?.anyWing) inAnyWing.push({ goal, catalog });
    else place(goal, catalog);
  }
  for (const { goal, catalog } of inAnyWing) {
    const shared = wingToShare(goal, catalog.dungeons, stops);
    if (shared) shared.stop.goals.push({ id: goal.id, upgrade: shared.upgrade });
    else place(goal, catalog);
  }
  return { stops: [...stops.values()].sort(easiestFirst), done };
}

export const placedGoals = (stops: GoalStop[]): PlacedGoal[] =>
  stops.flatMap(({ kind, place, goals }) => goals.map((goal) => ({ ...goal, kind, place })));

const isWithinReach = ({ upgrade: { ways } }: Goal) =>
  ways.length > 0 && ways[0].group !== 'later';

export function goalsReachedSince(
  level: number,
  goals: string[],
  catalogs: GearCatalogs,
  character: Character,
  style: Playstyle,
  collected: ReadonlySet<number>,
  chains: QuestChains | null = null,
): PlacedGoal[] {
  const reachedAt = (at: number) =>
    placedGoals(
      planGoals(goals, catalogs, { ...character, level: at }, style, collected, chains).stops,
    ).filter(isWithinReach);
  const before = new Set(reachedAt(level).map(({ id }) => id));
  return reachedAt(character.level).filter(({ id }) => !before.has(id));
}

export const goalItem = (
  { upgrade: { rating } }: Goal,
  catalogs: GearCatalogs,
  character: Character,
): EquipmentItem =>
  lootEquipment(rating, catalogs.get(gearFile(rating.slot)!)!.sets, character);
