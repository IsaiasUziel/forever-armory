import { useMemo } from 'react';
import {
  goalFiles,
  goalItem,
  goalsReachedSince,
  openGoals,
  type StopKind,
} from '../../shared/gear-goals';
import { gearPlaystyle } from '../../shared/playstyles';
import type { Character, EquipmentItem } from '../../shared/types';
import { useGearCatalogs } from './use-gear-catalog';
import { useQuestChains } from './use-quest-chains';

export interface ReachedGoal {
  id: string;
  item: EquipmentItem;
  kind: StopKind;
  place: string | null;
}

export function useReachedGoals(
  character: Character,
  playstyle: string | null,
  goals: string[],
  collected: ReadonlySet<number>,
  levelBefore: number | undefined,
): ReachedGoal[] {
  const wanted = levelBefore === undefined ? [] : openGoals(goals, character);
  const { catalogs } = useGearCatalogs(goalFiles(wanted));
  const chains = useQuestChains(wanted.length > 0);
  const wantedKey = wanted.join();
  return useMemo(() => {
    const style = gearPlaystyle(character, playstyle);
    if (levelBefore === undefined || !wantedKey || !catalogs || !style) return [];
    return goalsReachedSince(
      levelBefore,
      wantedKey.split(','),
      catalogs,
      character,
      style,
      collected,
      chains,
    ).map((goal) => ({
      id: goal.id,
      item: goalItem(goal, catalogs, character),
      kind: goal.kind,
      place: goal.place,
    }));
  }, [character, playstyle, wantedKey, collected, levelBefore, catalogs, chains]);
}
