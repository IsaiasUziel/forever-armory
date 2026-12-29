import { MAX_LEVEL } from './endgame';
import type { Character, TalentNode, TalentTree } from './types';

export const FIRST_POINT_LEVEL = 10;
const POINTS_PER_ROW = 5;

export const pointBudget = (level: number) => Math.max(0, level - FIRST_POINT_LEVEL + 1);
export const MAX_POINTS = pointBudget(MAX_LEVEL);

export interface TalentPoints {
  ranks: Record<number, number>;
  trees: Record<number, number>;
  total: number;
}

export type PlanStart = 'current' | 'empty';

export interface TalentPlan {
  start: PlanStart;
  base: TalentPoints;
  order: number[];
  name?: string;
}

export type TalentReader = Pick<Character, 'level' | 'specialization'>;

export type Refusal =
  | { reason: 'max' }
  | { reason: 'points' }
  | { reason: 'learned' }
  | { reason: 'row'; points: number; tree: TalentTree }
  | { reason: 'requires'; talents: TalentNode[] }
  | { reason: 'needed'; step: PlanStep }
  | { reason: 'order'; step: PlanStep };

interface PlacedPoint {
  index: number;
  node: TalentNode;
  tree: TalentTree;
  rank: number;
}

export interface PlanStep extends PlacedPoint {
  level: number | null;
  state: 'learned' | 'now' | 'next' | 'later';
}

export interface TalentDifference {
  node: TalentNode;
  learned: number;
  planned: number;
}

export interface PlanView {
  plan: TalentPlan;
  status: 'ready' | 'respec' | 'changed' | 'unknown';
  known: TalentPoints;
  points: TalentPoints;
  steps: PlanStep[];
  differences: TalentDifference[];
  unfit: number[];
  nextLevel: number | null;
}

export type PlanChange =
  | { plan: TalentPlan; step: PlacedPoint }
  | { refusal: Refusal };

export const MAX_NAME_LENGTH = 30;
const MAX_STORED_NAME = 60;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

const isTalentPoints = (value: unknown): value is TalentPoints =>
  isRecord(value) &&
  isCount(value.total) &&
  [value.ranks, value.trees].every(
    (counts) => isRecord(counts) && Object.values(counts).every(isCount),
  );

export const isTalentPlan = (value: unknown): value is TalentPlan =>
  isRecord(value) &&
  (value.start === 'current' || value.start === 'empty') &&
  isTalentPoints(value.base) &&
  (value.start === 'current' || value.base.total === 0) &&
  Array.isArray(value.order) &&
  value.order.length > 0 &&
  value.order.length <= MAX_POINTS &&
  value.order.every(isCount) &&
  (value.name === undefined ||
    (typeof value.name === 'string' &&
      value.name !== '' &&
      value.name.length <= MAX_STORED_NAME));

export const NO_POINTS: TalentPoints = { ranks: {}, trees: {}, total: 0 };

export const rankOf = (points: TalentPoints, node: TalentNode) => points.ranks[node.id] ?? 0;
export const treePoints = (points: TalentPoints, tree: TalentTree) => points.trees[tree.id] ?? 0;

export function currentPoints(
  { specialization }: Pick<Character, 'specialization'>,
  trees: TalentTree[],
): TalentPoints | null {
  if (!specialization) return null;
  const learned = new Map(
    specialization.branches.flatMap((branch) =>
      branch.talents.flatMap(({ id, rank }) => (id === null ? [] : [[id, rank] as const])),
    ),
  );
  const points: TalentPoints = { ranks: {}, trees: {}, total: specialization.spentPoints };
  for (const tree of trees) {
    let placed = 0;
    for (const node of tree.nodes) {
      const rank = Math.min(learned.get(node.talentId) ?? 0, node.ranks.length);
      if (rank > 0) points.ranks[node.id] = rank;
      placed += rank;
    }
    points.trees[tree.id] =
      specialization.branches.find(({ name }) => name === tree.name)?.spentPoints ?? placed;
  }
  return points;
}

export const newPlan = (start: PlanStart, current: TalentPoints | null): TalentPlan => ({
  start: current ? start : 'empty',
  base: start === 'current' && current ? current : NO_POINTS,
  order: [],
});

export function talentLocks(points: TalentPoints, tree: TalentTree, node: TalentNode) {
  const gate = (node.row - 1) * POINTS_PER_ROW;
  return {
    gate: treePoints(points, tree) < gate ? gate : 0,
    missing: tree.nodes.filter(
      (required) =>
        node.requires.includes(required.id) && rankOf(points, required) < required.ranks.length,
    ),
  };
}

