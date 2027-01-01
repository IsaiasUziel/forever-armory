import assert from 'node:assert/strict';
import test from 'node:test';
import { computedSteps } from '../shared/computed-steps';
import { goalId, MAX_GOALS } from '../shared/gear-goals';
import { GEAR_FILES, type GearCatalog, type GearItem, type GearSource } from '../shared/gear-upgrades';
import lootCatalog from '../shared/loot-catalog.json';
import type { QuestChains } from '../shared/quest-chains';
import type { Character, EquipmentItem, GuideAction, GuideRequest } from '../shared/types';
import { readGearCatalogs, readGearReferences } from './gear-catalogs';
import { buildGuideContext, guideCacheKey, reviewGuide } from './guide';
import { guideRequestSchema } from './schemas';

const SLOTS = [
  'HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET',
  'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2', 'MAIN_HAND', 'OFF_HAND', 'RANGED',
];
const worn = (slot: string, id: number): EquipmentItem => ({
  id, slot, slotName: slot, name: `Worn ${slot}`, quality: 'RARE', itemLevel: 25, stats: [],
  enchantments: [], details: { lines: [], requirements: [], spells: [] },
});
const without = (...slots: string[]) =>
  SLOTS.filter((slot) => !slots.includes(slot)).map((slot, index) => worn(slot, index + 1));
const hero = (extra: Partial<Character> = {}): Character => ({
  id: 1, slug: 'test-hero', name: 'Test', surname: 'Hero', region: 'us', level: 25,
  race: 'Dwarf', raceId: 3, class: 'Shaman', classId: 7, gender: 'MALE', faction: 'Alliance',
  ruleset: 'Normal', averageItemLevel: null, stats: [], professions: [],
  equipment: without('HEAD', 'SHOULDER', 'WAIST'),
  specialization: {
    name: 'Elemental Combat', spentPoints: 16, totalPoints: 16, unspentPoints: 0, talents: [],
    branches: [{ name: 'Elemental Combat', spentPoints: 16, talents: [] }],
  },
  questsInProgress: [], completedQuests: [], media: {}, appearance: {}, source: 'blizzard',
  fetchedAt: '', warnings: [], ...extra,
});

const piece = (name: string, sources: GearSource[], extra: Partial<GearItem> = {}): GearItem => ({
  name, icon: 'helm.jpg', quality: 'RARE', itemLevel: 30, requiredLevel: 20, type: 'Leather',
  slot: 'Head', stats: { intellect: 20 }, details: { binding: 'Binds when picked up' }, sources,
  ...extra,
});
const dungeonId = (name: string) => lootCatalog.dungeons.find((entry) => entry.name === name)!.id;
const keep = dungeonId('Shadowfang Keep');
const monastery = lootCatalog.dungeons.filter(({ name }) => name.startsWith('Scarlet Monastery'));
const headCatalog: GearCatalog = {
  build: '1', generatedAt: '2026-12-29T00:00:00.000Z',
  items: {
    9000001: piece('Quest Helm', [{ kind: 'quest', quest: 7, options: 2 }]),
    9000002: piece('Keep Helm', [{ kind: 'dungeon', dungeon: keep, bosses: ['Test Boss'] }]),
    9000003: piece('Keep Crown', [{ kind: 'dungeon', dungeon: keep, bosses: [] }]),
    9000004: piece('Market Helm', [{ kind: 'world' }], {
      details: { binding: 'Binds when equipped' },
    }),
    9000005: piece('Distant Helm', [{ kind: 'raid', place: 'Test Raid', bosses: [] }], {
      requiredLevel: 30,
    }),
    9000006: piece('Later Helm', [{ kind: 'dungeon', dungeon: keep, bosses: [] }], {
      requiredLevel: 30,
    }),
    9000008: piece('Latest Helm', [{ kind: 'dungeon', dungeon: keep, bosses: [] }], {
      requiredLevel: 32,
    }),
    9000009: piece('First Helm', [{ kind: 'vendor', name: 'Seller', place: 'First Town' }]),
    9000010: piece('Second Helm', [{ kind: 'vendor', name: 'Seller', place: 'Second Town' }]),
    9000011: piece('Third Helm', [{ kind: 'vendor', name: 'Seller', place: 'Third Town' }]),
    9000007: piece('Inner Helm', [{ kind: 'quest', quest: 8 }]),
    9000012: piece('Wing Helm', monastery.map(({ id }) => ({ kind: 'dungeon', dungeon: id, bosses: [] }))),
  },
  quests: {
    7: { name: 'A Test Quest', level: 25, minLevel: 20, giver: 'Test Giver', zone: 'Wetlands' },
    8: {
      name: 'An Inner Quest', level: 25, minLevel: 20, giver: 'Test Giver', zone: 'Wetlands',
      group: 'dungeon', dungeon: 'Shadowfang Keep',
    },
  },
  dungeons: {
    [keep]: { name: 'Shadowfang Keep', levels: [18, 25] },
    ...Object.fromEntries(
      monastery.map(({ id, name, levels: [low, high] }) => [id, { name, levels: [low, high] }]),
    ),
  },
  suffixes: {}, sets: {},
};
const catalogs = new Map([['head', headCatalog], ['shoulder', headCatalog]]);
const wanted = (...items: number[]) => ({
  goals: items.map((item) => goalId('HEAD', 9000000 + item)), catalogs,
});
const stepsFor = (
  items: number[],
  { extra = {}, collected = [], language = 'en' }: {
    extra?: Partial<Character>; collected?: number[]; language?: 'en' | 'es';
  } = {},
) => computedSteps(hero(extra), 'dungeons', language, [], null, collected, wanted(...items));
const actionsOf = (steps: ReturnType<typeof stepsFor>) =>
  new Map<string, GuideAction>(steps.map(({ id, action }) => [id, action]));
