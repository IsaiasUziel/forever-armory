import assert from 'node:assert/strict';
import test from 'node:test';
import { useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Character, GuideAction, TalentNode, TalentTree } from '../shared/types';
import { NextTalent, NextTalentsPanel, withPlannedTalents } from '../src/components/NextTalents';
import { messageText, PlanIntro, PlanOrder } from '../src/components/TalentPlan';
import { TalentTrees, type TalentMode } from '../src/components/TalentsTab';
import { readTalentPlansOf, writeTalentPlan as writePlanAt } from '../src/lib/storage';
import { followedEntry, freeName, MAX_PLANS } from '../src/lib/talent-plans';
import {
  addPoint,
  currentPoints,
  fitPlan,
  isRemovable,
  canMove,
  lastRemovable,
  movePoint,
  newPlan,
  nextTalents,
  planView,
  removePoint,
  type MoveDirection,
  type NextTalents,
  type PlanStart,
  type PlanStep,
  type TalentPlan,
} from '../src/lib/talent-plan';
import { useTalentPlan, type TalentPlanner } from '../src/lib/use-talent-plan';
import { en } from '../src/locales/en';
import { es } from '../src/locales/es';

const node = (
  id: number,
  name: string,
  row: number,
  ranks: number,
  requires: number[] = [],
): TalentNode => ({
  id, talentId: id + 1000, name, row, col: (id % 4) + 1, requires,
  ranks: Array.from({ length: ranks }, (_, index) => ({ description: `Effect ${index + 1}` })),
});
const POWER = 11, GUARD = 12, STRIKE = 13, MASTERY = 14, FOCUS = 21;
const trees: TalentTree[] = [
  {
    id: 1, name: 'Arms',
    nodes: [
      node(POWER, 'Power', 1, 5), node(GUARD, 'Guard', 1, 5), node(STRIKE, 'Strike', 2, 2),
      node(MASTERY, 'Mastery', 3, 1, [STRIKE]),
      ...Array.from({ length: 12 }, (_, index) => node(30 + index, `Filler ${index}`, 1, 5)),
    ],
  },
  { id: 2, name: 'Fury', nodes: [node(FOCUS, 'Focus', 1, 5)] },
];
const find = (id: number) => {
  for (const tree of trees) {
    const found = tree.nodes.find((entry) => entry.id === id);
    if (found) return { tree, node: found };
  }
  throw new Error(`No talent ${id}`);
};

function hero(level: number, ranks: Record<number, number> | null): Character {
  const branches = trees.map((tree) => {
    const talents = tree.nodes.flatMap((entry) =>
      ranks?.[entry.id]
        ? [{ id: entry.talentId, name: entry.name, rank: ranks[entry.id], maxRank: entry.ranks.length }]
        : [],
    );
    return {
      name: tree.name, talents,
      spentPoints: talents.reduce((total, { rank }) => total + rank, 0),
    };
  });
  const spentPoints = branches.reduce((total, branch) => total + branch.spentPoints, 0);
  const totalPoints = Math.max(0, level - 9);
  return {
    id: 1, slug: 'test-hero', name: 'Test', surname: 'Hero', region: 'us', level,
    race: 'Human', raceId: 1, class: 'Warrior', classId: 1, gender: 'MALE', faction: 'Alliance',
    ruleset: 'Normal', averageItemLevel: null, equipment: [], stats: [], professions: [],
    questsInProgress: [], media: {}, appearance: {}, source: 'blizzard', fetchedAt: '', warnings: [],
    specialization: ranks && {
      name: 'Arms', spentPoints, totalPoints, branches,
      unspentPoints: spentPoints <= totalPoints ? totalPoints - spentPoints : null,
      talents: branches.flatMap(({ talents }) => talents),
    },
  };
}

const times = (count: number, id: number) => Array<number>(count).fill(id);

function planFor(character: Character, ids: number[], start: PlanStart = 'current'): TalentPlan {
  return ids.reduce((plan, id) => {
    const found = find(id);
    const change = addPoint(planView(plan, trees, character), found.tree, found.node);
    assert.ok('plan' in change, `${found.node.name} was refused`);
    return change.plan;
  }, newPlan(start, currentPoints(character, trees)));
}

const refusal = (character: Character, plan: TalentPlan, id: number) => {
  const found = find(id);
  const change = addPoint(planView(plan, trees, character), found.tree, found.node);
  return 'refusal' in change ? change.refusal : null;
};
const removal = (character: Character, plan: TalentPlan, index: number) => {
  const view = planView(plan, trees, character);
  const step = view.steps.find((entry) => entry.index === index);
  assert.ok(step);
  return removePoint(view, step, trees, character);
};
const listed = (character: Character, plan: TalentPlan) =>
  planView(plan, trees, character).steps.map(
    ({ level, node: { name }, rank, state }) => `${level} ${name} ${rank} ${state}`,
  );