export function addRefusal(
  points: TalentPoints,
  tree: TalentTree,
  node: TalentNode,
): Refusal | null {
  if (rankOf(points, node) >= node.ranks.length) return { reason: 'max' };
  if (points.total >= MAX_POINTS) return { reason: 'points' };
  const { gate, missing } = talentLocks(points, tree, node);
  if (missing.length) return { reason: 'requires', talents: missing };
  return gate ? { reason: 'row', points: gate, tree } : null;
}

const spend = (points: TalentPoints, { tree, node }: Pick<PlacedPoint, 'tree' | 'node'>) => ({
  ranks: { ...points.ranks, [node.id]: rankOf(points, node) + 1 },
  trees: { ...points.trees, [tree.id]: treePoints(points, tree) + 1 },
  total: points.total + 1,
});

function locate(trees: TalentTree[], id: number) {
  for (const tree of trees) {
    const node = tree.nodes.find((entry) => entry.id === id);
    if (node) return { tree, node };
  }
  return null;
}

type OrderEntry = { id: number; index: number };

function replay(from: TalentPoints, entries: OrderEntry[], trees: TalentTree[]) {
  let points = from;
  const placed: PlacedPoint[] = [];
  const unfit: number[] = [];
  for (const { id, index } of entries) {
    const found = locate(trees, id);
    if (!found || addRefusal(points, found.tree, found.node)) {
      unfit.push(index);
      continue;
    }
    points = spend(points, found);
    placed.push({ ...found, index, rank: rankOf(points, found.node) });
  }
  return { placed, unfit };
}

function splitLearned(plan: TalentPlan, current: TalentPoints | null) {
  const ranks = { ...plan.base.ranks };
  const learned: OrderEntry[] = [];
  const pending: OrderEntry[] = [];
  plan.order.forEach((id, index) => {
    const rank = (ranks[id] ?? 0) + 1;
    ranks[id] = rank;
    (current && rank <= (current.ranks[id] ?? 0) ? learned : pending).push({ id, index });
  });
  return { target: ranks, learned, pending };
}

export function planView(
  plan: TalentPlan,
  trees: TalentTree[],
  character: TalentReader,
): PlanView {
  const fresh = plan.start === 'empty';
  const current = currentPoints(character, trees);
  const { target, learned, pending } = splitLearned(plan, current);
  const differences = current
    ? trees.flatMap(({ nodes }) =>
        nodes.flatMap((node): TalentDifference[] => {
          const rank = rankOf(current, node);
          const planned = target[node.id] ?? 0;
          const base = rankOf(plan.base, node);
          if (rank > planned) return [{ node, learned: rank, planned }];
          return rank < base ? [{ node, learned: rank, planned: base }] : [];
        }),
      )
    : [];
  const matches = current !== null && differences.length === 0;
  const entries = plan.order.map((id, index) => ({ id, index }));
  const { placed, unfit } =
    matches && !fresh
      ? replay(current, pending, trees)
      : replay(plan.base, entries, trees);
  const status =
    unfit.length || (differences.length && !fresh)
      ? 'changed'
      : !current
        ? 'unknown'
        : matches
          ? 'ready'
          : 'respec';

  const learnedIndexes = new Set(status === 'ready' ? learned.map(({ index }) => index) : []);
  const learnedPoints = [...learnedIndexes].flatMap((index): PlacedPoint[] => {
    const id = plan.order[index];
    const found = locate(trees, id);
    if (!found) return [];
    const earlier = plan.order.slice(0, index).filter((entry) => entry === id).length;
    return [{ ...found, index, rank: (plan.base.ranks[id] ?? 0) + earlier + 1 }];
  });
  const pendingPoints = placed.filter(({ index }) => !learnedIndexes.has(index));
  const known =
    status === 'ready' && current && !fresh
      ? current
      : learnedPoints.reduce(spend, plan.base);
  const learnedInOrder =
    known.total === plan.base.total + learnedPoints.length &&
    learnedPoints.every(({ index }, position) => index === position);
  const marked = status === 'ready' || status === 'respec';
  const steps = [
    ...learnedPoints.map(
      (point, position): PlanStep => ({
        ...point,
        level: learnedInOrder ? FIRST_POINT_LEVEL + plan.base.total + position : null,
        state: 'learned',
      }),
    ),
    ...pendingPoints.map((point, position): PlanStep => {
      const level = FIRST_POINT_LEVEL + known.total + position;
      const now = level <= character.level;
      return {
        ...point,
        level,
        state: !marked ? 'later' : now ? 'now' : position === 0 ? 'next' : 'later',
      };
    }),
  ];
  const points = pendingPoints.reduce(spend, known);
  return {
    plan,
    status,
    known,
    points,
    steps,
    differences,
    unfit,
    nextLevel: points.total < MAX_POINTS ? FIRST_POINT_LEVEL + points.total : null,
  };
}

