import type { GuideAction } from '../../shared/types';
import type { SavedPlan } from './storage';

export interface PlanProgress {
  done: number;
  total: number;
  next: GuideAction | null;
}

export function planProgress({ guide, done, dismissed = [] }: SavedPlan): PlanProgress {
  const kept = guide.actions.flatMap((action, index) =>
    dismissed.includes(index) ? [] : [{ action, finished: done.includes(index) }],
  );
  const pending = kept.filter(({ finished }) => !finished);
  return {
    done: kept.length - pending.length,
    total: kept.length,
    next: pending[0]?.action ?? null,
  };
}
