import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { computedSteps } from '../shared/computed-steps';
import { lessonText, nextRankOf, rankLesson } from '../shared/profession-ranks';
import type { Character, Profession } from '../shared/types';
import { ProfessionsTab } from '../src/components/ProfessionsTab';
import { computedStepsPrompt, normalizeGuide } from './guide';
import { professionFacts } from './profession-claims';

const profession = (name: string, level: number, max: number): Profession => ({
  id: null, name, kind: 'primary', tiers: [{ name, level, max, recipes: [] }],
});

const hero = (extra: Partial<Character> = {}): Character => ({
  id: 1, slug: 'test-hero', name: 'Test', surname: 'Hero',
  region: 'us', level: 40, race: 'Human', raceId: 1, class: 'Paladin', classId: 2,
  gender: 'MALE', faction: 'Alliance', ruleset: 'Normal', averageItemLevel: null,
  equipment: [], stats: [], professions: [], questsInProgress: [], specialization: null,
  media: {}, appearance: {}, source: 'blizzard',
  fetchedAt: '2026-12-28T00:00:00.000Z', warnings: [], ...extra,
});

const next = (name: string, level: number, max: number, extra: Partial<Character> = {}) =>
  nextRankOf(profession(name, level, max), hero(extra));
const rankStep = (character: Character, language: 'en' | 'es' = 'en') =>
  computedSteps(character, 'leveling', language).find(({ id }) => id === 'profession-rank');

test('the next rank opens at its skill, and a cap always counts', () => {
  assert.equal(next('Tailoring', 124, 150), null);
  assert.deepEqual(
    [next('Tailoring', 125, 150)!, next('Tailoring', 150, 150)!].map(({ cap, capped }) => [cap, capped]),
    [[225, false], [225, true]],
  );
  assert.equal(next('Tailoring', 75, 75)!.cap, 150);
  assert.equal(next('Tailoring', 200, 225)!.cap, 300);
  assert.equal(next('Tailoring', 300, 300), null);
  assert.equal(next('Tailoring', 0, 0), null);
});

test('a racial bonus to the cap does not hide or repeat a rank', () => {
  assert.equal(next('Engineering', 165, 165)!.cap, 225);
  assert.equal(next('Engineering', 240, 240)!.cap, 300);
  assert.equal(next('Engineering', 315, 315), null);
});

test('a quest rank waits for skill 225', () => {
  assert.equal(next('Cooking', 224, 225), null);
  assert.equal(next('Cooking', 225, 225)!.lesson.title, 'Clamlette Surprise');
});

test('the level holds back crafts but not gathering', () => {
  assert.equal(next('Tailoring', 150, 150, { level: 19 })!.unlocksAtLevel, 20);
  assert.equal(next('Tailoring', 130, 150, { level: 19 }), null);
  assert.equal(next('Tailoring', 150, 150, { level: 20 })!.unlocksAtLevel, null);
  assert.equal(next('Skinning', 150, 150, { level: 12 })!.unlocksAtLevel, null);
});

test('every craft names who teaches Expert and Artisan to each faction', () => {
  for (const name of [
    'Alchemy', 'Blacksmithing', 'Enchanting', 'Engineering', 'Leatherworking', 'Tailoring',
    'Cooking', 'First Aid', 'Fishing',
  ])
    for (const tier of ['Expert', 'Artisan'] as const)
      for (const faction of ['Alliance', 'Horde'])
        assert.ok(rankLesson(name, tier, faction).teacher, `${name} ${tier} ${faction}`);
  assert.equal(rankLesson('First Aid', 'Artisan', 'Alliance').teacher?.name, 'Doctor Gustaf VanHowzen');
  assert.equal(rankLesson('First Aid', 'Artisan', 'Horde').teacher?.name, 'Doctor Gregory Victor');
});

test('the lesson says what to do in both languages', () => {
  const say = (name: string, level: number, max: number, language: 'en' | 'es', extra = {}) =>
    lessonText(next(name, level, max, extra)!, language);
  assert.equal(
    say('Cooking', 150, 150, 'es'),
    'Compra y lee Expert Cookbook, que vende Shandrina en Ashenvale.',
  );
  assert.equal(
    say('Fishing', 225, 225, 'en'),
    'Do the quest Nat Pagle, Angler Extreme, from Nat Pagle in Dustwallow Marsh.',
  );
  assert.equal(say('Leatherworking', 150, 150, 'es'), 'Apréndelo con Telonis en Darnassus.');
  assert.equal(
    say('Fishing', 75, 75, 'es'),
    'Apréndelo con un instructor de Fishing en una capital.',
  );
  assert.equal(
    say('Cooking', 150, 150, 'en', { faction: 'Neutral' }),
    'Buy and read Expert Cookbook.',
  );
});