test('a plan from zero gives one talent to each level from 10', () => {
  const rookie = hero(11, {});
  assert.deepEqual(listed(rookie, planFor(rookie, [POWER, FOCUS, POWER, GUARD])), [
    '10 Power 1 now', '11 Focus 1 now', '12 Power 2 later', '13 Guard 1 later',
  ]);
  assert.deepEqual(listed(hero(9, {}), planFor(hero(9, {}), [POWER])), ['10 Power 1 next']);
});

test('a row opens with five points per row above it in the same tree', () => {
  const rookie = hero(10, {});
  const four = planFor(rookie, [...times(4, POWER), ...times(5, FOCUS)]);
  const refused = refusal(rookie, four, STRIKE);
  assert.ok(refused?.reason === 'row');
  assert.equal(refused.points, 5);
  assert.equal(refused.tree.name, 'Arms');
  assert.equal(refusal(rookie, planFor(rookie, times(5, POWER)), STRIKE), null);
});

test('a talent waits for its prerequisite at maximum rank', () => {
  const rookie = hero(10, {});
  const ten = [...times(5, POWER), ...times(5, GUARD), STRIKE];
  const refused = refusal(rookie, planFor(rookie, ten), MASTERY);
  assert.ok(refused?.reason === 'requires');
  assert.deepEqual(refused.talents.map(({ name }) => name), ['Strike']);
  assert.equal(refusal(rookie, planFor(rookie, [...ten, STRIKE]), MASTERY), null);
});

test('ranks stop at their maximum and points at level 60', () => {
  const rookie = hero(10, {});
  assert.equal(refusal(rookie, planFor(rookie, times(5, POWER)), POWER)?.reason, 'max');
  const full = planFor(rookie, [
    ...Array.from({ length: 10 }, (_, index) => times(5, 30 + index)).flat(), POWER,
  ]);
  const view = planView(full, trees, rookie);
  assert.equal(view.points.total, 51);
  assert.equal(view.steps.at(-1)?.level, 60);
  assert.equal(view.nextLevel, null);
  assert.equal(refusal(rookie, full, GUARD)?.reason, 'points');
});

test('current talents count as spent, without a level, and stay in the plan', () => {
  const veteran = hero(16, { [POWER]: 5 });
  const plan = planFor(veteran, [STRIKE, GUARD, STRIKE]);
  const view = planView(plan, trees, veteran);
  assert.equal(view.known.total, 5);
  assert.deepEqual(listed(veteran, plan), [
    '15 Strike 1 now', '16 Guard 1 now', '17 Strike 2 later',
  ]);
  assert.equal(lastRemovable(view, find(POWER).node), undefined);
  assert.equal(lastRemovable(view)?.level, 17);
});

test('a plan can ignore the current talents to prepare a reset', () => {
  const veteran = hero(14, { [POWER]: 5 });
  const plan = planFor(veteran, [GUARD, FOCUS], 'empty');
  assert.equal(planView(plan, trees, veteran).status, 'respec');
  assert.deepEqual(listed(veteran, plan), ['10 Guard 1 now', '11 Focus 1 now']);
  assert.equal(planView(plan, trees, hero(14, {})).status, 'ready');
});

test('removing a point moves the later ones one level earlier', () => {
  const rookie = hero(9, {});
  const change = removal(rookie, planFor(rookie, [POWER, FOCUS, POWER, GUARD]), 0);
  assert.ok('plan' in change);
  assert.deepEqual(listed(rookie, change.plan), [
    '10 Focus 1 next', '11 Power 1 later', '12 Guard 1 later',
  ]);
});

test('a point that a later one needs stays, and the later one is named', () => {
  const rookie = hero(10, {});
  const lateSupport = planFor(rookie, [...times(5, POWER), STRIKE, GUARD]);
  const refused = removal(rookie, lateSupport, 0);
  assert.ok('refusal' in refused && refused.refusal.reason === 'needed');
  assert.equal(refused.refusal.step.node.name, 'Strike');
  assert.equal(refused.refusal.step.level, 15);
  assert.match(
    messageText(en, { kind: 'refused', node: find(POWER).node, refusal: refused.refusal }),
    /^Power: Strike, at level 15, depends on this point/,
  );

  const earlySupport = planFor(rookie, [...times(5, POWER), GUARD, STRIKE]);
  assert.ok('plan' in removal(rookie, earlySupport, 0));

  const chain = planFor(rookie, [
    ...times(5, POWER), ...times(5, GUARD), STRIKE, STRIKE, MASTERY,
  ]);
  const prerequisite = removal(rookie, chain, 10);
  assert.ok('refusal' in prerequisite && prerequisite.refusal.reason === 'needed');
  assert.equal(prerequisite.refusal.step.node.name, 'Mastery');
});