const written = (title: string, category: GuideAction['category'] = 'gear'): GuideAction => ({
  title, category, priority: 'high', reason: 'Why', nextStep: 'Next', trainer: null,
  location: null, evidence: 'needs-verification', sourceIds: [],
});

test('without goals the plan stays as it was', () => {
  const before = computedSteps(hero(), 'dungeons', 'en', [], null);
  assert.deepEqual(
    stepsFor([]).map(({ action }) => action), before.map(({ action }) => action),
  );
  assert.ok(before.some(({ id }) => id === 'dungeon-loot'));
});

test('goals from one place share a step and the other places follow', () => {
  const goals = actionsOf(stepsFor([4, 3, 1, 2, 6])).get('gear-goals')!;
  assert.equal(goals.title, 'Get 1 of your gear goals in Wetlands');
  assert.equal(goals.priority, 'high');
  assert.equal(
    goals.nextStep,
    'Pieces you marked: Head: Quest Helm (A Test Quest, choose 1 of 2, starts with Test Giver in Wetlands). Next: Shadowfang Keep, auction house.',
  );
  const together = actionsOf(stepsFor([4, 3, 2, 6], { language: 'es' })).get('gear-goals')!;
  assert.equal(together.title, 'Consigue 2 de tus objetivos en Shadowfang Keep');
  assert.match(together.nextStep, /^Piezas que marcaste: .*Keep Crown \(varios enemigos\); .*Keep Helm \(Test Boss\)\. Necesitas un grupo\./);
  assert.deepEqual(
    together.groups!.at(-1)!.entries.map(({ name, detail }) => [name, detail]),
    [['Later Helm', 'Shadowfang Keep · nivel 30'], ['Market Helm', 'casa de subastas']],
  );
  assert.deepEqual(together.links?.map(({ tab }) => tab), ['character', 'dungeons']);
});

test('a quest done in a dungeon shares the step of its drops', () => {
  const goals = actionsOf(stepsFor([2, 7])).get('gear-goals')!;
  assert.equal(goals.title, 'Get 2 of your gear goals in Shadowfang Keep');
  assert.match(goals.nextStep, /Inner Helm \(An Inner Quest, starts with Test Giver in Wetlands\)/);
  assert.match(goals.nextStep, /Keep Helm \(Test Boss\)/);
  assert.ok(goals.sourceIds.includes('forever-quests'));
  assert.ok(goals.links?.some(({ dungeon }) => dungeon?.id === keep));
});