export function addPoint(view: PlanView, tree: TalentTree, node: TalentNode): PlanChange {
  const refusal = addRefusal(view.points, tree, node);
  if (refusal) return { refusal };
  const order = [...view.plan.order, node.id];
  return {
    plan: { ...view.plan, order },
    step: { tree, node, index: order.length - 1, rank: rankOf(view.points, node) + 1 },
  };
}

export const isRemovable = (view: PlanView, step: PlanStep) =>
  view.status !== 'changed' && (view.plan.start === 'empty' || step.state !== 'learned');

export function removePoint(
  view: PlanView,
  step: PlanStep,
  trees: TalentTree[],
  character: TalentReader,
): PlanChange {
  if (!isRemovable(view, step)) return { refusal: { reason: 'learned' } };
  const plan = {
    ...view.plan,
    order: view.plan.order.filter((_, index) => index !== step.index),
  };
  const [broken] = planView(plan, trees, character).unfit;
  if (broken === undefined) return { plan, step };
  const index = broken < step.index ? broken : broken + 1;
  const needed = view.steps.find((entry) => entry.index === index);
  return { refusal: needed ? { reason: 'needed', step: needed } : { reason: 'learned' } };
}

export type MoveDirection = 'earlier' | 'later';

const pendingSteps = (view: PlanView) =>
  view.steps.filter(({ state }) => state !== 'learned');

function moveTarget(view: PlanView, step: PlanStep, direction: MoveDirection) {
  if (view.status === 'changed') return undefined;
  const steps = pendingSteps(view);
  const from = steps.findIndex(({ index }) => index === step.index);
  if (from < 0) return undefined;
  const differs = ({ node }: PlanStep) => node.id !== step.node.id;
  return direction === 'earlier'
    ? steps.slice(0, from).findLast(differs)
    : steps.slice(from + 1).find(differs);
}

export const canMove = (view: PlanView, step: PlanStep, direction: MoveDirection) =>
  moveTarget(view, step, direction) !== undefined;

export function movePoint(
  view: PlanView,
  step: PlanStep,
  direction: MoveDirection,
): { plan: TalentPlan; level: number | null; position: number } | { refusal: Refusal } | null {
  const target = moveTarget(view, step, direction);
  if (!target) return null;
  const steps = pendingSteps(view);
  const to = steps.indexOf(target);
  const others = steps.filter(({ index }) => index !== step.index);
  if (direction === 'earlier') {
    const refusal = addRefusal(others.slice(0, to).reduce(spend, view.known), step.tree, step.node);
    if (refusal) return { refusal };
  } else {
    const before = others.slice(0, others.indexOf(target)).reduce(spend, view.known);
    if (addRefusal(before, target.tree, target.node))
      return { refusal: { reason: 'order', step: target } };
  }
  const moved = [...others.slice(0, to), step, ...others.slice(to)];
  const slots = steps.map(({ index }) => index).sort((a, b) => a - b);
  const order = [...view.plan.order];
  slots.forEach((slot, position) => {
    order[slot] = moved[position].node.id;
  });
  return {
    plan: { ...view.plan, order },
    level: target.level,
    position: view.steps.indexOf(target),
  };
}

export const lastRemovable = (view: PlanView, node?: TalentNode): PlanStep | undefined =>
  view.steps
    .filter((step) => (!node || step.node.id === node.id) && isRemovable(view, step))
    .reduce<PlanStep | undefined>(
      (last, step) => (last && last.index > step.index ? last : step),
      undefined,
    );

export function fitPlan(
  { plan }: PlanView,
  trees: TalentTree[],
  character: TalentReader,
): { plan: TalentPlan; dropped: number } {
  const current = plan.start === 'current' ? currentPoints(character, trees) : null;
  const base = current ?? plan.base;
  const { pending } = splitLearned(plan, current);
  const { placed, unfit } = replay(base, pending, trees);
  return {
    plan: { ...plan, base, order: placed.map(({ node }) => node.id) },
    dropped: unfit.length,
  };
}

export type NextTalents = (
  | { status: 'respec' | 'changed' }
  | { status: 'ready'; now: PlanStep[]; later: PlanStep[]; unplanned: number }
) & { planName?: string };

export function nextTalents(
  plan: TalentPlan,
  trees: TalentTree[],
  character: TalentReader,
): NextTalents | null {
  const unspent = character.specialization?.unspentPoints ?? null;
  if (unspent === null || !trees.length) return null;
  const { status, steps } = planView(plan, trees, character);
  if (status === 'unknown') return null;
  if (status !== 'ready') return { status };
  const now = steps.filter(({ state }) => state === 'now');
  const later = steps.filter(({ state }) => state === 'next' || state === 'later');
  return now.length || later.length
    ? { status, now, later, unplanned: Math.max(0, unspent - now.length) }
    : null;
}