test('the plan step appears only for a capped profession whose next rank is open', () => {
  assert.equal(rankStep(hero({ professions: [profession('Alchemy', 147, 150)] })), undefined);
  assert.equal(
    rankStep(hero({ level: 19, professions: [profession('Alchemy', 150, 150)] })),
    undefined,
  );
  const professions = [
    profession('Alchemy', 147, 150), profession('Fishing', 150, 150),
    profession('First Aid', 150, 150), profession('Herbalism', 153, 225),
  ];
  const { action } = rankStep(hero({ professions }), 'es')!;
  assert.equal(action.title, 'Aprende el siguiente rango de 2 profesiones');
  assert.deepEqual(
    action.groups!.map(({ entries }) => entries.map(({ name, label }) => [name, label])),
    [[['Fishing', '150 de 150'], ['First Aid', '150 de 150']], [['Alchemy', '147 de 150']]],
  );
  assert.match(action.nextStep, /También puedes aprender ya el siguiente rango de: Alchemy\.$/);
  assert.deepEqual(action.links, [{ tab: 'professions' }]);
  assert.ok(
    computedSteps(hero({ level: 60, professions }), 'raids', 'en')
      .some(({ id }) => id === 'profession-rank'),
  );
});

test('the step replaces advice to raise a capped profession and leaves the rest', () => {
  const character = hero({
    professions: [profession('Cooking', 150, 150), profession('Alchemy', 147, 150)],
  });
  const written = (title: string, category = 'route') => ({
    title, category, priority: 'low', reason: 'Reason', nextStep: 'Step', trainer: null,
    location: null, evidence: 'character-data', sourceIds: [],
  });
  const guide = normalizeGuide(
    {
      summary: 'Summary', missingInformation: [], computedSteps: {},
      actions: [
        written('Sube cocina con carne'), written('Aprende el rango Expert de Alchemy'),
        written('Sube Alchemy a 150 con hierbas'),
      ],
    },
    'model', character, '', 'es', computedSteps(character, 'leveling', 'es'),
  );
  const titles = guide.actions.map(({ title }) => title);
  assert.ok(titles.includes('Aprende el siguiente rango de Cooking'));
  assert.ok(titles.includes('Sube Alchemy a 150 con hierbas'));
  assert.ok(!titles.some((title) => /cocina|Expert/.test(title)));
  assert.ok(guide.sources.some(({ id }) => id === 'forever-professions'));
  assert.match(computedStepsPrompt, /profession-rank step/);
});

test('a profession at the cap of a lower rank is not called finished', () => {
  const correct = professionFacts(
    [profession('Cooking', 150, 150), profession('Mining', 300, 300)], 'es',
  );
  assert.equal(correct('Cooking está completa.'), 'Cooking va por 150 de 150.');
  assert.equal(correct('Cooking está al máximo.'), 'Cooking está al máximo.');
  assert.equal(correct('Mining está completa.'), 'Mining está completa.');
});

test('the professions tab tells capped, open, and locked ranks apart', () => {
  const markup = (level: number, max: number, extra: Partial<Character> = {}) =>
    renderToStaticMarkup(
      <ProfessionsTab
        character={hero({ professions: [profession('Tailoring', level, max)], ...extra })}
      />,
    );
  assert.match(markup(150, 150), /is-capped[^<]*">At the cap:[^<]*225\. Train with Georgio Bolero in Stormwind\./);
  assert.match(markup(140, 150), /profession-next ">You can already learn the next rank/);
  assert.match(markup(150, 150, { level: 15 }), /You can learn it at level 20\./);
  assert.doesNotMatch(markup(100, 150), /profession-next/);
});

test('the Leatherworking planner names the trainer of each faction', () => {
  const markup = (faction: string) =>
    renderToStaticMarkup(
      <ProfessionsTab
        character={hero({ faction, professions: [profession('Leatherworking', 100, 150)] })}
      />,
    );
  assert.match(markup('Alliance'), /Telonis · Darnassus/);
  assert.match(markup('Horde'), /Una · Thunder Bluff/);
  assert.doesNotMatch(markup('Alliance'), /Fimble/);
});