const moving = (
  character: Character, plan: TalentPlan, position: number, direction: MoveDirection,
) => {
  const view = planView(plan, trees, character);
  return movePoint(view, view.steps[position], direction);
};

test('a planned point moves past the closest different talent', () => {
  const rookie = hero(9, {});
  const plan = planFor(rookie, [POWER, FOCUS, FOCUS, GUARD]);
  const later = moving(rookie, plan, 0, 'later');
  assert.ok(later && 'plan' in later);
  assert.deepEqual(listed(rookie, later.plan), [
    '10 Focus 1 next', '11 Power 1 later', '12 Focus 2 later', '13 Guard 1 later',
  ]);
  assert.deepEqual([later.level, later.position], [11, 1]);

  const earlier = moving(rookie, plan, 2, 'earlier');
  assert.ok(earlier && 'plan' in earlier);
  assert.deepEqual(earlier.plan.order, [FOCUS, POWER, FOCUS, GUARD]);
  assert.deepEqual([earlier.level, earlier.position], [10, 0]);

  const view = planView(plan, trees, rookie);
  assert.deepEqual(
    view.steps.map((step) => [canMove(view, step, 'earlier'), canMove(view, step, 'later')]),
    [[false, true], [true, true], [true, true], [true, false]],
  );
});

test('a move the game would not allow is refused with the reason', () => {
  const rookie = hero(9, {});
  const plan = planFor(rookie, [...times(5, POWER), STRIKE, FOCUS]);
  const early = moving(rookie, plan, 5, 'earlier');
  assert.ok(early && 'refusal' in early && early.refusal.reason === 'row');
  const late = moving(rookie, plan, 4, 'later');
  assert.ok(late && 'refusal' in late && late.refusal.reason === 'order');
  assert.equal(
    messageText(en, { kind: 'refused', node: find(POWER).node, refusal: late.refusal }),
    'Power: Strike, at level 15, needs this point before it.',
  );
  const chain = planFor(rookie, [
    ...times(5, POWER), ...times(5, GUARD), STRIKE, STRIKE, MASTERY,
  ]);
  const mastery = moving(rookie, chain, 12, 'earlier');
  assert.ok(mastery && 'refusal' in mastery && mastery.refusal.reason === 'requires');
});

test('points already learned keep their place when the others move', () => {
  const plan = planFor(hero(10, {}), [GUARD, POWER, FOCUS, POWER]);
  const grown = hero(11, { [POWER]: 1 });
  assert.deepEqual(listed(grown, plan), [
    'null Power 1 learned', '11 Guard 1 now', '12 Focus 1 later', '13 Power 2 later',
  ]);
  assert.equal(moving(grown, plan, 0, 'later'), null);
  const change = moving(grown, plan, 3, 'earlier');
  assert.ok(change && 'plan' in change);
  assert.deepEqual(
    planView(change.plan, trees, grown).steps.map(({ node: { name }, rank }) => `${name} ${rank}`),
    ['Power 1', 'Guard 1', 'Power 2', 'Focus 1'],
  );
});

test('every move of a plan leaves it legal, with the same points', () => {
  for (const [character, ids] of [
    [hero(9, {}), [...times(5, POWER), STRIKE, FOCUS, ...times(5, GUARD), STRIKE, MASTERY]],
    [hero(17, { [POWER]: 5, [GUARD]: 1 }), [STRIKE, ...times(4, GUARD), FOCUS, STRIKE, MASTERY]],
  ] as [Character, number[]][]) {
    const seen = new Set<string>();
    const queue = [planFor(character, ids)];
    for (let plan = queue.pop(); plan && seen.size < 400; plan = queue.pop()) {
      const view = planView(plan, trees, character);
      assert.deepEqual([view.status, view.unfit], ['ready', []]);
      assert.deepEqual([...plan.order].sort(), [...ids].sort());
      for (const step of view.steps)
        for (const direction of ['earlier', 'later'] as const) {
          const change = movePoint(view, step, direction);
          if (!change || 'refusal' in change || seen.has(change.plan.order.join())) continue;
          const landed = planView(change.plan, trees, character).steps[change.position];
          assert.deepEqual([landed.node.id, landed.level], [step.node.id, change.level]);
          seen.add(change.plan.order.join());
          queue.push(change.plan);
        }
    }
    assert.ok(seen.size > 20);
  }
});

