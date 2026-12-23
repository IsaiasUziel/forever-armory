import type { Goal } from '../../shared/types';

export const MAX_LEVEL = 60;

export function initialGoal(level: number, saved?: Goal): Goal {
  if (level < MAX_LEVEL) return saved ?? 'leveling';
  return saved && saved !== 'leveling' ? saved : 'dungeons';
}
