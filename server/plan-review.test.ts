import assert from 'node:assert/strict';
import test from 'node:test';
import { computedSteps } from '../shared/computed-steps';
import type { Character, GuideAction } from '../shared/types';
import { reviewGuide } from './guide';
import { repeatsStep } from './plan-review';

const hero = {
  region: 'us', name: 'Test', surname: 'Hero', slug: 'test-hero', level: 25,
  class: 'Shaman', race: 'Dwarf', faction: 'Alliance', equipment: [], stats: [], professions: [],
  specialization: {
    name: 'Elemental Combat', spentPoints: 16, totalPoints: 16, unspentPoints: 0, talents: [],
    branches: [{ name: 'Elemental Combat', spentPoints: 16, talents: [] }],
  },
  questsInProgress: [
    { id: 91, name: "Solomon's Law", area: 'Redridge Mountains', experience: 1850 },
    { id: 128, name: 'Blackrock Bounty', area: 'Redridge Mountains', experience: 2000 },
    { id: 9_000_001, name: 'Trouble in Duskwood', area: 'Duskwood', experience: 500 },
  ],
  media: {}, warnings: [],
} as unknown as Character;

const tip = (extra: Partial<GuideAction>) => ({
  title: 'Haz las misiones de Duskwood', category: 'route', priority: 'high', reason: 'Dan experiencia.',
  nextStep: 'Ve a Duskwood.', trainer: null, location: null, evidence: 'character-data',
  sourceIds: [], ...extra,
});
const steps = computedSteps(hero, 'leveling', 'es');
const review = (reason: string, actions: unknown[], answersQuestion = false) =>
  reviewGuide(
    {
      summary: 'Resumen', missingInformation: [], actions,
      computedSteps: Object.fromEntries(steps.map(({ id }) => [id, { priority: 'medium', reason }])),
    },
    'model', hero, '', 'es', steps, false, [], [], answersQuestion,
  );
const titles = (actions: unknown[], answersQuestion?: boolean) =>
  review('Te conviene.', actions, answersQuestion)
    .guide.actions.filter(({ computed }) => !computed)
    .map(({ title }) => title);
const questReason = (reason: string, answersQuestion?: boolean) =>
  review(reason, [], answersQuestion).guide.actions.find(({ stepId }) => stepId === 'quests')!.reason;

test('a reason that lists the step again gives way to the one of the app', () => {
  const own = steps.find(({ id }) => id === 'quests')!.action.reason;
  const repeated = "Dan experiencia Blackrock Bounty y Solomon's Law.";
  assert.equal(questReason(repeated), own);
  assert.equal(questReason('Subes sin depender de un grupo.'), 'Subes sin depender de un grupo.');
  assert.equal(questReason('Blackrock Bounty paga más.'), 'Blackrock Bounty paga más.');
  assert.equal(questReason(repeated, true), repeated);
});

test('slots count as repeated only as whole words', () => {
  const action = {
    groups: [{ title: 'g', entries: [{ name: 'Robe', label: 'Pecho' }, { name: 'Ring', label: 'Pies' }] }],
  };
  assert.ok(repeatsStep('Mejora pecho y pies.', action));
  assert.ok(!repeatsStep('Un pechoso con piesito.', action));
  assert.ok(!repeatsStep('Cualquier motivo.', {}));
});

test('no tip sends the player to another zone before the chosen one', () => {
  for (const extra of [
    { nextStep: 'Termínalas antes de ir a Redridge.' },
    { reason: 'Hazlas primero.' },
    { nextStep: 'Finish them before anything else.' },
  ])
    assert.deepEqual(titles([tip(extra)]), []);
  const kept = review('Te conviene.', [tip({})]).guide.actions;
  assert.equal(kept.at(-1)!.title, 'Haz las misiones de Duskwood');
  assert.equal(kept.at(-1)!.priority, 'medium');
  assert.deepEqual(titles([tip({ reason: 'Hazlas primero.' })], true), ['Haz las misiones de Duskwood']);
});

test('tips about other subjects keep their order words', () => {
  const others = [
    tip({ title: 'Repara tu equipo', nextStep: 'Hazlo antes de salir.' }),
    tip({ title: 'Lleva pociones', category: 'gear', nextStep: 'Antes de ir a Duskwood.' }),
  ];
  assert.deepEqual(titles(others), ['Repara tu equipo', 'Lleva pociones']);
  const removed = review('Te conviene.', [tip({ reason: 'Hazlas primero.' }), ...others]);
  assert.equal(removed.quality.actionsDropped, 1);
});

const listedSpell = steps.find(({ id }) => id === 'training')!.action.groups![0].entries[0].name;

test('no tip explains how to get a spell the trainer step already lists', () => {
  const repeated = [
    tip({ title: `Completa la misión de clase para ${listedSpell}` }),
    tip({ title: `Aprende ${listedSpell}`, category: 'training' }),
    tip({ title: `Unlock ${listedSpell}` }),
  ];
  assert.deepEqual(titles(repeated), []);
  assert.equal(review('Te conviene.', repeated).quality.actionsDropped, 3);
  assert.equal(titles(repeated, true).includes(repeated[0].title), true);
});

test('tips that use a listed spell or teach another subject stay', () => {
  const others = [
    tip({ title: `Abre el combate con ${listedSpell}` }),
    tip({ title: 'Completa la misión de clase para Underwater Basket' }),
    tip({ title: `Mejora ${listedSpell} al subir de rango`, category: 'talents' }),
  ];
  assert.deepEqual(titles(others).sort(), others.map(({ title }) => title).sort());
});

test('dungeon names are corrected in every text of the plan', () => {
  const { guide } = reviewGuide(
    {
      summary: 'Ve a Wailing Cavernes.', missingInformation: ['Grupo para Wailing Cavernes'],
      actions: [
        tip({
          title: 'Entra en Wailing Cavernes', reason: 'Wailing Cavernes da experiencia.',
          nextStep: 'Busca grupo para Wailing Cavernes.', location: 'Wailing Cavernes',
        }),
      ],
    },
    'model', hero, '', 'es',
  );
  assert.ok(!JSON.stringify(guide).includes('Cavernes'));
  assert.equal(guide.actions[0].location, 'Wailing Caverns');
});
