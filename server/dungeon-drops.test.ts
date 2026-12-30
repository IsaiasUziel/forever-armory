import assert from 'node:assert/strict';
import test from 'node:test';

const MONASTERY = 1;
const DEPTHS = 2;
const CHIEF = 10;
const ABBOT = 11;
const BARREL = 12;
const BELT_OF_TWO_WINGS = 10329;
const drop = (id: number, ...drops: object[]) => ({ id, sources: drops.map((entry) => ({ drop: entry })) });
const database = {
  zones: [{ id: MONASTERY, name: 'Scarlet Monastery' }, { id: DEPTHS, name: 'Blackrock Depths' }],
  npcs: [
    { id: CHIEF, name: 'Herod' }, { id: ABBOT, name: 'Scarlet Abbot' }, { id: BARREL, name: 'Guzzler' },
  ],
  items: [
    drop(1, { npcId: CHIEF, zoneId: MONASTERY }),
    drop(2, { npcId: ABBOT, zoneId: MONASTERY }),
    drop(3, { otherName: 'Trash', zoneId: MONASTERY }),
    drop(BELT_OF_TWO_WINGS, { otherName: 'Trash', zoneId: MONASTERY }),
    drop(5, { npcId: BARREL, zoneId: DEPTHS, category: 'Hurley Blackbreath' }),
  ],
};
const dungeons = [
  { id: 'library', name: 'Scarlet Monastery Library', bosses: ['Arcanist Doan'], items: [] },
  { id: 'armory', name: 'Scarlet Monastery Armory', bosses: ['Herod'], items: [] },
  { id: 'cathedral', name: 'Scarlet Monastery Cathedral', bosses: [], items: [] },
  { id: 'depths', name: 'Blackrock Depths', bosses: [], items: [] },
];

test('each drop goes to the wings where it falls and names the boss of the encounter', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) =>
    Response.json(String(url).includes('/commits/') ? { sha: 'test' } : database)) as typeof fetch;
  try {
    const { readDungeonDrops } = await import('../scripts/dungeon-drops');
    const dropsOf = await readDungeonDrops(dungeons);
    const items = (id: string) => dropsOf(id).map(({ item }) => item);
    assert.deepEqual(items('library'), [3]);
    assert.deepEqual(items('armory'), [1, 3, BELT_OF_TWO_WINGS]);
    assert.deepEqual(items('cathedral'), [2, 3, BELT_OF_TWO_WINGS]);
    assert.deepEqual(dropsOf('armory')[1].bosses, []);
    assert.deepEqual(dropsOf('depths'), [{ item: 5, bosses: ['Hurley Blackbreath'] }]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
