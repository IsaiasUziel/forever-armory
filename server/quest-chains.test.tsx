import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { earlierSteps, readChainStep, type SiteQuest } from '../scripts/quest-reader';
import type { GearCatalog, Way } from '../shared/gear-upgrades';
import { nextStep, type ChainStep, type QuestChains } from '../shared/quest-chains';
import chainData from '../shared/quest-chains.json';
import rewards from '../shared/gear-upgrades/quest-rewards.json';
import type { Character } from '../shared/types';
import { useWayText } from '../src/lib/use-way-text';

const REWARD = 9;
const step = (name: string, extra: Partial<ChainStep> = {}): ChainStep => ({ name, ...extra });
const chainsOf = (path: number[][], steps: Record<string, ChainStep>): QuestChains => ({
  build: '1', generatedAt: '', steps, chains: { [REWARD]: path },
});
const three = chainsOf([[1], [2], [3]], {
  1: step('First Part', { giver: 'Test Giver', zone: 'Wetlands' }),
  2: step('Second Part', { zone: 'Desolace' }),
  3: step('Third Part'),
});
const player = (done: number[] = [], active: number[] = []) =>
  ({
    level: 40, race: 'Dwarf', class: 'Shaman', faction: 'Alliance',
    completedQuests: done.map((id) => ({ id, name: '' })),
    questsInProgress: active.map((id) => ({ id, name: '' })),
  }) as unknown as Character;

test('starts at the first step and moves on with what the character has done', () => {
  assert.deepEqual(nextStep(three, REWARD, player()), {
    name: 'First Part', giver: 'Test Giver', zone: 'Wetlands', inLog: false, started: false, left: 3,
  });
  const next = nextStep(three, REWARD, player([1]))!;
  assert.deepEqual([next.name, next.started, next.left], ['Second Part', true, 2]);
  assert.equal(nextStep(three, REWARD, player([1, 2, 3])), null);
});

test('forgives skipped steps before the last one done', () => {
  assert.equal(nextStep(three, REWARD, player([2]))?.name, 'Third Part');
  assert.equal(nextStep(three, REWARD, player([3])), null);
});

test('points at the step that is already in the log', () => {
  const next = nextStep(three, REWARD, player([], [2]))!;
  assert.deepEqual([next.name, next.inLog, next.left], ['Second Part', true, 2]);
});

test('asks for every quest of a step, but only one of those that share a name', () => {
  const both = chainsOf([[1, 2]], { 1: step('One Errand'), 2: step('Other Errand') });
  assert.equal(nextStep(both, REWARD, player([1]))?.name, 'Other Errand');
  const variants = chainsOf([[1, 2]], { 1: step('Same Errand'), 2: step('Same Errand') });
  assert.equal(nextStep(variants, REWARD, player([1])), null);
});

test('leaves out the steps of another faction, race or class', () => {
  const mixed = chainsOf([[1], [2, 3], [4]], {
    1: step('Horde Part', { faction: 'Horde' }),
    2: step('Troll Part', { races: ['Troll'] }),
    3: step('Mage Part', { classes: ['Mage'] }),
    4: step('Open Part'),
  });
  const next = nextStep(mixed, REWARD, player())!;
  assert.deepEqual([next.name, next.left], ['Open Part', 1]);
});

test('claims nothing without a chain or without the finished quests', () => {
  assert.equal(nextStep(three, 8, player([1])), null);
  assert.equal(nextStep(three, REWARD, { ...player(), completedQuests: undefined }), null);
});

function Facts({ chains, character, inLog }: { chains: QuestChains | null; character: Character; inLog?: boolean }) {
  const quests: GearCatalog['quests'] = {
    [REWARD]: { name: 'Third Part', level: 40, minLevel: 30, after: { ids: [3], name: 'Third Part' } },
  };
  const { facts } = useWayText({ quests, dungeons: {} }, character, chains);
  const way: Way = {
    source: { kind: 'quest', quest: REWARD }, group: 'effort', fromLevel: null, after: 'Third Part', inLog,
  };
  return facts(way, false).join(' | ');
}
const facts = (chains: QuestChains | null, character: Character, inLog?: boolean) =>
  renderToStaticMarkup(<Facts {...{ chains, character, inLog }} />);

test('tells the player where to go next in the chain', () => {
  assert.equal(
    facts(three, player()),
    'Start with the quest First Part, from Test Giver, in Wetlands | 3 steps left before this quest',
  );
  assert.equal(
    facts(three, player([1])),
    'Continue with the quest Second Part, in Desolace | 2 steps left before this quest',
  );
  assert.equal(
    facts(three, player([1], [2])),
    'Finish Second Part, which is in your quest log | 2 steps left before this quest',
  );
  assert.equal(facts(three, player([2])), 'Comes after another quest with the same name');
  assert.equal(facts(three, player(), true), '');
});

test('keeps the previous quest while the chain is unknown', () => {
  assert.equal(
    facts(null, player()),
    'We do not know where it starts | Comes after another quest with the same name',
  );
});

const page = (extra: Partial<SiteQuest>): SiteQuest => ({
  n: 'Third Part', l: 40, m: 30, x: 0, y: '', c: '', money: 0, cat: { n: '', g: '' },
  side: 'Both factions', class: null, choose: [], get: [], ...extra,
});

test('reads the steps before a quest and where each one starts', () => {
  const steps = [[{ i: 1, n: 'First Part' }], [{ i: 9, n: 'Third Part' }], [{ i: 10, n: 'Later' }]];
  assert.deepEqual(earlierSteps(page({ chain: { steps, here: 9 } })), [steps[0]]);
  assert.deepEqual(earlierSteps(page({})), []);
  assert.deepEqual(
    readChainStep(page({ side: 'Horde', class: 'Mage, Rogue', start: { n: 'Test Giver', z: 'Durotar' } })),
    { name: 'Third Part', giver: 'Test Giver', zone: 'Durotar', faction: 'Horde', classes: ['Mage', 'Rogue'] },
  );
  const zones: SiteQuest['zones'] = [
    { n: 'Wetlands', p: [[1, 2, 'Goal', 2]] }, { n: 'Desolace', p: [[3, 4, '', 1]] },
  ];
  assert.equal(readChainStep(page({ zones })).zone, 'Desolace');
});

test('the generated chains match the gear quests and name every step', () => {
  const { chains, steps } = chainData as unknown as QuestChains;
  const { quests } = rewards as unknown as GearCatalog;
  assert.deepEqual(
    Object.keys(chains).sort(), Object.keys(quests).filter((id) => quests[id].after).sort(),
  );
  for (const [id, path] of Object.entries(chains)) {
    assert.deepEqual(path.at(-1), quests[id].after!.ids, id);
    assert.ok(path.flat().every((earlier) => steps[earlier]?.name), id);
  }
});
