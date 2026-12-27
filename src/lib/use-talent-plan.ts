import { useState } from 'react';
import type { Character, TalentNode, TalentTree } from '../../shared/types';
import { readTalentPlan, writeTalentPlan } from './storage';
import {
  addPoint,
  currentPoints,
  fitPlan,
  lastRemovable,
  newPlan,
  planView,
  rankOf,
  removePoint,
  type PlanStart,
  type PlanStep,
  type Refusal,
  type TalentPlan,
} from './talent-plan';

export type PlanMessage =
  | { kind: 'added'; node: TalentNode; rank: number; level: number }
  | { kind: 'removed'; node: TalentNode; moved: boolean }
  | { kind: 'refused'; node: TalentNode; refusal: Refusal }
  | { kind: 'fitted'; dropped: number }
  | { kind: 'frozen' }
  | { kind: 'cleared' }
  | { kind: 'restored' };

export function useTalentPlan(character: Character, trees: TalentTree[]) {
  const [saved, setSaved] = useState(() => readTalentPlan(character));
  const [start, setStart] = useState<PlanStart>(saved?.start ?? 'current');
  const [previous, setPrevious] = useState<TalentPlan | null>(null);
  const [message, setMessage] = useState<PlanMessage | null>(null);
  const current = currentPoints(character, trees);
  const view = planView(saved ?? newPlan(start, current), trees, character);

  function store(plan: TalentPlan, next: PlanMessage, replaced: TalentPlan | null = null) {
    setSaved(plan.order.length ? plan : null);
    setStart(plan.start);
    setPrevious(replaced);
    setMessage(next);
    writeTalentPlan(character, plan);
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
      return setMessage({ kind: 'refused', node: step.node, refusal: change.refusal });
    store(change.plan, {
      kind: 'removed',
      node: step.node,
      moved: view.steps.some(({ index, state }) => state !== 'learned' && index > step.index),
    });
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
    removeFrom,
    chooseStart(next: PlanStart) {
      if (next === view.plan.start) return;
      if (view.plan.order.length)
        return store(newPlan(next, current), { kind: 'cleared' }, view.plan);
      setStart(next);
      setMessage(null);
    },
    clear: () => store({ ...view.plan, order: [] }, { kind: 'cleared' }, view.plan),
    fit() {
      const { plan, dropped } = fitPlan(view, trees, character);
      store(plan, { kind: 'fitted', dropped }, view.plan);
    },
    restore: () => previous && store(previous, { kind: 'restored' }),
  };
}

export type TalentPlanner = ReturnType<typeof useTalentPlan>;
