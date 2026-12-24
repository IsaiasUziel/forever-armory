import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { computedSteps, talentsComplete } from '../shared/computed-steps';
import { attunementProgress } from '../shared/endgame';
import type { Character, EquipmentItem, GuideAction, GuideRequest, Specialization } from '../shared/types';
import { PlanView } from '../src/components/PlanView';
import { buildGuideContext, normalizeGuide } from './guide';

const GEAR = [
  'HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET',
  'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2', 'MAIN_HAND', 'OFF_HAND',
];
const gear = (change: (slot: string) => Partial<EquipmentItem> = () => ({})) =>
  GEAR.map((slot) => ({
    slot, name: `${slot} item`, quality: 'RARE', enchantments: ['Enchanted'], ...change(slot),
  })) as unknown as EquipmentItem[];

const build = (extra: Partial<Specialization> = {}): Specialization => ({
  name: 'Holy', spentPoints: 48, totalPoints: 51, unspentPoints: 3, talents: [],
  branches: [
    { name: 'Holy', spentPoints: 31, talents: [] },
    { name: 'Protection', spentPoints: 0, talents: [] },
    { name: 'Retribution', spentPoints: 17, talents: [] },
  ],
  ...extra,
});

const hero = (extra: Partial<Character> = {}): Character => ({
  id: 1, slug: 'test-hero', name: 'Test', surname: 'Hero',
  region: 'us', level: 60, race: 'Undead', raceId: 5, class: 'Paladin', classId: 2,
  gender: 'MALE', faction: 'Horde', ruleset: 'Normal', averageItemLevel: null,
  equipment: gear((slot) => ({
    enchantments: [],
    ...(slot === 'CHEST' ? { quality: 'UNCOMMON' } : {}),
  })),
  stats: [], professions: [], questsInProgress: [], specialization: null,
  endgame: {
    reputations: null, pvp: null,
    attunement: attunementProgress('Horde', [], ["Warlord's Command"]),
  },
  media: {}, appearance: {}, source: 'blizzard',
  fetchedAt: '2026-12-23T00:00:00.000Z', warnings: [], ...extra,
});

const written = (extra: Partial<GuideAction> & { computedStepId?: string | null }) => ({
  title: 'Something else', category: 'gear', priority: 'medium', reason: 'AI reason',
  nextStep: 'AI step', trainer: null, location: null, evidence: 'character-data',
  sourceIds: [], computedStepId: null, ...extra,
});
const plan = (actions: unknown[], missingInformation: string[] = []) => {
  const character = hero();
  return normalizeGuide(
    { summary: 'Summary', actions, missingInformation },
    'model', character, '', 'es', computedSteps(character, 'raids', 'es'),
  );
};
const ids = (character: Character, goal: GuideRequest['goal'] = 'raids') =>
  computedSteps(character, goal, 'en').map(({ id }) => id);

