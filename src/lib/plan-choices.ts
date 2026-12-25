import { MAX_PLAN_CHOICES, MAX_STEP_TITLE } from '../../shared/plan-choices';
import type { GuideAction, GuideRequest } from '../../shared/types';
import type { SavedPlan } from './storage';

const toggled = (list: number[], index: number) =>
  list.includes(index) ? list.filter((entry) => entry !== index) : [...list, index];

export const togglePinned = (plan: SavedPlan, index: number): SavedPlan => ({
  ...plan,
  pinned: toggled(plan.pinned ?? [], index),
});

export const dismissStep = (plan: SavedPlan, index: number): SavedPlan => ({
  ...plan,
  pinned: plan.pinned?.filter((entry) => entry !== index),
  dismissed: [...(plan.dismissed ?? []).filter((entry) => entry !== index), index],
});

export const restoreStep = (plan: SavedPlan, index: number): SavedPlan => ({
  ...plan,
  dismissed: plan.dismissed?.filter((entry) => entry !== index),
});

const actionsAt = ({ guide }: SavedPlan, indexes: number[] = []) =>
  indexes.flatMap((index) => guide.actions[index] ?? []).slice(-MAX_PLAN_CHOICES);

const pinnedActions = (plan: SavedPlan) =>
  actionsAt(plan, plan.pinned?.filter((index) => !plan.done.includes(index)));

const dismissedActions = (plan: SavedPlan) => actionsAt(plan, plan.dismissed);

export function planChoices(
  plan: SavedPlan | null,
): Required<Pick<GuideRequest, 'pinnedTips' | 'dismissedTips' | 'dismissedSteps'>> {
  const tips = (actions: GuideAction[]) =>
    actions.flatMap(({ computed, title }) =>
      computed ? [] : [title.slice(0, MAX_STEP_TITLE)],
    );
  const dismissed = plan ? dismissedActions(plan) : [];
  return {
    pinnedTips: plan ? tips(pinnedActions(plan)) : [],
    dismissedTips: tips(dismissed),
    dismissedSteps: dismissed.flatMap(({ stepId }) => stepId ?? []),
  };
}

const sameStep = (a: GuideAction, b: GuideAction) =>
  a.stepId && b.stepId ? a.stepId === b.stepId : a.title === b.title;

export function carryChoices(previous: SavedPlan | null, next: SavedPlan): SavedPlan {
  if (!previous) return next;
  if (previous.guide.generatedAt === next.guide.generatedAt)
    return { ...previous, savedAt: next.savedAt };
  const actions = [...next.guide.actions];
  const carry = (kept: GuideAction[]) =>
    kept.map((action) => {
      const fresh = actions.findIndex((candidate) => sameStep(candidate, action));
      if (fresh >= 0) return fresh;
      return (
        actions.push({
          ...action,
          keptFrom: action.keptFrom ?? { level: previous.level, language: previous.language },
        }) - 1
      );
    });
  const pinned = carry(pinnedActions(previous));
  const dismissed = carry(dismissedActions(previous));
  return { ...next, guide: { ...next.guide, actions }, pinned, dismissed };
}