const chains: QuestChains = {
  build: '1', generatedAt: '', chains: { 7: [[1], [2], [3]], 8: [[4]] },
  steps: {
    1: { name: 'First Part', giver: 'Chain Giver', zone: 'Desolace' },
    2: { name: 'Second Part', giver: 'Other Giver', zone: 'Duskwood' },
    3: { name: 'A Test Quest' },
    4: { name: 'Inner Start', giver: 'Chain Giver', zone: 'Desolace' },
  },
};
const chainSteps = (
  items: number[],
  { done = [], active = [], language = 'en' }: {
    done?: number[]; active?: Character['questsInProgress']; language?: 'en' | 'es';
  } = {},
) =>
  computedSteps(
    hero({
      questsInProgress: active, completedQuests: done.map((id) => ({ id, name: '' })),
    }),
    'dungeons', language, [], null, [], { ...wanted(...items), chains },
  );
const chainGoals = (...args: Parameters<typeof chainSteps>) =>
  actionsOf(chainSteps(...args)).get('gear-goals')!;

test('a quest of a chain sends the player to the zone of the next step', () => {
  const start = chainGoals([1]);
  assert.equal(start.title, 'Work on 1 of your gear goals in Desolace');
  assert.equal(start.location, 'Desolace');
  assert.equal(
    start.nextStep,
    'Pieces you marked: Head: Quest Helm (A Test Quest, choose 1 of 2, start with the quest First Part from Chain Giver in Desolace, 3 steps left before it).',
  );
  const following = chainGoals([1], { done: [1], language: 'es' });
  assert.equal(following.title, 'Avanza 1 de tus objetivos en Duskwood');
  assert.match(following.nextStep, /sigue con la misión Second Part de Other Giver en Duskwood, faltan 2 pasos antes\)/);
  const active = [{ id: 1, name: 'First Part', area: 'Ashenvale' }];
  const logged = chainGoals([1], { active });
  assert.equal(logged.location, 'Ashenvale');
  assert.match(logged.nextStep, /finish First Part from your quest log, 3 steps left before it\)/);
  const last = chainGoals([1], { done: [1, 2] });
  assert.equal(last.location, 'Wetlands');
  assert.match(last.nextStep, /choose 1 of 2, after another quest with the same name\)/);
  const ready = chainGoals([1], { done: [1, 2, 3] });
  assert.equal(ready.title, 'Get 1 of your gear goals in Wetlands');
  assert.match(ready.nextStep, /starts with Test Giver in Wetlands\)/);
});

test('a chain that ends in a dungeon asks for a group only when the dungeon is next', () => {
  const before = chainGoals([7, 1]);
  assert.equal(before.title, 'Work on 2 of your gear goals in Desolace');
  assert.doesNotMatch(before.nextStep, /You need a group/);
  assert.deepEqual(before.links?.map(({ tab }) => tab), ['character']);
  const ready = chainGoals([7], { done: [4] });
  assert.equal(ready.title, 'Get 1 of your gear goals in Shadowfang Keep');
  assert.match(ready.nextStep, /You need a group/);
  assert.equal(ready.links?.at(-1)?.dungeon?.id, keep);
});

test('a piece from every wing sends the player to the dungeon and links to one wing', () => {
  const head = goalId('HEAD', 9000012);
  const { title, nextStep, links } = actionsOf(
    computedSteps(hero({ level: 40 }), 'dungeons', 'en', [], null, [], {
      goals: [head], catalogs,
    }),
  ).get('gear-goals')!;
  assert.equal(title, 'Get 1 of your gear goals in Scarlet Monastery');
  assert.match(nextStep, /Wing Helm \(several enemies, in any wing\)/);
  assert.deepEqual(links?.at(-1)?.dungeon, {
    id: 'scarlet-monastery-graveyard', name: 'Scarlet Monastery Graveyard',
  });
});

