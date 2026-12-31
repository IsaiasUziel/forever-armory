import assert from 'node:assert/strict';
import test from 'node:test';
import { computedSteps } from '../shared/computed-steps';
import type { Character } from '../shared/types';
import { createApp } from './app';
import type { BlizzardClient } from './blizzard';
import { reviewGuide } from './guide';
import type { GuideQualityRecord } from './guide-quality';
import type { Persistence } from './persistence';

const hero = {
  region: 'us', name: 'Test', surname: 'Hero', slug: 'test-hero', level: 60,
  class: 'Paladin', race: 'Undead', faction: 'Horde', specialization: null,
  equipment: [{ slot: 'HEAD', name: 'Helm', quality: 'UNCOMMON', enchantments: [], stats: [] }],
  stats: [], professions: [], questsInProgress: [], media: {}, warnings: [],
} as unknown as Character;

const written = (extra: Record<string, unknown> = {}) => ({
  title: 'Something else', category: 'route', priority: 'medium', reason: 'Reason',
  nextStep: 'Next', trainer: null, location: null, evidence: 'character-data',
  sourceIds: [], ...extra,
});
const note = { priority: 'medium', reason: 'Why' };
const answer = {
  computedSteps: { upgrade: note },
  summary: 'Summary',
  actions: [
    written({ title: 'Raid The Barrow Deeps' }),
    written({ category: 'training', trainer: 'Made Up', sourceIds: ['invented', 'forever-api'] }),
  ],
  missingInformation: ['Requirements of The Barrow Deeps', 'Current zone'],
};

const expected = {
  delivered: 1, failed: 0, actionsWritten: 3, actionsDropped: 1,
  stepsExpected: 2, stepsSkipped: 1, evidenceCorrected: 1, trainersRemoved: 1,
  sourcesRemoved: 1, gapsRemoved: 1,
};

test('every correction to a plan is counted', () => {
  const { quality } = reviewGuide(answer, 'model', hero, '', 'en', computedSteps(hero, 'raids', 'en'));
  assert.deepEqual(quality, expected);
});

test('a plan that needs no corrections counts none', () => {
  const { quality } = reviewGuide(
    {
      summary: 'Summary', missingInformation: ['Current zone'],
      actions: [], computedSteps: { upgrade: note, 'first-raid': note },
    },
    'model', hero, '', 'en', computedSteps(hero, 'raids', 'en'),
  );
  assert.deepEqual(quality, {
    ...expected, actionsWritten: 2, actionsDropped: 0, stepsSkipped: 0,
    evidenceCorrected: 0, trainersRemoved: 0, sourcesRemoved: 0, gapsRemoved: 0,
  });
});

const modelAnswer = (content: object = answer) => {
  const chunk = (delta: object, finish: string | null) =>
    `data: ${JSON.stringify({
      id: 'x', object: 'chat.completion.chunk', created: 1, model: 'nvidia/nemotron-3.5-super-vl:free',
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`;
  return new Response(
    `${chunk({ role: 'assistant', content: JSON.stringify(content) }, null)}${chunk({}, 'stop')}data: [DONE]\n\n`,
    { headers: { 'Content-Type': 'text/event-stream' } },
  );
};

async function askPlan(
  respond: (request: Request) => Response | Promise<Response>,
  recordGuideQuality: Persistence['recordGuideQuality'],
  stored?: unknown,
  { character = hero, question = 'Private question' } = {},
) {
  const persistence: Persistence = {
    saveCharacter: async () => undefined,
    recordSearch: async () => false,
    topSearches: async () => [],
    similarCharacters: async () => [],
    recordGuideQuality,
  };
  const client = { character: async () => character } as unknown as BlizzardClient;
  const store = { get: async () => stored, set: async () => undefined };
  const server = createApp({ OPENROUTER_API_KEY: 'test' }, client, store, persistence)
    .listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.on('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: Request | string | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    return url.includes('openrouter.ai')
      ? respond(new Request(input, init))
      : realFetch(input, init);
  }) as typeof fetch;
  try {
    return await realFetch(`http://127.0.0.1:${address.port}/api/guide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        character: { region: 'us', name: 'Test', surname: 'Hero' },
        goal: 'raids', location: 'Secret Place', budgetGold: null, question,
      }),
    });
  } finally {
    globalThis.fetch = realFetch;
    server.close();
  }
}

test('a delivered plan is recorded without anything about the player', async () => {
  const records: GuideQualityRecord[] = [];
  const response = await askPlan(() => modelAnswer(), async (record) => void records.push(record));
  assert.equal(response.status, 200);
  assert.deepEqual(records, [
    { model: 'nvidia/nemotron-3.5-super-vl:free', goal: 'raids', maxLevel: true, counters: expected },
  ]);
  assert.ok(!(await response.text()).includes('stepsSkipped'));
});

test('the model has to explain every computed step', async () => {
  let required: string[] = [];
  const response = await askPlan(async (request) => {
    const { response_format: format } = await request.json();
    assert.equal(format.json_schema.strict, true);
    required = format.json_schema.schema.properties.computedSteps.required;
    return modelAnswer();
  }, async () => undefined);
  assert.equal(response.status, 200);
  assert.deepEqual(required, computedSteps(hero, 'raids', 'en').map(({ id }) => id));
});

test('talent advice for a finished build is dropped unless the player asked something', async () => {
  const character = {
    ...hero,
    specialization: {
      name: 'Holy', spentPoints: 51, totalPoints: 51, unspentPoints: 0, branches: [], talents: [],
    },
  };
  const talentAnswer = () =>
    modelAnswer({
      ...answer,
      actions: [written({ title: 'Review your talents', category: 'talents' })],
    });
  for (const [question, dropped] of [['', 1], ['Should I move to Protection?', 0]] as const) {
    const records: GuideQualityRecord[] = [];
    const response = await askPlan(
      talentAnswer, async (record) => void records.push(record), undefined, { character, question },
    );
    assert.equal((await response.text()).includes('Review your talents'), !dropped);
    assert.equal(records[0].counters.actionsDropped, dropped);
  }
});

test('a failed model call is recorded once and a reused plan is not', async () => {
  const records: GuideQualityRecord[] = [];
  const record = async (entry: GuideQualityRecord) => void records.push(entry);
  const failed = await askPlan(
    () => Response.json({ error: { message: 'bad', code: 400 } }, { status: 400 }),
    record,
  );
  assert.equal(failed.status, 502);
  assert.deepEqual(records.map(({ counters }) => [counters.failed, counters.delivered]), [[1, 0]]);
  assert.equal((await askPlan(() => modelAnswer(), record, { summary: 'stored' })).status, 200);
  assert.equal(records.length, 1);
});

test('a plan is delivered even when its quality cannot be recorded', async () => {
  const response = await askPlan(() => modelAnswer(), () => Promise.reject(new Error('down')));
  assert.equal(response.status, 200);
});
