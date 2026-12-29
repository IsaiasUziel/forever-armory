import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Character, Goal } from '../shared/types';
import { GuideTab } from '../src/components/GuideTab';
import { readPlaystyle, writePlaystyle, type SavedPlan } from '../src/lib/storage';

const branches = (...spent: [string, number][]) =>
  ({
    branches: spent.map(([name, spentPoints]) => ({ name, spentPoints, talents: [] })),
  }) as unknown as Character['specialization'];
const paladin = {
  region: 'us', slug: 'hero-tester', name: 'Hero', surname: 'Tester', class: 'Paladin',
  race: 'Dwarf', faction: 'Alliance', level: 39, equipment: [], stats: [], professions: [],
  questsInProgress: [], specialization: branches(['Holy', 17], ['Retribution', 13]),
} as unknown as Character;

const form = (character: Character, playstyle: string | null, goal: Goal = 'dungeons') => {
  const plan = {
    guide: { summary: '', actions: [], missingInformation: [], sources: [] },
    goal, language: 'en', level: character.level, done: [], savedAt: 1,
  } as unknown as SavedPlan;
  return renderToStaticMarkup(
    <GuideTab
      character={character} plan={plan} talents={null} playstyle={playstyle} aiConfigured
      onPlaystyle={() => undefined} savedSpells={[]} onSpells={() => undefined} onPlan={() => undefined}
    />,
  );
};
const selected = (html: string) => /<option[^>]* selected="">([^<]*)/.exec(html)?.[1];

test('the plan form offers every playstyle and starts from the talents', () => {
  const html = form(paladin, null);
  assert.equal(selected(html), 'From your talents: Holy healer');
  for (const name of ['Holy healer', 'Hybrid (healing and damage)', 'Shockadin (Holy damage)', 'Retribution', 'Tank'])
    assert.ok(html.includes(`>${name}</option>`), name);
  assert.equal(selected(form(paladin, 'tank')), 'Tank');
  assert.equal(selected(form(paladin, 'unknown')), 'From your talents: Holy healer');
  const tied = { ...paladin, specialization: branches(['Holy', 5], ['Protection', 5]) };
  assert.equal(selected(form(tied, null)), 'From your talents');
});

test('the plan form asks for no playstyle when it would change nothing', () => {
  assert.equal(selected(form(paladin, 'tank', 'pvp')), undefined);
  const rogue = { ...paladin, class: 'Rogue', specialization: null };
  assert.equal(selected(form(rogue, null)), undefined);
});

test('going back to the talents forgets the choice of that character only', () => {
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
    const other = { region: 'eu', slug: 'other-tester' } as const;
    writePlaystyle(paladin, 'tank');
    writePlaystyle(other, 'bear');
    assert.equal(readPlaystyle(paladin), 'tank');
    writePlaystyle(paladin, null);
    assert.equal(readPlaystyle(paladin), null);
    assert.equal(readPlaystyle(other), 'bear');
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