test('planned points already learned stop being pending', () => {
  const before = hero(14, { [POWER]: 5 });
  const plan = planFor(before, [STRIKE, GUARD, STRIKE]);
  const after = hero(15, { [POWER]: 5, [STRIKE]: 1 });
  assert.equal(planView(plan, trees, after).status, 'ready');
  assert.deepEqual(listed(after, plan), [
    '15 Strike 1 learned', '16 Guard 1 next', '17 Strike 2 later',
  ]);
  const view = planView(plan, trees, after);
  assert.equal(isRemovable(view, view.steps[0]), false);
});

test('points learned in another order lose their level and the rest move up', () => {
  const before = hero(14, { [POWER]: 5 });
  const plan = planFor(before, [STRIKE, GUARD, STRIKE]);
  assert.deepEqual(listed(hero(15, { [POWER]: 5, [GUARD]: 1 }), plan), [
    'null Guard 1 learned', '16 Strike 1 next', '17 Strike 2 later',
  ]);
});

test('a talent outside the plan is reported, and updating keeps what still fits', () => {
  const before = hero(14, { [POWER]: 5 });
  const plan = planFor(before, [STRIKE, STRIKE]);
  const after = hero(16, { [POWER]: 5, [STRIKE]: 1, [FOCUS]: 1 });
  const view = planView(plan, trees, after);
  assert.equal(view.status, 'changed');
  assert.deepEqual(
    view.differences.map(({ node: { name }, learned, planned }) => [name, learned, planned]),
    [['Focus', 1, 0]],
  );
  assert.equal(view.steps.length, 2);
  const fitted = fitPlan(view, trees, after);
  assert.equal(fitted.dropped, 0);
  assert.equal(planView(fitted.plan, trees, after).status, 'ready');
  assert.deepEqual(listed(after, fitted.plan), ['17 Strike 2 next']);
});

test('after a reset, updating reports the points that no longer fit', () => {
  const before = hero(14, { [POWER]: 5 });
  const after = hero(14, {});
  const view = planView(planFor(before, [STRIKE, GUARD]), trees, after);
  assert.equal(view.status, 'changed');
  const { plan, dropped } = fitPlan(view, trees, after);
  assert.equal(dropped, 1);
  assert.deepEqual(plan.order, [GUARD]);
});

test('a plan saved for trees that changed keeps the points it can place', () => {
  const rookie = hero(10, {});
  const plan = { ...newPlan('current', null), order: [POWER, 999, STRIKE] };
  const view = planView(plan, trees, rookie);
  assert.equal(view.status, 'changed');
  assert.deepEqual(view.unfit, [1, 2]);
  assert.deepEqual(view.steps.map(({ node: { name } }) => name), ['Power']);
  assert.deepEqual(fitPlan(view, trees, rookie).plan.order, [POWER]);
});

test('without talents from Blizzard a saved plan stays readable and marks nothing', () => {
  const plan = planFor(hero(14, { [POWER]: 5 }), [STRIKE]);
  const unknown = hero(16, null);
  const view = planView(plan, trees, unknown);
  assert.equal(view.status, 'unknown');
  assert.deepEqual(listed(unknown, plan), ['15 Strike 1 later']);
  assert.equal(newPlan('current', currentPoints(unknown, trees)).start, 'empty');
});

function withStorage(run: (stored: Map<string, string>) => void) {
  const stored = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    },
  });
  try {
    run(stored);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
}

const KEY = 'forever-armory.talent-plans.v1';
type Owner = Pick<Character, 'region' | 'slug'>;
const readTalentPlan = (owner: Owner) =>
  readTalentPlansOf(owner).find(({ id }) => id === '')?.plan ?? null;
const writeTalentPlan = (owner: Owner, plan: TalentPlan | null) => writePlanAt(owner, '', plan);
const page = (
  character: Character,
  initialMode: TalentMode = 'plan',
  shared: TalentPlan | null = null,
  followedPlan = '',
) =>
  renderToStaticMarkup(
    <TalentTrees
      character={character} trees={trees} initialMode={initialMode}
      plans={readTalentPlansOf(character)} followedPlan={followedPlan}
      onPlan={() => undefined} onFollow={() => undefined}
      shared={shared} onSharedClosed={() => undefined}
    />,
  );

test('each character keeps its own plan until it is cleared', () =>
  withStorage(() => {
    const mine = hero(12, {});
    const other = { region: 'eu', slug: 'other-hero' } as const;
    const plan = planFor(mine, [POWER, FOCUS]);
    writeTalentPlan(mine, plan);
    writeTalentPlan(other, planFor(mine, [GUARD]));
    assert.deepEqual(readTalentPlan(mine), plan);
    writeTalentPlan(mine, null);
    assert.equal(readTalentPlan(mine), null);
    assert.deepEqual(readTalentPlan(other)?.order, [GUARD]);
  }));

