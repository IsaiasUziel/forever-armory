import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from './app';
import { normalizeGuide } from './guide';

test('API validates inputs and discloses missing credentials', async () => {
  const server = createApp({}).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.on('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const status = await fetch(`${base}/api/status`);
    assert.equal(status.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await status.json(), {
      blizzardConfigured: false,
      aiConfigured: false,
      model: 'particle-ai/particle-1:free',
    });
    assert.equal(
      (await fetch(`${base}/api/character?region=evil&name=Bob&surname=Smith`))
        .status,
      400,
    );
    assert.equal(
      (await fetch(`${base}/api/character?region=us&name=..%2F&surname=Smith`))
        .status,
      400,
    );
    const lookup = await fetch(
      `${base}/api/character?region=us&name=Bob&surname=Smith`,
    );
    assert.equal(lookup.status, 503);
    assert.equal((await lookup.json()).code, 'BLIZZARD_NOT_CONFIGURED');
    assert.equal(
      (await fetch(`${base}/api/talent-trees?region=us&class=..%2Findex`)).status,
      400,
    );
    for (const ids of ['3,2', '1,1', '0', 'abc', Array.from({ length: 81 }, (_, i) => i + 1).join(',')])
      assert.equal(
        (await fetch(`${base}/api/recipe-icons?region=us&ids=${ids}`)).status,
        400,
        ids,
      );
    assert.equal(
      (await fetch(`${base}/api/recipe-icons?region=us&ids=1353,1356`)).status,
      503,
    );
    const trees = await fetch(`${base}/api/talent-trees?region=us&class=Paladin`);
    assert.equal(trees.status, 503);
    assert.equal(
      (await fetch(`${base}/api/game-art/talents/12345.jpg`)).status,
      400,
    );
    const spells = await fetch(`${base}/api/spells?region=us&class=Paladin`);
    assert.equal(spells.status, 200);
    const spellData = await spells.json();
    assert.equal(spellData.available, true);
    assert.ok(spellData.spells.length >= 25);
    assert.ok(spellData.tabs.length > 0);
    assert.equal(spellData.spells[0].ranks[0].level, 1);
    assert.equal(typeof spellData.build, 'string');
    const light = spellData.spells.find((spell: { key: string }) => spell.key === 'paladin-holy-light');
    assert.ok(light.ranks[0].description);
    assert.ok(light.ranks[0].cost);
    assert.notEqual(light.ranks[0].description, light.ranks[1].description);
    const warrior = await fetch(`${base}/api/spells?region=us&class=Warrior`);
    assert.equal(warrior.status, 200);
    const warriorData = await warrior.json();
    assert.equal(warriorData.available, true);
    assert.ok(warriorData.spells.length > 0);
    const unknown = await fetch(`${base}/api/spells?region=us&class=Bard`);
    assert.equal(unknown.status, 200);
    const unknownData = await unknown.json();
    assert.equal(unknownData.available, false);
    assert.deepEqual(unknownData.spells, []);
    const dwarfPriest = await fetch(
      `${base}/api/spells?region=us&class=Priest&race=Dwarf`,
    );
    assert.equal(dwarfPriest.status, 200);
    const dwarfPriestData = await dwarfPriest.json();
    assert.equal(dwarfPriestData.available, true);
    assert.ok(
      dwarfPriestData.spells.some(
        (spell: { key: string }) => spell.key === 'priest-desperate-prayer',
      ),
    );
    assert.ok(
      !dwarfPriestData.spells.some(
        (spell: { key: string }) => spell.key === 'priest-devouring-plague',
      ),
    );
    assert.equal(
      (await fetch(`${base}/api/spells?region=us`)).status,
      400,
    );
    const body = {
      character: { region: 'us', name: 'Uzgrim', surname: 'Ashforge' },
      goal: 'leveling',
      spellRanks: [],
      location: '',
      budgetGold: null,
      question: '',
    };
    const guide = await fetch(`${base}/api/guide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(guide.status, 503);
    assert.equal((await guide.json()).code, 'AI_NOT_CONFIGURED');
    const invalid = await fetch(`${base}/api/guide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, budgetGold: -2 }),
    });
    assert.equal(invalid.status, 400);
    const oversized = await fetch(`${base}/api/guide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, question: 'x'.repeat(30000) }),
    });
    assert.equal(oversized.status, 413);
    const malformed = await fetch(`${base}/api/guide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad',
    });
    assert.equal(malformed.status, 400);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});

test('AI output is schema-checked and unknown citations are removed', () => {
  const raw = {
    summary: 'A short plan.',
    actions: [
      {
        title: 'Train at the class trainer',
        category: 'training',
        priority: 'high',
        reason: 'A reason.',
        nextStep: 'A next step.',
        trainer: null,
        location: null,
        evidence: 'character-data',
        sourceIds: ['forever-paladin', 'invented-source'],
      },
    ],
    missingInformation: [],
  };
  const guide = normalizeGuide(raw, 'test-model', { class: 'Paladin', race: 'Dwarf', faction: 'Alliance' });
  assert.equal(guide.source, 'openrouter');
  assert.deepEqual(guide.actions[0].sourceIds, ['forever-paladin']);
  assert.equal(guide.actions[0].evidence, 'needs-verification');
  assert.throws(() =>
    normalizeGuide({ summary: 'Invalid', actions: [] }, 'test-model', { class: 'Paladin', race: 'Dwarf', faction: 'Alliance' }),
  );
});
