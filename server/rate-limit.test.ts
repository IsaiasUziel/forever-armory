import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request } from 'express';
import type { Character, Guide, GuideRequest } from '../shared/types';
import { createApp } from './app';
import { BlizzardClient } from './blizzard';
import { AppError } from './errors';
import { GuideService } from './guide';
import { clientKey, consumeAll, ipBlock, RateLimiter, type SharedStore } from './rate-limit';

const rule = { name: 'test', limit: 2, windowSeconds: 60 };
const isLimited = (error: unknown) =>
  error instanceof AppError && error.status === 429 && error.code === 'RATE_LIMITED';

function memoryStore(): SharedStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (key) => data.get(key),
    set: async (key, value) => void data.set(key, value),
  };
}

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
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('limits are per client and reset with the window', async () => {
  let now = 0;
  const limiter = new RateLimiter(undefined, () => now);
  await limiter.consume(rule, 'a');
  await limiter.consume(rule, 'a');
  await assert.rejects(limiter.consume(rule, 'a'), isLimited);
  await limiter.consume(rule, 'b');
  now = 60_000;
  await limiter.consume(rule, 'a');
});

test('a concurrent burst cannot exceed the limit on one instance', async () => {
  const limiter = new RateLimiter(memoryStore());
  const results = await Promise.allSettled(
    Array.from({ length: 20 }, () =>
      limiter.consume({ ...rule, shared: true }, 'a'),
    ),
  );
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 2);
});

test('shared and global limits span instances', async () => {
  const store = memoryStore();
  const shared = { ...rule, shared: true, global: true };
  await new RateLimiter(store).consume(shared, 'a');
  await new RateLimiter(store).consume(shared, 'b');
  await assert.rejects(new RateLimiter(store).consume(shared, 'c'), isLimited);
});

test('a failing shared store still leaves the local limit in force', async () => {
  const limiter = new RateLimiter({
    get: async () => { throw new Error('down'); },
    set: async () => { throw new Error('down'); },
  });
  const shared = { ...rule, shared: true };
  await limiter.consume(shared, 'a');
  await limiter.consume(shared, 'a');
  await assert.rejects(limiter.consume(shared, 'a'), isLimited);
});

test('client keys hide the address and ignore spoofable headers off Vercel', () => {
  const request = (ip: string, header?: string) =>
    ({ headers: header ? { 'x-real-ip': header } : {}, socket: { remoteAddress: ip } }) as unknown as Request;
  assert.equal(clientKey(request('1.2.3.4', '9.9.9.9'), {}), clientKey(request('1.2.3.4'), {}));
  assert.equal(
    clientKey(request('127.0.0.1', '9.9.9.9'), { VERCEL: '1' }),
    clientKey(request('9.9.9.9'), {}),
  );
  assert.ok(!clientKey(request('1.2.3.4'), {}).includes('1.2.3.4'));
  assert.equal(ipBlock('2001:db8:1:2:aaaa::1'), ipBlock('2001:0db8:0001:0002::ffff'));
  assert.notEqual(ipBlock('2001:db8:1:2::1'), ipBlock('2001:db8:1:3::1'));
  assert.equal(ipBlock('::ffff:1.2.3.4'), '1.2.3.4');
});

test('routes answer 429 with Retry-After and never cache the refusal', async () => {
  await withServer(createApp({}), async (base) => {
    const statuses: number[] = [];
    let last!: Response;
    for (let i = 0; i < 21; i++) {
      last = await fetch(`${base}/api/character?region=us&name=Bob&surname=Smith`);
      statuses.push(last.status);
    }
    assert.ok(statuses.slice(0, 20).every((status) => status === 503));
    assert.equal(last.status, 429);
    assert.ok(Number(last.headers.get('retry-after')) > 0);
    assert.equal(last.headers.get('cache-control'), 'no-store');
    assert.equal((await fetch(`${base}/api/spells?region=us&class=Paladin`)).status, 200);
  });
});