test('a goal in a dungeon replaces the dungeon the app would pick', () => {
  for (const item of [2, 7]) {
    const actions = actionsOf(stepsFor([item]));
    assert.match(actions.get('gear-goals')!.nextStep, /Shadowfang Keep also drops gear/);
    assert.equal(actions.has('dungeon-loot'), false);
    assert.equal(actions.has('quest-rewards'), false);
  }
  assert.ok(actionsOf(stepsFor([1])).has('dungeon-loot'));
});

test('a slot with a goal within reach leaves the step about weak gear', () => {
  const upgrade = (...items: number[]) =>
    actionsOf(
      computedSteps(hero(), 'dungeons', 'en', [], null, [], {
        goals: items.map((item) => goalId('SHOULDER', 9000000 + item)), catalogs,
      }),
    ).get('upgrade')!.nextStep;
  assert.match(upgrade(), /^Empty: Shoulders, Waist\./);
  assert.match(upgrade(2), /^Empty: Waist\./);
  assert.match(upgrade(6), /^Empty: Shoulders, Waist\./);
});

test('goals only found by luck point to the auction house', () => {
  const goals = actionsOf(stepsFor([4])).get('gear-goals')!;
  assert.equal(goals.title, 'Get 1 of your gear goals at the auction house');
  assert.equal(goals.nextStep, 'Pieces you marked: Head: Market Helm.');
  assert.equal(goals.priority, 'medium');
});

test('when every goal needs more levels the step names the level to reach', () => {
  const actions = actionsOf(stepsFor([8, 6], { language: 'es' }));
  const goals = actions.get('gear-goals')!;
  assert.equal(goals.title, 'Sube a nivel 30 para tus objetivos');
  assert.equal(goals.priority, 'low');
  assert.match(
    goals.nextStep,
    /^Piezas que marcaste: .*Later Helm \(Shadowfang Keep, nivel 30\); .*Latest Helm \(Shadowfang Keep, nivel 32\)\.$/,
  );
  assert.ok(actions.has('dungeon-loot'));
});

test('the places that follow count every goal', () => {
  const { nextStep } = actionsOf(stepsFor([1, 2, 3, 9, 10, 11, 4])).get('gear-goals')!;
  assert.match(nextStep, /Next: Shadowfang Keep, First Town, Second Town and 2 more\.$/);
});

test('a goal many levels ahead keeps its place and level', () => {
  const goals = actionsOf(stepsFor([5])).get('gear-goals')!;
  assert.equal(goals.title, 'Reach level 60 for your gear goals');
  assert.equal(goals.nextStep, 'Pieces you marked: Head: Distant Helm (Test Raid, level 60).');
});

test('goals that are worn or without a known source make no step', () => {
  const equipment = [...without('HEAD'), worn('HEAD', 9000002)];
  assert.equal(actionsOf(stepsFor([2], { extra: { equipment } })).has('gear-goals'), false);
  assert.equal(actionsOf(stepsFor([99])).has('gear-goals'), false);
});

test('a goal already collected becomes a piece to equip', () => {
  const actions = actionsOf(stepsFor([1], { collected: [9000001] }));
  assert.equal(actions.has('gear-goals'), false);
  const equip = actions.get('equip-collected')!;
  assert.match(equip.nextStep, /Head \(Quest Helm\)/);
  assert.equal(equip.groups![0].entries[0].item?.id, 9000001);
  assert.ok(equip.links?.some(({ tab }) => tab === 'character'));
});

test('the model can neither bury the goals nor repeat them', () => {
  const steps = stepsFor([2]);
  const { guide } = reviewGuide(
    {
      summary: 'Summary', missingInformation: [],
      actions: [
        written('Farm the Keep Helm'), written('Run Shadowfang Keep', 'route'),
        written('Run a dungeon for loot', 'route'), written('Sell the ore', 'route'),
      ],
      computedSteps: { 'gear-goals': { priority: 'low', reason: 'It adds intellect.' } },
    },
    'model', hero(), '', 'en', steps,
  );
  const goals = guide.actions.find(({ stepId }) => stepId === 'gear-goals')!;
  assert.equal(goals.priority, 'high');
  assert.equal(goals.reason, 'It adds intellect.');
  assert.deepEqual(
    guide.actions.filter(({ computed }) => !computed).map(({ title }) => title), ['Sell the ore'],
  );
});

