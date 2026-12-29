import { placeKey } from './dungeon-sheet';
import { planGoals, type Goal, type GoalStop } from './gear-goals';
import { gearFile, type GearCatalog, type GearGroup } from './gear-upgrades';
import { lootEquipment } from './loot-equipment';
import { dungeonNamed } from './loot-reference';
import type { Playstyle } from './playstyles';
import type { Character, EquipmentItem } from './types';

export type GearCatalogs = ReadonlyMap<string, GearCatalog>;

export interface WantedGear {
  goals: string[];
  catalogs: GearCatalogs;
}

export type PlacedGoal = Goal & Pick<GoalStop, 'kind' | 'place'>;

export interface GoalTrip extends GoalStop {
  dungeon?: { id: string; name: string };
  isPurchase: boolean;
  next: PlacedGoal[];
}

const groupOf = ({ upgrade: { ways } }: Goal): GearGroup | undefined => ways[0]?.group;
const isReady = (goal: Goal) => groupOf(goal) === 'easy' || groupOf(goal) === 'effort';
const isLucky = (goal: Goal) => groupOf(goal) === 'luck';

function dungeonOf({ kind, place, goals }: GoalStop): GoalTrip['dungeon'] {
  if (!place || (kind !== 'dungeon' && kind !== 'quest')) return undefined;
  const [id] = goals.flatMap(({ upgrade: { ways: [{ source }] } }) =>
    source.kind === 'dungeon' ? [source.dungeon] : [],
  );
  if (id) return { id, name: place };
  const known = dungeonNamed(place);
  return known && placeKey(known.name) === placeKey(place)
    ? { id: known.id, name: known.name }
    : undefined;
}

export function reviewGoals(
  { goals, catalogs }: WantedGear,
  character: Character,
  style: Playstyle,
  collected: number[],
): { trip: GoalTrip | null; done: Goal[] } {
  const { stops, done } = planGoals(goals, catalogs, character, style, new Set(collected));
  const placed = stops.flatMap(({ kind, place, goals: entries }) =>
    entries.map((goal): PlacedGoal => ({ ...goal, kind, place })),
  );
  const reachable = placed.filter(({ upgrade }) => upgrade.ways.length);
  const stop = stops.find((entry) => entry.goals.some(isReady));
  const chosen: GoalStop = stop
    ? { ...stop, goals: stop.goals.filter(isReady) }
    : { kind: 'world', place: null, goals: reachable.filter(isLucky) };
  if (!chosen.goals.length) return { trip: null, done };
  const here = new Set(chosen.goals.map(({ id }) => id));
  const dungeon = dungeonOf(chosen);
  return {
    trip: {
      ...chosen,
      ...(dungeon ? { dungeon } : {}),
      isPurchase: !stop,
      next: reachable.filter(({ id }) => !here.has(id)),
    },
    done,
  };
}

export const isForLater = (goal: Goal) => groupOf(goal) === 'later';
export const isForSale = isLucky;

export const goalItem = (
  { upgrade: { rating } }: Goal,
  catalogs: GearCatalogs,
  character: Character,
): EquipmentItem =>
  lootEquipment(rating, catalogs.get(gearFile(rating.slot)!)!.sets, character);
