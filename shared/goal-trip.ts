import { placeKey } from './dungeon-sheet';
import {
  placedGoals,
  planGoals,
  type GearCatalogs,
  type Goal,
  type GoalStop,
  type PlacedGoal,
} from './gear-goals';
import type { GearGroup } from './gear-upgrades';
import { dungeonNamed, dungeonWithId } from './loot-reference';
import type { Playstyle } from './playstyles';
import type { QuestChains } from './quest-chains';
import type { Character } from './types';

export interface GearReferences {
  catalogs: GearCatalogs;
  chains?: QuestChains | null;
}

export interface WantedGear extends GearReferences {
  goals: string[];
}

export interface GoalTrip extends GoalStop {
  dungeon?: { id: string; name: string };
  isPurchase: boolean;
  next: PlacedGoal[];
}

const groupOf = ({ upgrade: { ways } }: Goal): GearGroup | undefined => ways[0]?.group;
const isReady = (goal: Goal) => groupOf(goal) === 'easy' || groupOf(goal) === 'effort';
export const levelOf = ({ upgrade: { ways } }: Goal) => ways[0]?.fromLevel ?? 0;
const isLucky = (goal: Goal) => groupOf(goal) === 'luck';

function dungeonOf({ kind, place, goals }: GoalStop): GoalTrip['dungeon'] {
  if (!place || (kind !== 'dungeon' && kind !== 'quest')) return undefined;
  const [id] = goals.flatMap(({ upgrade: { ways: [{ source }] } }) =>
    source.kind === 'dungeon' ? [source.dungeon] : [],
  );
  if (id) return { id, name: dungeonWithId(id)?.name ?? place };
  const known = dungeonNamed(place);
  return known && placeKey(known.name) === placeKey(place)
    ? { id: known.id, name: known.name }
    : undefined;
}

export function reviewGoals(
  { goals, catalogs, chains = null }: WantedGear,
  character: Character,
  style: Playstyle,
  collected: number[],
): { trip: GoalTrip | null; later: PlacedGoal[]; done: Goal[] } {
  const { stops, done } = planGoals(
    goals, catalogs, character, style, new Set(collected), chains,
  );
  const known = placedGoals(stops).filter(({ upgrade }) => upgrade.ways.length);
  const stop = stops.find((entry) => entry.goals.some(isReady));
  const chosen: GoalStop = stop
    ? { ...stop, goals: stop.goals.filter(isReady) }
    : { kind: 'world', place: null, goals: known.filter(isLucky) };
  if (!chosen.goals.length)
    return { trip: null, later: known.sort((a, b) => levelOf(a) - levelOf(b)), done };
  const here = new Set(chosen.goals.map(({ id }) => id));
  const dungeon = dungeonOf(chosen);
  return {
    trip: {
      ...chosen,
      ...(dungeon ? { dungeon } : {}),
      isPurchase: !stop,
      next: known.filter(({ id }) => !here.has(id)),
    },
    later: [],
    done,
  };
}

export const isForLater = (goal: Goal) => groupOf(goal) === 'later';
export const isForSale = isLucky;