test('a reason about the trip to the goals gives way to the one of the app', () => {
  const steps = stepsFor([1]);
  const own = steps.find(({ id }) => id === 'gear-goals')!.action.reason;
  const reasonOf = (reason: string, answersQuestion = false) =>
    reviewGuide(
      {
        summary: 'Summary', missingInformation: [], actions: [],
        computedSteps: { 'gear-goals': { priority: 'high', reason } },
      },
      'model', hero(), '', 'en', steps, false, [], [], answersQuestion,
    ).guide.actions.find(({ stepId }) => stepId === 'gear-goals')!.reason;
  const claims = [
    'Te da intelecto, y la misión está en una zona que ya recorres.',
    'Te queda cerca y suma intelecto.', 'Te pilla de paso.', 'You already travel there.',
    'It is on your way.', 'The quest is nearby.', 'You are already in Wetlands.',
  ];
  for (const claim of claims) {
    assert.equal(reasonOf(claim), own, claim);
    assert.equal(reasonOf(claim, true), claim);
  }
  for (const reason of [
    'Te da más intelecto para tu daño Elemental.',
    'It adds intellect, so your spells last longer.',
  ])
    assert.equal(reasonOf(reason), reason);
});

test('a reason that names an attribute the pieces do not add gives way to the one of the app', () => {
  const extra = {
    equipment: [
      ...without('HEAD'),
      { ...worn('HEAD', 77), details: {
        lines: [{ text: '+5 Intellect' }, { text: '+9 Stamina' }], requirements: [], spells: [],
      } },
    ],
  };
  const steps = stepsFor([1], { extra });
  const own = steps.find(({ id }) => id === 'gear-goals')!.action.reason;
  const reasonOf = (reason: string, reviewed = steps, answersQuestion = false) =>
    reviewGuide(
      {
        summary: 'Summary', missingInformation: [], actions: [],
        computedSteps: { 'gear-goals': { priority: 'high', reason } },
      },
      'model', hero(), '', 'en', reviewed, false, [], [], answersQuestion,
    ).guide.actions.find(({ stepId }) => stepId === 'gear-goals')!.reason;
  for (const claim of [
    'Te da aguante e intelecto.', 'It adds stamina.', 'Suma poder de hechizo.', 'Más espíritu.',
    'It raises your attack power.', 'Te da fuerza.',
  ]) {
    assert.equal(reasonOf(claim), own, claim);
    assert.equal(reasonOf(claim, steps, true), claim);
  }
  for (const reason of [
    'Te da intelecto y más críticos con hechizos.', 'Te ayuda a aguantar más combates.',
  ])
    assert.equal(reasonOf(reason), reason);
  assert.equal(reasonOf('Te da intelecto.', stepsFor([6])), 'Te da intelecto.');
  assert.notEqual(reasonOf('Te da aguante.', stepsFor([6])), 'Te da aguante.');
  const [step] = buildGuideContext(
    request({ gearGoals: wanted(1).goals }), hero(extra), { catalogs },
  ).computedSteps!.filter(({ id }) => id === 'gear-goals');
  assert.deepEqual(step.adds, [{ piece: 'Quest Helm', stats: ['+15 Intellect'] }]);
});