test('cross-site plan requests and malformed URLs are refused', async () => {
  await withServer(createApp({}), async (base) => {
    const response = await fetch(`${base}/api/guide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
      body: '{}',
    });
    assert.equal(response.status, 403);
    assert.equal((await fetch(`${base}/api/viewer-assets/%zz`)).status, 400);
  });
});

test('an unexpected Blizzard payload is an upstream failure, not bad input', async () => {
  const client = new BlizzardClient({ clientId: 'a', clientSecret: 'b' }, (async (input: unknown) =>
    Response.json(
      String(input).includes('oauth') ? { access_token: 't', expires_in: 3600 } : { surprise: true },
    )) as unknown as typeof fetch);
  await withServer(createApp({}, client), async (base) => {
    const response = await fetch(`${base}/api/character?region=us&name=Bob&surname=Smith`);
    assert.equal(response.status, 502);
    assert.equal((await response.json()).code, 'UPSTREAM_ERROR');
  });
});

test('missing Blizzard resources are remembered and parallel calls are shared', async () => {
  let calls = 0;
  const seen: URL[] = [];
  const client = new BlizzardClient({ clientId: 'a', clientSecret: 'b' }, (async (input: unknown) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth.battle.net')
      return Response.json({ access_token: 't', expires_in: 3600 });
    calls++;
    seen.push(url);
    return new Response(null, { status: 404 });
  }) as unknown as typeof fetch);
  await Promise.allSettled([client.request('kr', '/x'), client.request('kr', '/x')]);
  await assert.rejects(client.request('kr', '/x'));
  assert.equal(calls, 1);
  assert.equal(seen[0].searchParams.get('locale'), 'en_US');
});

test('an unchanged plan is reused and changed input is not', async () => {
  let generated = 0;
  let charged = 0;
  const guide = { summary: 'ok' } as Guide;
  const generator = async () => {
    generated++;
    return guide;
  };
  const charge = async () => void charged++;
  const character = {
    class: 'Paladin', race: 'Dwarf', level: 17, specialization: null, questsInProgress: [], equipment: [], professions: [],
    fetchedAt: '2026-01-01',
  } as unknown as Character;
  const input: GuideRequest = {
    character: { region: 'us', name: 'A', surname: 'B' },
    goal: 'leveling', spellRanks: [], location: '', budgetGold: null, question: '', language: 'en',
  };
  const store = memoryStore();
  const service = new GuideService(store, generator);
  await Promise.all([
    service.generate(input, character, 'k', 'm', 'visitor', charge),
    service.generate(input, character, 'k', 'm', 'visitor', charge),
  ]);
  await service.generate(input, { ...character, fetchedAt: '2026-02-02' }, 'k', 'm', 'visitor', charge);
  await new GuideService(store, generator).generate(input, character, 'k', 'm', 'visitor', charge);
  assert.equal(generated, 1);
  assert.equal(charged, 1);
  await service.generate(input, { ...character, level: 18 }, 'k', 'm', 'visitor', charge);
  assert.equal(generated, 2);
});

test('a plan is only reused for the visitor who asked for it', async () => {
  let generated = 0;
  const generator = async () => ({ summary: `plan ${++generated}` }) as Guide;
  const character = {
    class: 'Paladin', race: 'Dwarf', level: 17, specialization: null, questsInProgress: [], equipment: [], professions: [],
  } as unknown as Character;
  const input: GuideRequest = {
    character: { region: 'us', name: 'A', surname: 'B' },
    goal: 'leveling', spellRanks: [], location: '', budgetGold: null, question: '', language: 'en',
  };
  const service = new GuideService(memoryStore(), generator);
  const ask = (visitor: string) => service.generate(input, character, 'k', 'm', visitor);
  const plans = await Promise.all([ask('ana'), ask('leo'), ask('ana')]);
  assert.deepEqual(plans.map(({ summary }) => summary), ['plan 1', 'plan 2', 'plan 1']);
  assert.equal((await ask('leo')).summary, 'plan 2');
});

test('a refunded use can be spent again, here and on other instances', async () => {
  const store = memoryStore();
  const shared = { ...rule, shared: true };
  const limiter = new RateLimiter(store);
  await limiter.consume(shared, 'a');
  await limiter.consume(shared, 'a');
  await limiter.refund(shared, 'a');
  assert.equal((await new RateLimiter(store).consume(shared, 'a')).remaining, 0);
  await assert.rejects(() => limiter.consume(shared, 'a'), isLimited);
});

test('recipe icons cannot drain the Blizzard allowance of the whole armory', async () => {
  let calls = 0;
  const client = new BlizzardClient({ clientId: 'a', clientSecret: 'b' }, (async (input: unknown) => {
    if (String(input).includes('oauth'))
      return Response.json({ access_token: 't', expires_in: 3600 });
    calls++;
    return new Response(null, { status: 404 });
  }) as unknown as typeof fetch);
  let now = Date.parse('2026-01-01T00:00:00Z');
  const realNow = Date.now;
  Date.now = () => now;
  try {
    await withServer(createApp({}, client), async (base) => {
      let last = 0;
      for (let i = 0; i < 60; i++) {
        if (i === 30) now += 60_000;
        const ids = Array.from({ length: 80 }, (_, k) => i * 80 + k + 1).join(',');
        last = (await fetch(`${base}/api/recipe-icons?region=us&ids=${ids}`)).status;
      }
      assert.equal(last, 429);
      assert.equal(calls, 40 * 80);
    });
  } finally {
    Date.now = realNow;
  }
});

test('a limit reports what is left and says which limit was hit', async () => {
  const limiter = new RateLimiter(undefined, () => 0);
  const rule = { name: 'guide-window', limit: 2, windowSeconds: 600 };
  assert.deepEqual(await limiter.consume(rule, 'a'), { remaining: 1, resetSeconds: 600 });
  const day = { name: 'guide-day', limit: 15, windowSeconds: 86400 };
  assert.deepEqual(await consumeAll(limiter, 'a', [rule, day]), { remaining: 0, resetSeconds: 600 });
  await assert.rejects(
    () => limiter.consume(rule, 'a'),
    (error: AppError) => error.limit === 'guide-window' && error.retryAfterSeconds === 600,
  );
});
