import assert from 'node:assert/strict';
import test from 'node:test';
import { writeOwnCharacters, type OwnCharacter } from '../src/lib/storage';
import { countSearch } from '../src/lib/use-top-searches';

const hero = (slug: string, region: OwnCharacter['region'] = 'us'): OwnCharacter => ({
  region, slug, name: slug, surname: 'Tester', level: 25, characterClass: 'Shaman',
});

test('opening a favorite does not count as a search', async (context) => {
  const stored = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    },
  });
  context.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  const counted: unknown[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_input: Request | string | URL, init?: RequestInit) => {
    counted.push(JSON.parse(String(init?.body)));
    return Response.json({ counted: true });
  }) as typeof fetch;
  context.after(() => {
    globalThis.fetch = realFetch;
  });
  const search = (region: string, name: string) => ({ region, name, surname: 'Tester' });

  await countSearch(hero('uzgrim'));
  assert.deepEqual(counted, [search('us', 'uzgrim')]);

  writeOwnCharacters([hero('uzgrim')]);
  await countSearch(hero('uzgrim'));
  assert.equal(counted.length, 1);

  await countSearch(hero('uzgrim', 'eu'));
  await countSearch(hero('sonna'));
  assert.deepEqual(counted.slice(1), [search('eu', 'uzgrim'), search('us', 'sonna')]);

  writeOwnCharacters([]);
  await countSearch(hero('uzgrim'));
  assert.equal(counted.length, 4);
});