test('raid steps cover gear, the next attunement quest, and the smallest raid', () => {
  const steps = computedSteps(hero(), 'raids', 'es');
  assert.deepEqual(steps.map(({ id }) => id), ['enchant', 'upgrade', 'attunement', 'first-raid']);
  const [enchant, upgrade, attunement, raid] = steps.map(({ action }) => action);
  assert.equal(enchant.title, 'Encanta 5 piezas de equipo');
  assert.match(enchant.nextStep, /^Sin encantamiento: Espalda \(BACK item\)/);
  assert.match(enchant.nextStep, /Deja estas para cuando las reemplaces.*Pecho/);
  assert.equal(
    upgrade.nextStep,
    'Por debajo de calidad rara: Pecho (CHEST item). Compara los atributos antes de reemplazar una pieza.',
  );
  assert.match(attunement.nextStep, /Warlord's Command.*Lower Blackrock Spire/);
  assert.match(raid.title, /The Barrow Deeps/);
  assert.match(raid.nextStep, /10 jugadores.*cada martes a las 7:00 PST/);
});

test('steps are skipped when there is nothing to do or nothing is known', () => {
  assert.deepEqual(ids(hero({ level: 59 })), []);
  assert.deepEqual(ids(hero(), 'pvp'), ['enchant', 'upgrade']);
  assert.deepEqual(ids(hero({ equipment: gear() })), ['attunement', 'first-raid']);
  assert.deepEqual(ids(hero({ equipment: [], endgame: undefined })), ['first-raid']);
  const attunement = attunementProgress('Horde', ['Blood of the Black Dragon Champion'], []);
  assert.deepEqual(
    ids(hero({ equipment: gear(), endgame: { reputations: null, pvp: null, attunement } })),
    ['first-raid'],
  );
});

test('free talent points become a step for every goal', () => {
  const [step] = computedSteps(hero({ specialization: build() }), 'pvp', 'es');
  assert.equal(step.id, 'talents');
  assert.equal(step.action.title, 'Gasta 3 puntos de talento');
  assert.match(step.action.nextStep, /^Reparto actual: Holy 31, Retribution 17\. La pestaña Talentos/);
  assert.match(step.action.nextStep, /confírmalo en el juego/);
  const [single] = computedSteps(
    hero({ specialization: build({ unspentPoints: 1, branches: [] }) }), 'raids', 'en',
  );
  assert.equal(single.action.title, 'Spend 1 talent point');
  assert.match(single.action.nextStep, /^The Talents tab/);
});

test('there is no talent step when points are spent, unknown, or below the cap', () => {
  for (const extra of [
    { specialization: build({ unspentPoints: 0 }) },
    { specialization: build({ unspentPoints: null }) },
    { specialization: null },
    { specialization: build(), level: 59 },
  ])
    assert.ok(!ids(hero(extra)).includes('talents'));
});

test('only a known, fully spent build at the cap settles talents', () => {
  const settled = (extra: Partial<Character>) => talentsComplete(hero(extra));
  assert.equal(settled({ specialization: build({ unspentPoints: 0 }) }), true);
  assert.equal(settled({ specialization: build({ unspentPoints: 0 }), level: 59 }), false);
  assert.equal(settled({ specialization: build({ unspentPoints: null }) }), false);
  assert.equal(settled({ specialization: build() }), false);
  assert.equal(settled({ specialization: null }), false);
});

test('settled talents drop generic advice without leaving the plan empty', () => {
  const character = hero({ equipment: gear() });
  const review = (actions: unknown[], withoutTalents: boolean) =>
    normalizeGuide(
      { summary: 'Summary', actions, missingInformation: [] },
      'model', character, '', 'en', [], withoutTalents,
    ).actions.map(({ title }) => title);
  const talents = written({ title: 'Review your build', category: 'talents' });
  assert.deepEqual(review([talents, written({})], true), ['Something else']);
  assert.deepEqual(review([talents, written({})], false), ['Review your build', 'Something else']);
  assert.deepEqual(review([talents], true), ['Review your build']);
});

test('AI may order and explain computed steps but not change their facts', () => {
  const guide = plan([
    written({ computedStepId: 'first-raid', title: 'Molten Core', location: 'Elsewhere', priority: 'low' }),
    written({ computedStepId: 'enchant', title: 'Enchant 99', nextStep: 'Wrong', priority: 'medium' }),
    written({ computedStepId: 'attunement', nextStep: 'Wrong', priority: 'high', reason: 'Why' }),
    written({ computedStepId: 'upgrade', priority: 'medium' }),
  ]);
  assert.deepEqual(guide.actions.map(({ title }) => title), [
    "Avanza hacia Onyxia's Lair: Warlord's Command",
    'Encanta 5 piezas de equipo',
    'Mejora 1 espacio de equipo',
    'Prepara tu primera banda: The Barrow Deeps',
  ]);
  assert.equal(guide.actions[0].reason, 'Why');
  assert.ok(guide.actions.every((action) => action.computed));
  assert.ok(!JSON.stringify(guide).includes('Wrong'));
  assert.ok(!JSON.stringify(guide).includes('computedStepId'));
});

test('steps the AI skips are added and its own versions are dropped', () => {
  const guide = plan(
    [
      written({ title: 'Verificar y entrenar hechizos clave de sanación', category: 'training', priority: 'high' }),
      written({ title: 'Encantar o mejorar equipo sin encantamientos y piezas poco comunes' }),
      written({ title: 'Completar la cadena de misiones para la attunement de Onyxia', category: 'route' }),
      written({ title: 'Aprovechar tus profesiones de Minería e Ingeniería', priority: 'low' }),
      written({ computedStepId: 'enchant' }),
      written({ computedStepId: 'enchant', reason: 'Repeated' }),
    ],
    ['Ubicación actual del personaje.', 'Estado exacto de encantamientos y mejoras posibles en el equipo actual.'],
  );
  assert.equal(guide.actions.filter((action) => action.computed).length, 4);
  assert.deepEqual(
    guide.actions.filter((action) => !action.computed).map(({ title }) => title),
    [
      'Verificar y entrenar hechizos clave de sanación',
      'Aprovechar tus profesiones de Minería e Ingeniería',
    ],
  );
  assert.ok(!JSON.stringify(guide).includes('Repeated'));
  assert.deepEqual(guide.missingInformation, ['Ubicación actual del personaje.']);
});

test('the model receives computed steps only when there are some', () => {
  const request: GuideRequest = {
    character: { region: 'us', name: 'Test', surname: 'Hero' },
    goal: 'raids', spellRanks: [], location: '', budgetGold: null, question: '', language: 'en',
  };
  assert.equal(buildGuideContext(request, hero()).computedSteps?.length, 4);
  assert.ok(!('computedSteps' in buildGuideContext(request, hero({ level: 59 }))));
});

test('the plan marks which steps the app worked out', () => {
  const render = (actions: GuideAction[]) =>
    renderToStaticMarkup(
      <PlanView
        plan={{
          guide: { ...plan([written({})]), actions },
          goal: 'raids', language: 'en', level: 60, done: [], savedAt: 0,
        }}
        character={hero()}
        headingRef={{ current: null }}
        onChange={() => undefined}
      />,
    );
  const { actions } = plan([written({})]);
  assert.equal(render(actions).split('Worked out by the app').length - 1, 4);
  assert.ok(!render(actions.filter((action) => !action.computed)).includes('orks out'));
});
