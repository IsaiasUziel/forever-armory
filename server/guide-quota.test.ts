import assert from 'node:assert/strict';
import test from 'node:test';
import type { Character } from '../shared/types';
import { createApp } from './app';
import type { BlizzardClient } from './blizzard';
import { AppError } from './errors';
import type { Persistence } from './persistence';

const env = { OPENROUTER_API_KEY: 'test' };
const character = {
  region: 'us', name: 'Thordin', surname: 'Stoneheart', slug: 'thordin-stoneheart',
  class: 'Paladin', race: 'Dwarf', faction: 'Alliance', level: 24,
  specialization: null, equipment: [], professions: [], questsInProgress: [],
  media: {}, warnings: [],
} as unknown as Character;

const blizzard = (load: () => Promise<Character>) =>
  ({ character: load }) as unknown as BlizzardClient;

const storage = (): Persistence => ({
  saveCharacter: async () => undefined,
  recordSearch: async () => false,
  topSearches: async () => [],
  similarCharacters: async () => [],
  recordGuideQuality: async () => undefined,
});

const reusedPlan = {
  get: async (key: string) => (key.startsWith('guide:') ? { summary: 'reused' } : undefined),
  set: async () => undefined,
};

async function withServer(
  app: ReturnType<typeof createApp>,
  run: (base: string) => Promise<void>,
) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.on('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
  }
}

const askPlan = (base: string) =>
  fetch(`${base}/api/guide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      character: { region: 'us', name: 'Thordin', surname: 'Stoneheart' },
      goal: 'leveling', location: '', budgetGold: null, question: '',
    }),
  });

async function withModel(
  answer: () => Response,
  run: () => Promise<void>,
) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: Request | string | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    return url.includes('openrouter.ai') ? answer() : realFetch(input, init);
  }) as typeof fetch;
  try {
    await run();
  } finally {
    globalThis.fetch = realFetch;
  }
}

test('a Blizzard outage does not spend plans', async () => {
  const down = blizzard(async () => {
    throw new AppError(502, 'BLIZZARD_UNAVAILABLE', 'down');
  });
  await withServer(createApp(env, down, undefined, storage()), async (base) => {
    for (let i = 0; i < 6; i++) assert.equal((await askPlan(base)).status, 502);
  });
});

test('a reused plan does not spend plans', async () => {
  const app = createApp(env, blizzard(async () => character), reusedPlan, storage());
  await withServer(app, async (base) => {
    for (let i = 0; i < 6; i++) {
      const response = await askPlan(base);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('ratelimit-remaining'), null);
    }
  });
});

test('failed model calls give the plan back but stay capped per day', async () => {
  let calls = 0;
  await withModel(
    () => {
      calls++;
      return Response.json({ error: { message: 'bad', code: 400 } }, { status: 400 });
    },
    async () => {
      const start = Math.ceil(Date.now() / 86_400_000) * 86_400_000;
      const realNow = Date.now;
      let minute = 0;
      Date.now = () => start + minute * 60_000;
      try {
        const app = createApp(env, blizzard(async () => character), undefined, storage());
        await withServer(app, async (base) => {
          for (; minute < 20; minute++) {
            const response = await askPlan(base);
            assert.equal((await response.json()).code, 'AI_GENERATION_FAILED');
          }
          assert.equal((await (await askPlan(base)).json()).limit, 'guide-calls-day');
        });
      } finally {
        Date.now = realNow;
      }
      assert.equal(calls, 20);
    },
  );
});

test('running out of AI credits pauses plans without spending any limit', async () => {
  const refusals = [
    [402, 'This request would exceed your available credits given your current in-flight requests.'],
    [402, 'Insufficient credits. Add more using https://openrouter.ai/settings/credits'],
    [403, 'Key limit exceeded (daily limit).'],
    [429, 'Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day'],
  ] as const;
  let calls = 0;
  await withModel(
    () => {
      const [status, message] = refusals[calls++ % refusals.length];
      return Response.json({ error: { message, code: status } }, { status });
    },
    async () => {
      const realNow = Date.now;
      const start = Math.ceil(realNow() / 86_400_000) * 86_400_000;
      let minute = 0;
      Date.now = () => start + minute * 60_000;
      try {
        const limits = { ...env, GUIDE_DAILY_LIMIT: '5' };
        const app = createApp(limits, blizzard(async () => character), undefined, storage());
        await withServer(app, async (base) => {
          for (; minute < 25; minute++) {
            const response = await askPlan(base);
            assert.equal(response.status, 503);
            assert.equal((await response.json()).code, 'AI_PAUSED');
          }
        });
      } finally {
        Date.now = realNow;
      }
    },
  );
  assert.equal(calls, 25);
});

test('saturated AI models ask to wait without spending any limit', async () => {
  let calls = 0;
  const realTimeout = globalThis.setTimeout;
  globalThis.setTimeout = ((run: () => void, ms?: number, ...rest: []) =>
    realTimeout(run, ms === 3000 || ms === 6000 ? 0 : ms, ...rest)) as typeof setTimeout;
  try {
    await withModel(
      () => {
        calls++;
        return Response.json({ error: { message: 'Provider returned error', code: 429 } }, { status: 429 });
      },
      async () => {
        const limits = { ...env, GUIDE_DAILY_LIMIT: '2' };
        const app = createApp(limits, blizzard(async () => character), undefined, storage());
        await withServer(app, async (base) => {
          for (let i = 0; i < 6; i++) {
            const response = await askPlan(base);
            assert.equal(response.status, 503);
            assert.equal((await response.json()).code, 'AI_BUSY');
          }
        });
      },
    );
  } finally {
    globalThis.setTimeout = realTimeout;
  }
  assert.equal(calls, 18);
});

test('plan requests count as character lookups', async () => {
  const app = createApp(env, blizzard(async () => character), reusedPlan, storage());
  await withServer(app, async (base) => {
    for (let i = 0; i < 20; i++) assert.equal((await askPlan(base)).status, 200);
    const refused = await askPlan(base);
    assert.equal(refused.status, 429);
    assert.equal((await refused.json()).limit, 'character-min');
  });
});

test('an incomplete profile is served but never cached', async () => {
  const app = createApp({}, blizzard(async () => ({ ...character, incomplete: true })), undefined, undefined);
  await withServer(app, async (base) => {
    const response = await fetch(`${base}/api/character?region=us&name=Thordin&surname=Stoneheart`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  });
  const whole = createApp({}, blizzard(async () => character), undefined, undefined);
  await withServer(whole, async (base) => {
    const response = await fetch(`${base}/api/character?region=us&name=Thordin&surname=Stoneheart`);
    assert.match(response.headers.get('cache-control') ?? '', /s-maxage=60/);
  });
});
