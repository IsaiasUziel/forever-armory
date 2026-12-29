import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { computedSteps } from '../shared/computed-steps';
import type { Character, EquipmentItem, GuideAction, GuideRequest } from '../shared/types';
import { PlanView } from '../src/components/PlanView';
import {
  carryChoices,
  dismissStep,
  planChoices,
  restoreStep,
  togglePinned,
} from '../src/lib/plan-choices';
import { planProgress } from '../src/lib/plan-progress';
import type { SavedPlan } from '../src/lib/storage';
import { buildGuideContext, guideCacheKey, reviewGuide } from './guide';
import { guideRequestSchema } from './schemas';

const step = (title: string, stepId?: string): GuideAction => ({
  title, category: 'route', priority: 'medium', reason: 'Why', nextStep: 'Next',
  trainer: null, location: null, evidence: 'needs-verification', sourceIds: [],
  ...(stepId ? { computed: true, stepId } : {}),
});
const plan = (generatedAt: string, actions: GuideAction[], level = 25): SavedPlan => ({
  guide: {
    summary: 'Summary', missingInformation: [], source: 'openrouter', generatedAt, sources: [], actions,
  },
  goal: 'leveling', language: 'en', level, done: [], savedAt: 1,
});
const titles = ({ guide }: SavedPlan, indexes: number[] = []) =>
  indexes.map((index) => guide.actions[index].title);
const first = plan('one', [step('Train 3 ranks', 'training'), step('Sell the ore'), step('Visit the bank')]);
const second = plan('two', [step('Train 1 rank', 'training'), step('Fish in Loch Modan')], 27);

const worn = (slot: string): EquipmentItem => ({
  id: 1, slot, name: slot, slotName: slot, quality: 'EPIC', itemLevel: 66, stats: [],
  enchantments: [],
});
const hero: Character = {
  id: 1, slug: 'test-hero', name: 'Test', surname: 'Hero', region: 'us', level: 60,
  race: 'Undead', raceId: 5, class: 'Priest', classId: 5, gender: 'MALE', faction: 'Horde',
  ruleset: 'Normal', averageItemLevel: null, stats: [], specialization: null, professions: [],
  questsInProgress: [], media: {}, appearance: {}, source: 'blizzard', fetchedAt: '', warnings: [],
  equipment: ['CHEST', 'LEGS', 'FEET'].map(worn),
};
const request: GuideRequest = {
  character: { region: 'us', name: 'Test', surname: 'Hero' }, goal: 'raids', spellRanks: [],
  location: '', budgetGold: null, question: '', language: 'en',
};

test('a dismissed step leaves the plan and its progress until it is restored', () => {
  const pinned = togglePinned(first, 0);
  const dismissed = dismissStep(pinned, 0);
  assert.deepEqual(dismissed.pinned, []);
  assert.equal(planProgress(dismissed).total, 2);
  assert.equal(planProgress(dismissed).next?.title, 'Sell the ore');
  assert.equal(planProgress(restoreStep(dismissed, 0)).next?.title, 'Train 3 ranks');
});

test('pinned steps stay in the next plan, refreshed when the app worked them out again', () => {
  const next = carryChoices(togglePinned(togglePinned(first, 0), 1), second);
  assert.deepEqual(titles(next, next.pinned), ['Train 1 rank', 'Sell the ore']);
  assert.deepEqual(next.guide.actions.map(({ title }) => title), [
    'Train 1 rank', 'Fish in Loch Modan', 'Sell the ore',
  ]);
  assert.deepEqual(next.guide.actions[2].keptFrom, { level: 25, language: 'en' });
  const later = carryChoices(next, plan('three', [step('Other')], 30));
  assert.equal(later.guide.actions.at(-1)?.keptFrom?.level, 25);
});

test('finished pinned steps are not carried over', () => {
  const next = carryChoices({ ...togglePinned(first, 1), done: [1] }, second);
  assert.deepEqual(next.guide.actions, second.guide.actions);
});

test('dismissed steps stay dismissed in the next plan', () => {
  const next = carryChoices(dismissStep(dismissStep(first, 0), 2), second);
  assert.deepEqual(titles(next, next.dismissed), ['Train 1 rank', 'Visit the bank']);
  assert.deepEqual(planProgress(next).total, 1);
});

test('getting the same plan again keeps ticks and choices', () => {
  const current = { ...togglePinned(dismissStep(first, 0), 1), done: [2] };
  assert.deepEqual(carryChoices(current, { ...first, savedAt: 9 }), { ...current, savedAt: 9 });
});

test('the request tells tips and computed steps apart', () => {
  assert.deepEqual(planChoices(dismissStep(dismissStep(togglePinned(first, 1), 0), 2)), {
    pinnedTips: ['Sell the ore'], dismissedTips: ['Visit the bank'], dismissedSteps: ['training'],
  });
  assert.deepEqual(planChoices(null), { pinnedTips: [], dismissedTips: [], dismissedSteps: [] });
  const parsed = guideRequestSchema.parse(request);
  assert.deepEqual(parsed.dismissedSteps, []);
  assert.throws(() => guideRequestSchema.parse({ ...request, pinnedTips: Array(21).fill('x') }));
});

test('the server leaves dismissed subjects out of the plan', () => {
  const all = computedSteps(hero, 'raids', 'en');
  const enchant = all.filter(({ id }) => id === 'enchant');
  assert.equal(enchant.length, 1);
  const choice = { ...request, dismissedSteps: ['enchant'], pinnedTips: ['Sell the ore'] };
  const context = buildGuideContext(choice, hero);
  assert.ok(!context.computedSteps?.some(({ id }) => id === 'enchant'));
  assert.deepEqual(context.playerChoices, {
    pinned: ['Sell the ore'], dismissed: [enchant[0].action.title],
  });
  assert.ok(!('playerChoices' in buildGuideContext(request, hero)));
  assert.notEqual(guideCacheKey(choice, hero, 'm', 'visitor'), guideCacheKey(request, hero, 'm', 'visitor'));

  const { guide } = reviewGuide(
    {
      summary: 'Summary', missingInformation: ['Which enchantments are missing'],
      actions: [step('Enchant your boots'), step('sell the ore'), step('Repair your gear')],
    },
    'model', hero, '', 'en', [], false, enchant, ['Sell the ore'],
  );
  assert.deepEqual(guide.actions.map(({ title }) => title), ['Repair your gear']);
  assert.deepEqual(guide.missingInformation, []);
});

test('the plan shows what is pinned and what was dismissed', () => {
  const html = renderToStaticMarkup(
    <PlanView
      plan={carryChoices(dismissStep(togglePinned(first, 1), 2), second)}
      character={hero}
      talents={null}
      catalog={null}
      headingRef={{ current: null }}
      onChange={() => undefined}
    />,
  );
  assert.match(html, /0 of 3 done/);
  assert.match(html, /Pinned<\/span>/);
  assert.match(html, /Kept from your level 25 plan/);
  assert.match(html, /1 dismissed step.*Visit the bank.*Restore/);
  assert.doesNotMatch(html, /<h3>Visit the bank/);
});