test('corrupt stored plans are ignored and the page still renders', () =>
  withStorage((stored) => {
    const mine = hero(12, {});
    const valid = planFor(mine, [POWER]);
    const broken: unknown[] = [
      null, 7, [], {}, { ...valid, start: 'later' }, { ...valid, base: null },
      { ...valid, base: { ranks: { 11: 'five' }, trees: {}, total: 5 } },
      { ...valid, order: 'Power' }, { ...valid, order: [] }, { ...valid, order: [1.5] },
      { ...valid, order: times(52, POWER) },
      { ...valid, start: 'empty', base: { ranks: { 11: 5 }, trees: {}, total: 5 } },
    ];
    for (const entry of broken) {
      stored.set(KEY, JSON.stringify({ 'us|test-hero': entry }));
      assert.equal(readTalentPlan(mine), null);
    }
    for (const raw of ['{', '[]', 'null', '"text"']) {
      stored.set(KEY, raw);
      assert.equal(readTalentPlan(mine), null);
      assert.match(page(mine), /Choose a talent in the trees for level 10/);
    }
    writeTalentPlan(mine, valid);
    assert.deepEqual(readTalentPlan(mine), valid);
  }));

test('the tab opens on the current talents, without planning controls', () =>
  withStorage(() => {
    const veteran = hero(16, { [POWER]: 5 });
    writeTalentPlan(veteran, planFor(veteran, [STRIKE]));
    const html = page(veteran, 'current');
    assert.match(html, /aria-pressed="true"[^>]*>Current talents/);
    assert.match(html, /aria-label="Strike, Rank 0 of 2"/);
    assert.doesNotMatch(html, /Order by level|node-remove|is-planned/);
  }));

test('the plan lists each level and sets planned points apart in the trees', () =>
  withStorage(() => {
    const veteran = hero(15, { [POWER]: 5 });
    writeTalentPlan(veteran, planFor(veteran, [STRIKE, GUARD]));
    const html = page(veteran);
    assert.match(html, /aria-label="Strike, Rank 1 of 2, Planned for level 15"/);
    assert.match(html, /aria-label="Remove a point from Strike"/);
    assert.doesNotMatch(html, /aria-label="Remove a point from Power"/);
    assert.match(html, /aria-label="Take Strike from level 15 later"/);
    assert.match(html, /disabled=""[^>]*aria-label="Take Strike from level 15 earlier"/);
    assert.match(html, /aria-current="step"[\s\S]*?Level 15[\s\S]*?Strike[\s\S]*?rank 1\/2[\s\S]*?Take it now/);
    assert.match(html, /5 points were already spent/);
    assert.match(html, /7 of 51 points/);
  }));

test('the page says when the talents and the plan no longer match', () =>
  withStorage(() => {
    writeTalentPlan(hero(14, {}), planFor(hero(14, { [POWER]: 5 }), [STRIKE]));
    const html = page(hero(15, { [POWER]: 5, [FOCUS]: 1 }));
    assert.match(html, /Your talents no longer match this plan/);
    assert.match(html, /Focus<\/span>: you have rank 1, the plan has rank 0/);
    assert.match(html, /Update the plan/);
    assert.doesNotMatch(html, /node-remove/);
  }));

test('an unknown balance is disclosed', () =>
  withStorage(() => {
    assert.match(page(hero(12, { [POWER]: 5 })), /levels of this plan are an estimate/);
    assert.match(page(hero(12, null)), /did not return your talents\. You can read and change the plan/);
  }));

test('the first point does not change what is above the trees', () => {
  const intro = (character: Character, start: PlanStart, order: number[]) => {
    const current = currentPoints(character, trees);
    const view = planView({ ...newPlan(start, current), order }, trees, character);
    return renderToStaticMarkup(
      <PlanIntro
        planner={{ view, current, chooseStart: () => {}, fit: () => {} }}
        character={character}
      />,
    );
  };
  const veteran = hero(20, { [POWER]: 5, [GUARD]: 3 });
  assert.match(intro(veteran, 'current', []), /Start the plan from/);
  assert.match(intro(veteran, 'empty', []), /reset your talents/);
  for (const [character, start] of [
    [veteran, 'current'], [veteran, 'empty'], [hero(12, {}), 'current'], [hero(12, null), 'empty'],
  ] as const)
    assert.equal(intro(character, start, []), intro(character, start, [FOCUS]));
});

