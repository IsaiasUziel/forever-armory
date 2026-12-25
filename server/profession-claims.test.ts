import assert from 'node:assert/strict';
import test from 'node:test';
import type { Language, Profession } from '../shared/types';
import { reviewGuide } from './guide';
import { professionFacts } from './profession-claims';

const profession = (name: string, level: number, max: number): Profession => ({
  id: null, name, kind: 'primary', tiers: [{ name, level, max, recipes: [] }],
});
const crafter = [
  profession('Leatherworking', 93, 150), profession('Skinning', 144, 150),
  profession('Cooking', 102, 150), profession('Fishing', 132, 150),
];
const raider = [profession('Mining', 272, 300), profession('Engineering', 300, 300)];
const check = (
  language: Language, professions: Profession[], cases: Record<string, string>,
) => {
  const withFacts = professionFacts(professions, language);
  for (const [text, expected] of Object.entries(cases)) assert.equal(withFacts(text), expected);
};
const unchanged = (texts: string[]) => Object.fromEntries(texts.map((text) => [text, text]));

test('vague Spanish claims about professions become their real levels', () => {
  check('es', crafter, {
    'Tu Leatherworking y Skinning están casi al máximo, lo que te permite recolectar pieles.':
      'Tu Leatherworking y Skinning van por 93 de 150 y 144 de 150, lo que te permite recolectar pieles.',
    'Tu nivel de pesca es alto, lo que facilita obtener pescado.':
      'Tu nivel de pesca va por 132 de 150, lo que facilita obtener pescado.',
    'Tienes Leatherworking y Skinning a niveles altos, lo que te permite crear equipo.':
      'Tienes Leatherworking y Skinning en 93 de 150 y 144 de 150, lo que te permite crear equipo.',
    'Tus profesiones principales son Leatherworking y Skinning, con niveles altos, y secundarias Cooking y Fishing.':
      'Tus profesiones principales son Leatherworking y Skinning, en 93 de 150 y 144 de 150, y secundarias Cooking y Fishing.',
    'Aprovecha tu alto nivel de pesca para vender.':
      'Aprovecha tu nivel de pesca (132 de 150) para vender.',
    'Tu nivel muy alto en Cooking ayuda.': 'Tu nivel en Cooking (102 de 150) ayuda.',
    'Skinning ya está completo (144/150).': 'Skinning va por 144 de 150.',
    'Aprovecha que tienes un nivel alto en Skinning.':
      'Aprovecha que tienes un nivel en Skinning (144 de 150).',
    'Cooking tiene un nivel bajo.': 'Cooking va por 102 de 150.',
  });
});

test('vague English claims about professions become their real levels', () => {
  check('en', crafter, {
    'Your Leatherworking and Skinning are nearly maxed, so sell the hides.':
      'Your Leatherworking and Skinning are at 93 of 150 and 144 of 150, so sell the hides.',
    'Your Fishing skill is very high.': 'Your Fishing skill is at 132 of 150.',
    'Use your high Fishing skill to earn gold.':
      'Use your Fishing skill (132 of 150) to earn gold.',
    'With Cooking close to max, sell the food.': 'With Cooking at 102 of 150, sell the food.',
    'Your high skill in Skinning helps.': 'Your skill in Skinning (144 of 150) helps.',
  });
});

test('a finished profession may be called finished', () => {
  check('es', raider, {
    'Con Ingeniería al nivel máximo, puedes fabricar bombas.':
      'Con Ingeniería al nivel máximo, puedes fabricar bombas.',
    'Tus profesiones son Minería y Ingeniería al máximo nivel.':
      'Tus profesiones son Minería y Ingeniería en 272 de 300 y 300 de 300.',
    'Minería está al máximo.': 'Minería va por 272 de 300.',
    'Ingeniería está casi al máximo.': 'Ingeniería va por 300 de 300.',
  });
});

test('other text stays as it was written', () => {
  check('es', crafter, unchanged([
    'Tu Skinning es útil y tu daño es alto.',
    'Leatherworking va por 93 de 150 y Skinning por 144 de 150.',
    'Cocina alimentos y vende excedentes a precios altos.',
    'Usa Skinning en zonas de nivel alto.',
    'Tus talentos están al máximo.',
  ]));
  check('en', crafter, unchanged([
    'Your Skinning is useful and your damage is high.',
    'Sell high quality food from Cooking.',
    'Mining is nearly maxed.',
  ]));
  check('es', [], unchanged(['Tu Skinning está casi al máximo.']));
});

test('plans are corrected in every text the AI writes', () => {
  const claim = 'Skinning está casi al máximo.';
  const { guide } = reviewGuide(
    {
      summary: claim, missingInformation: [],
      actions: [{
        title: claim, reason: claim, nextStep: claim, category: 'route', priority: 'low',
        trainer: null, location: null, evidence: 'character-data', sourceIds: [],
      }],
    },
    'model',
    { class: 'Shaman', race: 'Dwarf', faction: 'Alliance', professions: crafter }, '', 'es',
  );
  const [{ title, reason, nextStep }] = guide.actions;
  for (const text of [guide.summary, title, reason, nextStep])
    assert.equal(text, 'Skinning va por 144 de 150.');
});
