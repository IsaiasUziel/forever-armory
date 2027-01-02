import assert from 'node:assert/strict';
import test from 'node:test';
import { computedSteps } from '../shared/computed-steps';
import type { Character, GuideAction } from '../shared/types';
import { withoutExperience } from './capped-experience';
import { withOwnClass } from './class-words';
import { reviewGuide } from './guide';
import { withoutInternals } from './internal-text';
import { repeatsStep } from './plan-review';
import { withQuestZones } from './quest-zones';
import { spanishWords } from './spanish-words';
import { withoutUnknownRanks } from './unknown-ranks';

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

test('with the training step no other tip sends the player to the class trainer', () => {
  const trainer = steps.find(({ id }) => id === 'training')!.action.trainer!;
  const tips = [
    tip({ title: 'Consigue tus venenos', nextStep: `Pregunta a ${trainer}.` }),
    tip({ title: 'Compra reactivos', trainer }),
    tip({ title: 'Reinicia tus talentos', category: 'talents', nextStep: `Habla con ${trainer}.` }),
    tip({ title: 'Repara tu equipo', nextStep: 'Visita a un vendedor.' }),
  ];
  assert.deepEqual(titles(tips), ['Reinicia tus talentos', 'Repara tu equipo']);
  assert.equal(titles(tips, true).length, 4);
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

const crafter = {
  ...hero,
  questsInProgress: [...hero.questsInProgress, { id: 9_000_002, name: 'A Lost Errand' }],
  professions: [
    { id: null, name: 'Leatherworking', kind: 'primary', tiers: [
      { name: 'Journeyman', level: 93, max: 150, recipes: [{ id: null, name: 'Toughened Leather Armor' }] },
    ] },
    { id: null, name: 'First Aid', kind: 'secondary', tiers: [
      { name: 'Journeyman', level: 55, max: 150, recipes: [] },
    ] },
  ],
} as unknown as Character;
const written = (action: Partial<GuideAction>, answersQuestion = false, withSteps = true) =>
  reviewGuide(
    { summary: 'Resumen', missingInformation: [], computedSteps: {},
      actions: [tip(action), tip({ title: 'Compra agua', nextStep: 'Busca un vendedor.' })] },
    'model', crafter, '', 'es', withSteps ? computedSteps(crafter, 'leveling', 'es') : [],
    false, [], [], answersQuestion,
  ).guide.actions.filter(({ computed }) => !computed);

test('a tip about quests or professions that names nothing exact is dropped', () => {
  const vague: Partial<GuideAction>[] = [
    { title: 'Completa misiones de tu registro', nextStep: 'Elige una misión de nivel 25.' },
    { title: 'Aprovecha tus misiones', nextStep: 'Avanza misiones como Blackrock Bounty.' },
    { title: 'Completa Blackrock Bounty', nextStep: 'Es de nivel 25.' },
    { title: 'Usa tus profesiones para subir', nextStep: 'Revisa qué recetas de Leatherworking puedes hacer.' },
    { title: 'Sube Leatherworking', nextStep: 'Reúne cuero mientras llegas a nivel 28.' },
  ];
  for (const action of vague) {
    assert.equal(written(action).length, 1, action.title);
    assert.equal(written(action, true).length, 2, action.title);
    assert.equal(written(action, false, false).length, 2, action.title);
  }
  const exact: Partial<GuideAction>[] = [
    { title: 'Revisa tus misiones de grupo', nextStep: 'Haz una cadena en Eastern Plaguelands.' },
    { title: 'Entrega tus misiones', nextStep: 'Habla con quien te la dio.', location: 'Stormwind' },
    { title: 'Termina tu misión suelta', nextStep: 'Completa A Lost Errand.' },
    { title: 'Sube Leatherworking a 150', nextStep: 'Reúne cuero.' },
    { title: 'Mejora First Aid', nextStep: 'Consigue tela hasta llegar a 150.' },
    { title: 'Usa tus profesiones', nextStep: 'Fabrica Toughened Leather Armor con Leatherworking.' },
    { title: 'Aprende el siguiente rango de Leatherworking', nextStep: 'Busca un instructor.' },
    { title: 'Repara tu equipo', nextStep: 'Visita a un vendedor.' },
  ];
  for (const action of exact) assert.equal(written(action).length, 2, action.title);
});

test('bandages and skinning keep their Spanish names', () => {
  const [{ reason, nextStep }] = written({
    title: 'Mejora First Aid a 150',
    reason: 'Las bandas más fuertes te ayudan a aguantar.',
    nextStep: 'Fabrica bandas para subir First Aid hasta 150.',
  });
  assert.equal(reason, 'Las vendas más fuertes te ayudan a aguantar.');
  assert.equal(nextStep, 'Fabrica vendas para subir First Aid hasta 150.');
  const general = spanishWords();
  const aid = spanishWords('Sube First Aid a 225');
  assert.equal(general('Aprovecha los cuerpos que esquilas.'), 'Aprovecha los cuerpos que desuellas.');
  assert.equal(general('Esquila bestias y sigue esquilando.'), 'Desuella bestias y sigue desollando.');
  assert.equal(general('Puedes esquilar osos.'), 'Puedes desollar osos.');
  assert.equal(general('Lleva bandas de seda.'), 'Lleva vendas de seda.');
  for (const text of ['Prepárate para tu primera banda.', 'Tus bandas más fuertes llegan a nivel 60.'])
    assert.equal(general(text), text);
  for (const text of [
    'Haz vendas de seda para sobrevivir en banda.', 'Te ayuda en las bandas.', 'Es útil para bandas.',
  ])
    assert.equal(aid(text), text);
});

test('a quest of the log keeps the zone Blizzard gives for it', () => {
  const zoned = withQuestZones([
    { id: 1, name: 'Blackrock Bounty', area: 'Redridge Mountains' },
    { id: 2, name: 'Deviate Hides', area: 'The Deadmines' },
    { id: 3, name: 'The Broken Hammer' },
  ]);
  for (const [text, expected] of [
    ['Completa Blackrock Bounty en las Tierras de la Tierras de la Costa Oeste',
      'Completa Blackrock Bounty en Redridge Mountains'],
    ['Termina Blackrock Bounty en las Tierras de la Costa Oeste. Es de nivel 25.',
      'Termina Blackrock Bounty en Redridge Mountains. Es de nivel 25.'],
    ['Entrega tu botín. Haz «Blackrock Bounty» en Duskwood y descansa.',
      'Entrega tu botín. Haz «Blackrock Bounty» en Redridge Mountains y descansa.'],
    ['Finish Blackrock Bounty in the Barrens, then rest.',
      'Finish Blackrock Bounty in Redridge Mountains, then rest.'],
  ])
    assert.equal(zoned(text), expected);
  for (const text of [
    'Completa Blackrock Bounty en Redridge.', 'Completa Blackrock Bounty en grupo.',
    'Haz Deviate Hides en Deadmines.', 'Entrega Blackrock Bounty en Stormwind.',
    'Haz The Broken Hammer en Desolace.', 'Viaja a Duskwood.',
  ])
    assert.equal(zoned(text), text);
});

test('a place without a name becomes the zone of the quest', () => {
  const zoned = withQuestZones([
    { id: 1, name: "Mother's Milk", area: 'Blackrock Spire' },
    { id: 2, name: 'A Lost Errand' },
  ]);
  for (const [text, expected] of [
    ["Completa Mother's Milk en su área actual.", "Completa Mother's Milk en Blackrock Spire."],
    ["Finish Mother's Milk with a group in its current area.",
      "Finish Mother's Milk with a group in Blackrock Spire."],
    ['Completa A Lost Errand en su zona actual y descansa.', 'Completa A Lost Errand y descansa.'],
    ["Haz Mother's Milk y A Lost Errand en su área actual.", "Haz Mother's Milk y A Lost Errand."],
    ['Quédate en la zona actual.', 'Quédate en la zona actual.'],
  ])
    assert.equal(zoned(text), expected);
});

test('at the level cap no text promises experience', () => {
  for (const text of [
    'Dan experiencia.', 'Así ganas mucha más experiencia y oro.', 'Son una buena fuente de XP.',
    'They give experience and gold.', 'Ganarás experiencia en Blackrock Depths.',
  ])
    assert.equal(withoutExperience(`Ve con un grupo. ${text}`), 'Ve con un grupo.', text);
  for (const text of [
    'Busca un grupo con más experiencia.', 'Ya no ganas experiencia.', 'They no longer give experience.',
    "You don't gain experience.", 'Tu experiencia en grupo cuenta.', 'Ganas oro y reputación.',
  ])
    assert.equal(withoutExperience(text), text);

  const capped = {
    ...hero, level: 60,
    specialization: { ...hero.specialization!, totalPoints: 51, unspentPoints: 35 },
  } as Character;
  const own = computedSteps(capped, 'dungeons', 'es');
  const plan = (subject: Character, ownSteps: typeof own, answersQuestion = false) =>
    reviewGuide(
      {
        summary: 'Mejora tu equipo. Después gana experiencia.', missingInformation: [],
        actions: [tip({}), tip({ title: 'Compra agua', reason: 'Bebes entre peleas.' })],
        computedSteps: Object.fromEntries(
          ownSteps.map(({ id }) => [id, { priority: 'medium', reason: 'Te da experiencia.' }]),
        ),
      },
      'model', subject, '', 'es', ownSteps, false, [], [], answersQuestion,
    ).guide;
  const { summary, actions } = plan(capped, own);
  assert.ok(own.length);
  assert.equal(summary, 'Mejora tu equipo.');
  assert.deepEqual(actions.filter(({ computed }) => !computed).map(({ title }) => title), ['Compra agua']);
  assert.ok(actions.every(({ reason }) => reason && !reason.includes('experiencia')));
  assert.match(plan(capped, own, true).summary, /experiencia/);
  assert.match(plan(hero, steps).summary, /experiencia/);
});

test('no text claims to know which ranks the player has not learned', () => {
  for (const [text, expected] of [
    ['Visita a Gest para los rangos de hechizos que faltan.',
      'Visita a Gest para los rangos de hechizos que te falten.'],
    ['Aprende los rangos que aún no tienes y descansa.', 'Aprende los rangos que te falten y descansa.'],
    ['Revisa el rango que te falta.', 'Revisa el rango que te falte.'],
    ['Entrena tus hechizos pendientes.', 'Entrena tus hechizos que te falten.'],
    ['Learn the missing spell ranks from Gest.', 'Learn any missing spell ranks from Gest.'],
    ["Ask Gest for the ranks you're missing.", 'Ask Gest for the ranks you may be missing.'],
    ['Encanta tu arma. Te faltan 11 rangos de hechizos.', 'Encanta tu arma.'],
    ['Aún no has aprendido varios hechizos. Descansa.', 'Descansa.'],
    ['You are missing several spell ranks. Rest.', 'Rest.'],
  ])
    assert.equal(withoutUnknownRanks(text), expected);
  for (const text of [
    'Consulta a Gest si te faltan rangos.', 'Si falta alguno, habla con Gest.',
    'Te falta poder con hechizos.', 'Encanta las piezas que faltan.', 'Te faltan 2 misiones.',
    'Ask Gest if you are missing any ranks.', 'If one is missing, ask Gest.',
    'Revisa los rangos que te falten.', 'Learn any missing ranks.',
  ])
    assert.equal(withoutUnknownRanks(text), text);
});

test('the plan calls the character by its own class', () => {
  const priest = withOwnClass('Priest');
  for (const [text, expected] of [
    ['Tu hechicero de sombras gana poder.', 'Tu sacerdote de sombras gana poder.'],
    ['Como Hechicera, usa Mind Blast.', 'Como Sacerdotisa, usa Mind Blast.'],
    ['Como mago, te conviene el intelecto.', 'Como sacerdote, te conviene el intelecto.'],
    ['Ayuda a un grupo. Sirve para un hechicero.', 'Ayuda a un grupo. Sirve para un sacerdote.'],
  ])
    assert.equal(priest(text), expected);
  for (const text of [
    'Tu sacerdote gana poder.', 'Pide agua a un mago.', 'Evita a los hechiceros.',
    'Interrumpe al hechicero.', 'Protege a tu guerrero del grupo.', 'Cuídate de un hechicero enemigo.',
  ])
    assert.equal(priest(text), text);
  assert.equal(withOwnClass('Mage')('Tu mago y tu bruja.'), 'Tu mago y tu maga.');
});

test('the corrections for ranks, class and branch reach every text of the plan', () => {
  const shadow = {
    ...hero, level: 60, class: 'Priest', race: 'Troll', faction: 'Horde', questsInProgress: [],
    specialization: {
      name: 'Shadow Magic', spentPoints: 51, totalPoints: 51, unspentPoints: 0, talents: [],
      branches: [{ name: 'Shadow Magic', spentPoints: 51, talents: [] }],
    },
  } as unknown as Character;
  const own = computedSteps(shadow, 'dungeons', 'es');
  const text = 'Tu hechicero de Shadow Magic revisa los rangos que faltan.';
  const plan = (answersQuestion: boolean) =>
    reviewGuide(
      {
        summary: text, missingInformation: ['No sabemos los rangos que faltan.'], actions: [],
        computedSteps: Object.fromEntries(own.map(({ id }) => [id, { priority: 'high', reason: text }])),
      },
      'model', shadow, '', 'es', own, false, [], [], answersQuestion,
    ).guide;
  const { summary, actions, missingInformation } = plan(false);
  const training = actions.find(({ stepId }) => stepId === 'training')!;
  const corrected = 'Tu sacerdote de Shadow revisa los rangos que te falten.';
  assert.equal(summary, corrected);
  assert.equal(training.reason, corrected);
  assert.equal(training.priority, 'medium');
  assert.deepEqual(missingInformation, ['No sabemos los rangos que faltan.']);
  assert.match(plan(true).summary, /que faltan/);
  assert.match(own.find(({ id }) => id === 'training')!.action.reason, /principales de Shadow que/);
});

test('internal names never reach the plan', () => {
  for (const [text, expected] of [
    ['Habla con Gest en Orgrimmar. Marca como needs-verification y cita forever-trainers.',
      'Habla con Gest en Orgrimmar.'],
    ['Entra a Darkspear Islands. Esta información fue revisada en blizzard-battleground, así que marca el consejo como blizzard-reference.',
      'Entra a Darkspear Islands.'],
    ['Habla con Gest, marcado como needs-verification.', 'Habla con Gest.'],
    ['Visit Gest (source: forever-trainers) first.', 'Visit Gest first.'],
    ['Lo dice questsInProgress.', ''],
  ])
    assert.equal(withoutInternals(text), expected);
  for (const text of ['Blizzard lo publicó. World of Warcraft: Forever.', 'Usa McGowan, Mac y Forever-only.'])
    assert.equal(withoutInternals(text), text);

  const own = steps.find(({ id }) => id === 'quests')!.action.reason;
  assert.equal(questReason('Marca como needs-verification.'), own);
  const { guide } = reviewGuide(
    {
      summary: 'Cita forever-api.', missingInformation: ['playerReported está vacío.', 'Tu oro.'],
      actions: [tip({ title: 'Compra agua', nextStep: 'Cita forever-api.' })], computedSteps: {},
    },
    'model', hero, '', 'es', steps,
  );
  assert.equal(guide.summary, `${steps[0].action.title}.`);
  assert.deepEqual(guide.missingInformation, ['Tu oro.']);
  assert.ok(guide.actions.every(({ computed }) => computed));
});
