import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { GuideAction } from '../shared/types';
import { MyCharacters } from '../src/components/MyCharacters';
import { planProgress } from '../src/lib/plan-progress';
import {
  readOwnCharacters,
  readPlan,
  writeOwnCharacters,
  writePlan,
  type OwnCharacter,
  type SavedPlan,
} from '../src/lib/storage';

const hero = (slug: string, extra: Partial<OwnCharacter> = {}): OwnCharacter => ({
  region: 'us', slug, name: slug, surname: 'Tester', level: 25, characterClass: 'Shaman', ...extra,
});
const step = (title: string): GuideAction => ({
  title, category: 'route', priority: 'high', reason: 'Why', nextStep: 'Next',
  trainer: null, location: null, evidence: 'character-data', sourceIds: [],
});
const plan = (extra: Partial<SavedPlan> = {}): SavedPlan => ({
  guide: {
    summary: 'Summary', missingInformation: [], source: 'openrouter', model: 'model',
    generatedAt: '', sources: [], actions: [step('First'), step('Second')],
  },
  goal: 'leveling', language: 'en', level: 25, done: [], savedAt: 1, ...extra,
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

const card = (character: OwnCharacter) =>
  renderToStaticMarkup(<MyCharacters characters={[character]} onRemove={() => undefined} />);

test('progress points at the first unfinished step', () => {
  const { next, ...counts } = planProgress(plan({ done: [0] }));
  assert.deepEqual(counts, { done: 1, total: 2 });
  assert.equal(next?.title, 'Second');
  assert.equal(planProgress(plan({ done: [0, 1] })).next, null);
});

test('each saved character shows where its plan is', () =>
  withStorage(() => {
    const character = hero('uzgrim');
    assert.match(card(character), /Build my plan/);
    writePlan(character, plan({ done: [0] }));
    assert.match(card(character), /1 of 2 done.*Second/);
    assert.match(card(character), /href="\/us\/uzgrim-tester\/guide"/);
    assert.doesNotMatch(card(character), /Plan made at level/);
    assert.match(card({ ...character, level: 27 }), /Plan made at level 25/);
    writePlan(character, plan({ done: [0, 1] }));
    assert.match(card(character), /Plan finished/);
  }));

test('plans of saved characters survive looking at many others', () =>
  withStorage(() => {
    writeOwnCharacters([hero('mine')]);
    writePlan(hero('mine'), plan());
    writePlan(hero('other'), plan({ savedAt: 2 }));
    for (let index = 0; index < 9; index += 1)
      writePlan(hero(`visited${index}`), plan({ savedAt: 3 + index }));
    assert.ok(readPlan(hero('mine')));
    assert.equal(readPlan(hero('other')), null);
  }));

test('damaged saved characters are ignored', () =>
  withStorage((stored) => {
    writeOwnCharacters([hero('good')]);
    const [key, value] = [...stored][0];
    stored.set(key, JSON.stringify([...JSON.parse(value), null, { region: 'us' }, { ...hero('x'), region: 'zz' }]));
    assert.deepEqual(readOwnCharacters(), [hero('good')]);
    stored.set(key, '{"not":"a list"}');
    assert.deepEqual(readOwnCharacters(), []);
  }));
