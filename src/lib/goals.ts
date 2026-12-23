import { isMaxLevel } from '../../shared/endgame';
import type { Goal } from '../../shared/types';

export const goalsFor = (level: number): Goal[] =>
  isMaxLevel(level) ? ['raids', 'dungeons', 'pvp'] : ['leveling', 'dungeons', 'pvp'];

export function initialGoal(level: number, saved?: Goal): Goal {
  const goals = goalsFor(level);
  return saved && goals.includes(saved) ? saved : goals[0];
}