test('the summary never says a piece is won where only the next quest is', () => {
  const summaryOf = (
    summary: string, steps: ReturnType<typeof stepsFor>, answersQuestion = false,
  ) =>
    reviewGuide(
      { summary, missingInformation: [], actions: [], computedSteps: {} },
      'model', hero(), '', 'es', steps, false, [], [], answersQuestion,
    ).guide.summary;
  const pending = chainSteps([1], { language: 'es' });
  const wrong = 'Revisa tus hechizos. Luego consigue Quest Helm en Desolace y mejora tus manos. Sube de nivel.';
  assert.equal(
    summaryOf(wrong, pending),
    'Revisa tus hechizos. Avanza 1 de tus objetivos en Desolace. Sube de nivel.',
  );
  assert.equal(summaryOf(wrong, pending, true), wrong);
  assert.equal(
    summaryOf('Get Quest Helm in Desolace.', chainSteps([1])),
    'Work on 1 of your gear goals in Desolace.',
  );
  for (const right of [
    'Empieza First Part en Desolace para conseguir Quest Helm.',
    'Start First Part in Desolace to get Quest Helm.',
    'Consigue Quest Helm cuando termines su cadena.',
    'Consigue experiencia en Desolace.',
  ])
    assert.equal(summaryOf(right, pending), right);
  const ready = 'Consigue Quest Helm en Wetlands.';
  assert.equal(summaryOf(ready, chainSteps([1], { done: [1, 2, 3], language: 'es' })), ready);
});

test('a tip that names goals only in its text is dropped, unless it can answer a question', () => {
  const tip = {
    ...written('Collect your pieces from two dungeons', 'route'),
    nextStep: 'Reach level 30 and get the later helm.',
  };
  const other = { ...written('Repair your armor'), nextStep: 'Visit a vendor.' };
  const kept = (steps: ReturnType<typeof stepsFor>, answersQuestion: boolean, dismissed = false) =>
    reviewGuide(
      { summary: 'Summary', missingInformation: [], actions: [tip, other], computedSteps: {} },
      'model', hero(), '', 'en', dismissed ? stepsFor([]) : steps, false,
      dismissed ? steps.filter(({ id }) => id === 'gear-goals') : [], [], answersQuestion,
    ).guide.actions.filter(({ computed }) => !computed).map(({ title }) => title);
  for (const items of [[6], [2, 6]]) {
    assert.deepEqual(kept(stepsFor(items), false), [other.title]);
    assert.deepEqual(kept(stepsFor(items), false, true), [other.title]);
    assert.deepEqual(kept(stepsFor(items), true), [tip.title, other.title]);
  }
  assert.deepEqual(kept(stepsFor([1]), false), [tip.title, other.title]);
});

test('a tip that repeats a quest of the goals or the weak gear is dropped, unless it can answer a question', () => {
  const kept = (
    tip: GuideAction, steps: ReturnType<typeof stepsFor>, answersQuestion = false, dismissed = false,
  ) =>
    reviewGuide(
      { summary: 'Summary', missingInformation: [], actions: [tip], computedSteps: {} },
      'model', hero(), '', 'es', dismissed ? stepsFor([]) : steps, false,
      dismissed ? steps.filter(({ id }) => id === 'gear-goals') : [], [], answersQuestion,
    ).guide.actions.some(({ computed }) => !computed);
  const pending = chainSteps([1], { language: 'es' });
  const ready = chainSteps([1], { done: [1, 2, 3], language: 'es' });
  const first = written('Termina First Part en Desolace', 'route');
  const reward = written('Completa A Test Quest', 'route');
  assert.equal(kept(first, pending), false);
  assert.equal(kept(first, pending, false, true), false);
  assert.equal(kept(first, pending, true), true);
  assert.equal(kept(first, ready), true);
  assert.equal(kept(reward, pending), false);
  assert.equal(kept(reward, ready), false);
  assert.equal(kept({ ...first, category: 'training' }, pending), true);
  assert.equal(kept(written('Termina First Partner en Desolace', 'route'), pending), true);

  const weak = { ...written('Revisa los espacios atrasados'), nextStep: 'Mira Hombros y Cintura.' };
  const gear = stepsFor([], { language: 'es' });
  assert.deepEqual(
    gear.find(({ id }) => id === 'upgrade')!.action.groups![0].entries.map(({ name }) => name),
    ['Hombros', 'Cintura'],
  );
  assert.equal(kept(weak, gear), false);
  assert.equal(kept(weak, gear, true), true);
  assert.equal(kept({ ...weak, nextStep: 'Mira Hombros.' }, gear), true);
  assert.equal(kept({ ...weak, title: 'Encanta tus piezas' }, gear), true);
});