test('changing where the plan starts clears it and offers it back', () => {
  const veteran = hero(16, { [POWER]: 5 });
  const saved = planFor(veteran, [STRIKE]);
  function Chosen({ start }: { start: PlanStart }) {
    const [plan, setPlan] = useState<TalentPlan | null>(saved);
    const planner = useTalentPlan(veteran, trees, { id: '', plan }, (_, next) => setPlan(next));
    const [asked, setAsked] = useState(false);
    if (!asked) {
      setAsked(true);
      planner.chooseStart(start);
    }
    const { view, canRestore } = planner;
    return `${view.plan.start} ${view.plan.order.length} ${canRestore}`;
  }
  assert.equal(renderToStaticMarkup(<Chosen start="current" />), 'current 1 false');
  assert.equal(renderToStaticMarkup(<Chosen start="empty" />), 'empty 0 true');
});

const upcoming = (character: Character, plan: TalentPlan) => {
  const next = nextTalents(plan, trees, character);
  if (next?.status !== 'ready') return next?.status ?? null;
  const names = (steps: PlanStep[]) =>
    steps.map(({ level, node: { name }, rank }) => `${level} ${name} ${rank}`);
  return { now: names(next.now), later: names(next.later), unplanned: next.unplanned };
};

test('the next talents are the planned points the character has not taken', () => {
  const plan = planFor(hero(14, { [POWER]: 5 }), [STRIKE, STRIKE, GUARD]);
  assert.deepEqual(upcoming(hero(14, { [POWER]: 5 }), plan), {
    now: [], later: ['15 Strike 1', '16 Strike 2', '17 Guard 1'], unplanned: 0,
  });
  assert.deepEqual(upcoming(hero(16, { [POWER]: 5, [STRIKE]: 1 }), plan), {
    now: ['16 Strike 2'], later: ['17 Guard 1'], unplanned: 0,
  });
  assert.deepEqual(upcoming(hero(19, { [POWER]: 5 }), plan), {
    now: ['15 Strike 1', '16 Strike 2', '17 Guard 1'], later: [], unplanned: 2,
  });
  assert.equal(upcoming(hero(17, { [POWER]: 5, [STRIKE]: 2, [GUARD]: 1 }), plan), null);
});

test('no next talent is named when the plan cannot be followed as it is', () => {
  const veteran = hero(15, { [POWER]: 5 });
  assert.equal(upcoming(hero(16, { [POWER]: 5, [FOCUS]: 1 }), planFor(veteran, [STRIKE])), 'changed');
  assert.equal(upcoming(veteran, planFor(veteran, [FOCUS], 'empty')), 'respec');
  assert.equal(upcoming(hero(15, null), planFor(veteran, [STRIKE])), null);
  assert.equal(upcoming(hero(12, { [POWER]: 5 }), planFor(veteran, [STRIKE])), null);
  assert.equal(nextTalents(planFor(veteran, [STRIKE]), [], veteran), null);
});

const talentsAction: GuideAction = {
  title: 'Spend 3 talent points', category: 'talents', priority: 'high', reason: 'Points left.',
  nextStep: 'Open the Talents tab.', trainer: null, location: null, evidence: 'character-data',
  sourceIds: [], computed: true,
};

test('the talents step names the planned talents that can be taken now', () => {
  const veteran = hero(17, { [POWER]: 5 });
  const next = nextTalents(planFor(veteran, [STRIKE, STRIKE]), trees, veteran);
  const step = withPlannedTalents(talentsAction, next, en);
  assert.deepEqual(
    step.groups?.[0].entries.map(({ label, name, detail }) => [label, name, detail]),
    [['Level 15', 'Strike', 'rank 1/2 · Arms'], ['Level 16', 'Strike', 'rank 2/2 · Arms']],
  );
  assert.match(step.nextStep, /^Level 15: Strike, rank 1\/2\. Level 16: Strike, rank 2\/2\./);
  assert.match(step.note!, /1 more point that your plan does not cover/);
  assert.match(withPlannedTalents(talentsAction, next, es).nextStep, /^Nivel 15: Strike, rango 1\/2\./);

  const rested = hero(21, { [POWER]: 5 });
  const many = nextTalents(planFor(rested, [...times(5, GUARD), ...times(4, FOCUS)]), trees, rested);
  const long = withPlannedTalents(talentsAction, many, en);
  assert.equal(long.groups?.[0].entries.length, 6);
  assert.match(long.note!, /^These are the first 6 of the 7 you can take now\./);
  assert.match(
    withPlannedTalents(talentsAction, many, es).note!,
    /^Aquí ves los 6 primeros de los 7 que puedes tomar ahora\./,
  );

  const waiting = hero(14, { [POWER]: 5 });
  for (const [action, talents] of [
    [talentsAction, null],
    [talentsAction, { status: 'changed' }],
    [talentsAction, nextTalents(planFor(waiting, [STRIKE]), trees, waiting)],
    [{ ...talentsAction, category: 'gear' }, next],
    [{ ...talentsAction, computed: false }, next],
  ] as [GuideAction, NextTalents | null][])
    assert.equal(withPlannedTalents(action, talents, en), action);
});

