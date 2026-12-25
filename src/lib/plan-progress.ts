import type { GuideAction } from '../../shared/types';
import type { SavedPlan } from './storage';

export interface PlanProgress {
  done: number;
  total: number;
  next: GuideAction | null;
}

export function planProgress({ guide, done }: SavedPlan): PlanProgress {
  const pending = guide.actions.filter((_action, index) => !done.includes(index));
  return {
    done: guide.actions.length - pending.length,
    total: guide.actions.length,
    next: pending[0] ?? null,
  };
}
