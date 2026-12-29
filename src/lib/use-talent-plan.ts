import { useState } from 'react';
import type { Character, TalentNode, TalentTree } from '../../shared/types';
import {
  addPoint,
  currentPoints,
  fitPlan,
  lastRemovable,
  movePoint,
  newPlan,
  planView,
  rankOf,
  removePoint,
  type MoveDirection,
  type PlanStart,
  type PlanStep,
  type Refusal,
  type TalentPlan,
} from '../../shared/talent-plan';

export type PlanMessage =
  | { kind: 'added'; node: TalentNode; rank: number; level: number }
  | { kind: 'removed'; node: TalentNode; moved: boolean }
  | { kind: 'moved'; node: TalentNode; level: number | null }
  | { kind: 'refused'; node: TalentNode; refusal: Refusal; index?: number }
  | { kind: 'fitted'; dropped: number }
  | { kind: 'frozen' }
  | { kind: 'adopted' }
  | { kind: 'cleared' }
  | { kind: 'restored' };

interface Editing {
  id: string;
  start: PlanStart;
  previous: TalentPlan | null;
  message: PlanMessage | null;
}

export interface EditedPlan {
  id: string;
  name?: string;
  plan: TalentPlan | null;
}

export function useTalentPlan(
  character: Character,
  trees: TalentTree[],
  { id, name, plan: saved }: EditedPlan,
  onSave: (id: string, plan: TalentPlan | null) => void,
) {
  const untouched: Editing = {
    id,
    start: saved?.start ?? 'current',
    previous: null,
    message: null,
  };
  const [lastEdit, setLastEdit] = useState(untouched);
  const editing = lastEdit.id === id ? lastEdit : untouched;
  const { start, previous, message } = editing;
  const current = currentPoints(character, trees);
  const namedPlan = (from: PlanStart) => ({ ...newPlan(from, current), ...(name && { name }) });
  const view = planView(saved ?? namedPlan(start), trees, character);
  const setMessage = (next: PlanMessage | null) => setLastEdit({ ...editing, message: next });

  function store(
    plan: TalentPlan,
    next: PlanMessage,
    replaced: TalentPlan | null = null,
    target = id,
  ) {
    onSave(target, plan.order.length ? plan : null);
    setLastEdit({ id: target, start: plan.start, previous: replaced, message: next });
  }

  function add(tree: TalentTree, node: TalentNode) {
    if (view.status === 'changed') return setMessage({ kind: 'frozen' });
    const change = addPoint(view, tree, node);
    if ('refusal' in change)
      return setMessage({ kind: 'refused', node, refusal: change.refusal });
    store(change.plan, {
      kind: 'added',
      node,
      rank: change.step.rank,
      level: view.nextLevel ?? 0,
    });
  }

  function remove(step: PlanStep) {
    if (view.status === 'changed') return setMessage({ kind: 'frozen' });
    const change = removePoint(view, step, trees, character);
    if ('refusal' in change)
      return setMessage({ kind: 'refused', node: step.node, refusal: change.refusal, index: step.index });
    store(change.plan, {
      kind: 'removed',
      node: step.node,
      moved: view.steps.some(({ index, state }) => state !== 'learned' && index > step.index),
    });
  }

  function move(step: PlanStep, direction: MoveDirection): number | null {
    const change = movePoint(view, step, direction);
    if (!change) return null;
    if ('refusal' in change) {
      setMessage({ kind: 'refused', node: step.node, refusal: change.refusal, index: step.index });
      return null;
    }
    store(change.plan, { kind: 'moved', node: step.node, level: change.level });
    return change.position;
  }

  function removeFrom(node: TalentNode) {
    if (view.status === 'changed') return setMessage({ kind: 'frozen' });
    const step = lastRemovable(view, node);
    if (step) return remove(step);
    if (rankOf(view.points, node) > 0)
      setMessage({ kind: 'refused', node, refusal: { reason: 'learned' } });
  }

  return {
    view,
    current,
    message,
    canRestore: previous !== null,
    last: lastRemovable(view),
    add,
    remove,
    move,
    removeFrom,
    chooseStart(next: PlanStart) {
      if (next === view.plan.start) return;
      if (view.plan.order.length)
        return store(
          namedPlan(next),
          { kind: 'cleared' },
          view.plan,
        );
      setLastEdit({ ...editing, start: next, message: null });
    },
    clear: () => store({ ...view.plan, order: [] }, { kind: 'cleared' }, view.plan),
    fit() {
      const { plan, dropped } = fitPlan(view, trees, character);
      store(plan, { kind: 'fitted', dropped }, view.plan);
    },
    adopt: (target: string, plan: TalentPlan) =>
      store(plan, { kind: 'adopted' }, null, target),
    restore: () => previous && store(previous, { kind: 'restored' }),
  };
}

export type TalentPlanner = ReturnType<typeof useTalentPlan>;