test('the character and guide tabs show the next talent of the plan', () => {
  const veteran = hero(15, { [POWER]: 5 });
  const ready = nextTalents(planFor(veteran, [STRIKE, ...times(5, GUARD), FOCUS]), trees, veteran)!;
  assert.match(
    renderToStaticMarkup(<NextTalent talents={ready} />),
    /Take it now · Level 15[\s\S]*Strike[\s\S]*rank 1\/2/,
  );
  const panel = renderToStaticMarkup(<NextTalentsPanel talents={ready} character={veteran} />);
  assert.equal(panel.match(/<h3>/g)?.length, 6);
  assert.match(panel, /These are the next 6 of 7\./);
  assert.match(panel, /<h3>Level 15 · Take it now<\/h3>[\s\S]*<h3>Level 16<\/h3>/);
  assert.equal(es.talents.next.shown(6, 8), 'Aquí ves los 6 siguientes de 8.');
  const short = nextTalents(planFor(veteran, [STRIKE]), trees, veteran)!;
  assert.doesNotMatch(
    renderToStaticMarkup(<NextTalentsPanel talents={short} character={veteran} />), /These are/,
  );
  for (const status of ['changed', 'respec'] as const) {
    assert.match(renderToStaticMarkup(<NextTalent talents={{ status }} />), /talent plan/);
    assert.doesNotMatch(
      renderToStaticMarkup(<NextTalentsPanel talents={{ status }} character={veteran} />), /<h3>/,
    );
  }
});

test('a shared plan is shown read-only until it is saved', () =>
  withStorage(() => {
    const rookie = hero(11, {});
    const shared = planFor(rookie, [POWER, FOCUS]);
    const html = page(rookie, 'current', shared);
    assert.ok(html.includes(en.talents.plan.shared.title('Test Hero')));
    assert.match(html, /aria-pressed="true"[^>]*>(?:<svg.*?<\/svg>)? ?Shared plan/);
    assert.match(html, /plan-row is-now/);
    assert.doesNotMatch(html, /Share the plan|is-available/);
    assert.doesNotMatch(html, /node-remove|plan-row-actions|class="plan-bar"|is added to/);

    writeTalentPlan(rookie, planFor(rookie, [GUARD]));
    assert.ok(page(rookie, 'current', shared).includes(en.talents.plan.shared.added));

    writeTalentPlan(rookie, shared);
    const own = page(rookie, 'current', shared);
    assert.doesNotMatch(own, /Shared plan/);
    assert.match(own, /class="plan-bar"/);
    assert.match(own, /Share the plan/);

    writeTalentPlan(rookie, null);
    const outdated = page(hero(11, { [GUARD]: 2 }), 'current', planFor(rookie, [POWER]));
    assert.ok(outdated.includes(en.talents.plan.shared.changed));
  }));

