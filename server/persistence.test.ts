import assert from 'node:assert/strict';
import test from 'node:test';
import { characterKey } from '../shared/character-path';
import { similarCharacters } from '../shared/similar-names';
import type { Character, TopSearch } from '../shared/types';
import { createApp } from './app';
import type { BlizzardClient } from './blizzard';
import { AppError } from './errors';
import type { Persistence } from './persistence';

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

const character = {
  region: 'eu',
  name: 'Sönna',
  surname: 'Vuorioinen',
  level: 60,
  class: 'Priest',
  race: 'Troll',
  faction: 'Horde',
  media: { avatar: 'https://render.worldofwarcraft.com/a.jpg' },
} as unknown as Character;

const blizzard = {
  character: async () => character,
} as unknown as BlizzardClient;

/** Counts like the Convex functions do, in memory. */
function memoryPersistence(fail = false) {
  const saved = new Map<string, Character>();
  const counts = new Map<string, number>();
  const visits = new Set<string>();
  const broken = () => Promise.reject(new Error('down'));
  const persistence: Persistence = {
    saveCharacter: async (entry) => {
      if (fail) return broken();
      saved.set(characterKey(entry), entry);
    },
    recordSearch: async (target, visitor) => {
      if (fail) return broken();
      const key = characterKey(target);
      if (!saved.has(key) || visits.has(`${visitor}|${key}`)) return false;
      visits.add(`${visitor}|${key}`);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      return true;
    },
    topSearches: async () => {
      if (fail) return broken();
      return [...counts].map(
        ([key, searches]): TopSearch => {
          const entry = saved.get(key)!;
          return {
            region: entry.region,
            name: entry.name,
            surname: entry.surname,
            level: entry.level,
            className: entry.class,
            race: entry.race,
            faction: entry.faction,
            searches,
          };
        },
      );
    },
    similarCharacters: async (target) =>
      similarCharacters(target, await persistence.topSearches()),
    recordGuideQuality: async () => undefined,
    guides: { get: async () => undefined, set: async () => undefined },
  };
  return { persistence, saved };
}

const post = (base: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/searches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

test('character keys ignore case and Unicode composition', () => {
  assert.equal(
    characterKey({ region: 'eu', name: 'Sönna', surname: 'VUORIOINEN' }),
    characterKey({ region: 'eu', name: 'Sönna', surname: 'vuorioinen' }),
  );
  assert.notEqual(
    characterKey({ region: 'us', name: 'Sönna', surname: 'Vuorioinen' }),
    characterKey({ region: 'eu', name: 'Sönna', surname: 'Vuorioinen' }),
  );
});

test('a looked-up character is stored and counted once per visitor', async () => {
  const { persistence, saved } = memoryPersistence();
  await withServer(createApp({}, blizzard, undefined, persistence), async (base) => {
    const target = { region: 'eu', name: 'sönna', surname: 'vuorioinen' };
    assert.deepEqual(await (await post(base, target)).json(), {
      counted: false,
      characters: [],
    });
    const lookup = await fetch(
      `${base}/api/character?region=eu&name=S%C3%B6nna&surname=Vuorioinen`,
    );
    assert.equal(lookup.status, 200);
    assert.equal(saved.size, 1);
    const first = await post(base, target);
    assert.equal(first.status, 202);
    const counted = await first.json();
    assert.equal(counted.counted, true);
    // The searcher gets the live list, with this search already in it.
    assert.equal(counted.characters[0].searches, 1);
    assert.equal((await (await post(base, target)).json()).counted, false);
    const top = await fetch(`${base}/api/top-searches`);
    assert.equal(top.headers.get('cache-control'), 'no-cache');
    assert.match(
      top.headers.get('vercel-cdn-cache-control') ?? '',
      /max-age=30, stale-while-revalidate=30/,
    );
    const { characters } = await top.json();
    assert.equal(characters.length, 1);
    assert.equal(characters[0].searches, 1);
    assert.equal(characters[0].name, 'Sönna');
  });
});

test('searches refuse other sites and bad input', async () => {
  const { persistence } = memoryPersistence();
  await withServer(createApp({}, blizzard, undefined, persistence), async (base) => {
    const valid = { region: 'eu', name: 'Sönna', surname: 'Vuorioinen' };
    assert.equal(
      (await post(base, valid, { 'Sec-Fetch-Site': 'cross-site' })).status,
      403,
    );
    assert.equal((await post(base, { ...valid, region: 'xx' })).status, 400);
    assert.equal((await post(base, { ...valid, name: '../x' })).status, 400);
    assert.equal(
      (
        await fetch(`${base}/api/searches`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...valid, padding: 'x'.repeat(2000) }),
        })
      ).status,
      413,
    );
  });
});

test('lookups keep working while storage is down or missing', async () => {
  const { persistence } = memoryPersistence(true);
  await withServer(createApp({}, blizzard, undefined, persistence), async (base) => {
    const lookup = await fetch(
      `${base}/api/character?region=eu&name=S%C3%B6nna&surname=Vuorioinen`,
    );
    assert.equal(lookup.status, 200);
    const search = await post(base, { region: 'eu', name: 'Sönna', surname: 'Vuorioinen' });
    assert.deepEqual(await search.json(), { counted: false });
    const top = await fetch(`${base}/api/top-searches`);
    assert.equal(top.status, 502);
    assert.equal(top.headers.get('cache-control'), 'no-store');
  });
  await withServer(createApp({}, blizzard, undefined, undefined), async (base) => {
    const top = await fetch(`${base}/api/top-searches`);
    assert.deepEqual(await top.json(), { characters: [] });
  });
});

test('a name nobody has comes back with the closest known characters', async () => {
  const { persistence, saved } = memoryPersistence();
  saved.set(characterKey(character), character);
  await persistence.recordSearch(character, 'someone');
  let code = 'BLIZZARD_NOT_FOUND';
  const failing = {
    character: async () => {
      throw new AppError(404, code, 'No profile.');
    },
  } as unknown as BlizzardClient;
  const lookup = async (store: Persistence, name: string) => {
    let body: { code: string; suggestions?: TopSearch[] } | undefined;
    await withServer(createApp({}, failing, undefined, store), async (base) => {
      const query = new URLSearchParams({ region: 'eu', name, surname: 'Vuorionen' });
      const response = await fetch(`${base}/api/character?${query}`);
      assert.equal(response.status, 404);
      body = await response.json();
    });
    return body!;
  };
  assert.deepEqual((await lookup(persistence, 'Sonna')).suggestions?.map(({ name }) => name), ['Sönna']);
  assert.ok(!('suggestions' in (await lookup(persistence, 'Thrall'))));
  assert.equal((await lookup(memoryPersistence(true).persistence, 'Sonna')).code, 'BLIZZARD_NOT_FOUND');
  code = 'TALENTS_NOT_FOUND';
  assert.ok(!('suggestions' in (await lookup(persistence, 'Sonna'))));
});