test('the summary never says that an earlier quest gives the piece', () => {
  const summaryOf = (summary: string, steps: ReturnType<typeof stepsFor>, answersQuestion = false) =>
    reviewGuide(
      { summary, missingInformation: [], actions: [], computedSteps: {} },
      'model', hero(), '', 'es', steps, false, [], [], answersQuestion,
    ).guide.summary;
  const pending = chainSteps([1], { language: 'es' });
  const wrong = 'Revisa tus hechizos. Luego termina First Part para obtener Quest Helm y sube de nivel.';
  assert.equal(
    summaryOf(wrong, pending),
    'Revisa tus hechizos. Luego termina First Part para acercarte a Quest Helm y sube de nivel.',
  );
  assert.equal(summaryOf(wrong, pending, true), wrong);
  assert.equal(
    summaryOf('Completa First Part para conseguir el casco Quest Helm.', pending),
    'Completa First Part para acercarte al casco Quest Helm.',
  );
  assert.equal(
    summaryOf('Finish First Part to get the Quest Helm.', chainSteps([1])),
    'Finish First Part to get closer to the Quest Helm.',
  );
  assert.equal(
    summaryOf('Termina First Part y consigue Quest Helm.', pending),
    'Avanza 1 de tus objetivos en Desolace.',
  );
  const ready = 'Termina A Test Quest para obtener Quest Helm.';
  assert.equal(summaryOf(ready, chainSteps([1], { done: [1, 2, 3], language: 'es' })), ready);
});

const request = (extra: Partial<GuideRequest> = {}): GuideRequest => ({
  character: { region: 'us', name: 'Test', surname: 'Hero' }, goal: 'dungeons', spellRanks: [],
  location: '', budgetGold: null, question: '', language: 'en', ...extra,
});

test('the request carries the goals and each set of goals has its own saved plan', () => {
  const { goals } = wanted(2);
  assert.deepEqual(guideRequestSchema.parse(request()).gearGoals, []);
  assert.deepEqual(guideRequestSchema.parse(request({ gearGoals: goals })).gearGoals, goals);
  for (const gearGoals of [['HEAD'], ['PET:1'], Array(MAX_GOALS + 1).fill(goals[0])])
    assert.equal(guideRequestSchema.safeParse(request({ gearGoals })).success, false);
  const ids = (extra: Partial<GuideRequest>) =>
    buildGuideContext(request(extra), hero(), { catalogs }).computedSteps!.map(({ id }) => id);
  assert.ok(ids({ gearGoals: goals }).includes('gear-goals'));
  const dismissed = ids({ gearGoals: goals, dismissedSteps: ['gear-goals'] });
  assert.ok(!dismissed.includes('gear-goals') && dismissed.includes('dungeon-loot'));
  const key = (extra: Partial<GuideRequest>) =>
    guideCacheKey(request(extra), hero(), 'model', 'visitor', { catalogs });
  assert.notEqual(key({ gearGoals: goals }), key({}));
});

test('the server reads only the files the goals need', async () => {
  assert.equal((await readGearReferences()).chains, null);
  const { catalogs: gear, chains: known } = await readGearReferences(['HEAD:3']);
  assert.deepEqual([...gear.keys()], ['head']);
  assert.ok(Object.keys(known!.chains).length > 0);
  assert.equal((await readGearCatalogs()).size, 0);
  const read = await readGearCatalogs(['FINGER_1:1', 'FINGER_2:2', 'HEAD:3']);
  assert.deepEqual([...read.keys()].sort(), ['finger', 'head']);
  assert.ok(Object.keys(read.get('head')!.items).length > 0);
  const slots = ['BACK', 'CHEST', 'FEET', 'FINGER_1', 'HANDS', 'HEAD', 'LEGS', 'NECK', 'RANGED',
    'SHOULDER', 'TRINKET_1', 'WAIST', 'MAIN_HAND', 'WRIST'];
  const all = await readGearCatalogs(slots.map((slot) => `${slot}:1`));
  assert.deepEqual([...all.keys()].sort(), [...GEAR_FILES].sort());
});