test('several plans show which one is open and which one is followed', () =>
  withStorage(() => {
    const rookie = hero(11, {});
    const text = en.talents.plan.picker;
    writeTalentPlan(rookie, planFor(rookie, [GUARD]));
    const single = page(rookie);
    assert.ok(single.includes(text.create));
    assert.doesNotMatch(single, /plan-follow|Plan 1/);

    writePlanAt(rookie, 'b', { ...planFor(rookie, [POWER, FOCUS]), name: 'PvP' });
    const first = page(rookie);
    assert.match(first, /aria-pressed="true"[^>]*>(?:<svg.*?<\/svg>)?Plan 1<span[^>]*>, the one you follow/);
    assert.ok(first.includes(text.follows));
    assert.doesNotMatch(first, new RegExp(text.follow + '<'));
    const second = page(rookie, 'plan', null, 'b');
    assert.match(second, /aria-pressed="true"[^>]*>(?:<svg.*?<\/svg>)?PvP<span/);
    assert.match(second, /2 of 51 points/);

    const opened = page(rookie, 'current', planFor(rookie, [POWER, FOCUS]));
    assert.doesNotMatch(opened, /Shared plan/);
    assert.ok(opened.includes(text.followsOther('Plan 1')));
    assert.match(opened, new RegExp(text.follow + '<'));

    for (const id of ['c', 'd', 'e']) writePlanAt(rookie, id, { ...planFor(rookie, [GUARD]), name: id });
    assert.ok(page(rookie).includes(text.full(MAX_PLANS)));
    const refused = page(rookie, 'current', planFor(rookie, times(3, POWER)));
    assert.ok(refused.includes(en.talents.plan.shared.full(MAX_PLANS)));
    assert.match(refused, /button primary" disabled=""/);
  }));

test('names stay free of repeats and a missing followed plan gives way to the first', () => {
  const plan = planFor(hero(11, {}), [POWER]);
  const entries = [{ id: '', plan }, { id: 'b', plan: { ...plan, name: 'PvP' } }];
  assert.equal(freeName([]), 'Plan 1');
  assert.equal(freeName(entries), 'Plan 2');
  assert.equal(freeName([entries[1]]), 'Plan 1');
  assert.equal(freeName(entries, 'PvP'), 'PvP 2');
  assert.equal(followedEntry(entries, 'b'), entries[1]);
  assert.equal(followedEntry(entries, 'gone'), entries[0]);
  assert.equal(followedEntry([], 'b'), null);
  const panel = (planName?: string) =>
    renderToStaticMarkup(
      <NextTalentsPanel
        talents={{ ...nextTalents(plan, trees, hero(11, {}))!, planName }}
        character={hero(11, {})}
      />,
    );
  assert.ok(panel('PvP').includes(en.talents.next.introNamed('PvP')));
  assert.ok(panel().includes(en.talents.next.intro));
});

test('saving, clearing and restoring keep each plan and its name apart', () => {
  const rookie = hero(11, {});
  const mine = { ...planFor(rookie, [GUARD]), name: 'Mine' };
  const shared = planFor(rookie, [POWER, FOCUS]);
  const saves: [string, TalentPlan | null][] = [];
  const messages: (string | undefined)[] = [];
  function Edit() {
    const [plans, setPlans] = useState<Record<string, TalentPlan | null>>({ a: mine });
    const [id, setId] = useState('a');
    const [step, setStep] = useState(0);
    const planner = useTalentPlan(rookie, trees, { id, name: 'Mine', plan: plans[id] ?? null }, (at, next) => {
      saves.push([at, next]);
      setPlans({ ...plans, [at]: next });
      setId(at);
    });
    messages.push(planner.message?.kind);
    if (step === 0) planner.clear();
    if (step === 1) planner.restore();
    if (step === 2) planner.adopt('b', shared);
    if (step === 3) setId('a');
    if (step < 4) setStep(step + 1);
    return null;
  }
  renderToStaticMarkup(<Edit />);
  assert.deepEqual(saves, [['a', null], ['a', mine], ['b', shared]]);
  assert.deepEqual(messages, [undefined, 'cleared', 'restored', 'adopted', undefined]);
});

test('a refused change explains itself in the row of the talent', () => {
  const rookie = hero(9, {});
  const saved = planFor(rookie, [...times(5, POWER), STRIKE, FOCUS]);
  function Attempt({ change }: { change: (planner: TalentPlanner) => void }) {
    const [plan, setPlan] = useState<TalentPlan | null>(saved);
    const planner = useTalentPlan(rookie, trees, { id: '', plan }, (_, next) => setPlan(next));
    const [asked, setAsked] = useState(false);
    if (!asked) {
      setAsked(true);
      change(planner);
    }
    return <PlanOrder planner={planner} />;
  }
  const refusals = (change: (planner: TalentPlanner) => void) =>
    renderToStaticMarkup(<Attempt change={change} />)
      .split('<li')
      .flatMap((row, position) => {
        const reason = /plan-refusal">([^<]*)/.exec(row)?.[1];
        return reason ? [[position - 1, reason]] : [];
      });
  assert.deepEqual(refusals(({ move, view }) => move(view.steps[5], 'earlier')), [
    [5, en.talents.rowGate(5, 'Arms')],
  ]);
  assert.deepEqual(refusals(({ move, view }) => move(view.steps[4], 'later')), [
    [4, 'Strike, at level 15, needs this point before it.'],
  ]);
  assert.deepEqual(refusals(({ remove, view }) => remove(view.steps[0])), [
    [0, 'Strike, at level 15, depends on this point. Remove that one first.'],
  ]);
  assert.deepEqual(refusals(({ move, view }) => move(view.steps[6], 'earlier')), []);
  assert.deepEqual(refusals(({ add }) => add(find(MASTERY).tree, find(MASTERY).node)), []);
});

test('one point is singular in both languages', () => {
  assert.equal(en.talents.points(1), '1 point');
  assert.equal(es.talents.points(1), '1 punto');
  assert.equal(es.talents.points(0), '0 puntos');
});

test('plan texts exist in both languages', () => {
  const added = { kind: 'added', node: find(STRIKE).node, rank: 2, level: 27 } as const;
  assert.equal(messageText(en, added), 'Level 27: Strike, rank 2/2.');
  assert.equal(messageText(es, added), 'Nivel 27: Strike, rango 2/2.');
  const moved = { kind: 'moved', node: find(STRIKE).node, level: 27 } as const;
  assert.equal(messageText(en, moved), 'You moved Strike to level 27.');
  assert.equal(messageText(es, moved), 'Moviste Strike al nivel 27.');
});
