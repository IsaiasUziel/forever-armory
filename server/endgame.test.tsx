import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  attunementChain,
  attunementFromLog,
  attunementProgress,
  nextPvpReward,
  PVP_REWARDS,
  reviewGear,
} from '../shared/endgame';
import { guideSourcesFor } from '../shared/sources';
import type { Character, EquipmentItem, GuideRequest } from '../shared/types';
import { EndgamePanel } from '../src/components/EndgamePanel';
import { en } from '../src/locales/en';
import { es } from '../src/locales/es';
import { BlizzardClient } from './blizzard';
import { buildGuideContext, endgamePrompt, guidePromptFor, normalizeGuide } from './guide';

const item = (slot: string, extra: Partial<EquipmentItem> = {}) =>
  ({ slot, name: `${slot} item`, quality: 'RARE', enchantments: [], ...extra }) as EquipmentItem;

const character = (extra: Partial<Character> = {}): Character => ({
  id: 1, slug: 'test-hero', name: 'Test', surname: 'Hero',
  region: 'us', level: 60, race: 'Undead', raceId: 5, class: 'Priest', classId: 5,
  gender: 'MALE', faction: 'Horde', ruleset: 'Normal', averageItemLevel: null,
  equipment: [], stats: [], professions: [], questsInProgress: [],
  specialization: null, media: {}, appearance: {}, source: 'blizzard',
  fetchedAt: '2026-12-23T00:00:00.000Z', warnings: [], ...extra,
});
const request: GuideRequest = {
  character: { region: 'us', name: 'Test', surname: 'Hero' },
  goal: 'raids', spellRanks: [], location: '', budgetGold: null, question: '', language: 'en',
};

test('attunement follows the furthest quest of the faction chain', () => {
  const fresh = attunementProgress('Horde', ['Unrelated'], []);
  assert.equal(fresh?.status, 'not-started');
  assert.equal(fresh?.next?.quest, 'Blood and Thunder');

  const active = attunementProgress('Horde', ['Blood and Thunder'], ["Warlord's Command"]);
  assert.deepEqual(
    [active?.status, active?.done, active?.next?.quest],
    ['active', 1, "Warlord's Command"],
  );

  const between = attunementProgress('Horde', ["Warlord's Command"], []);
  assert.deepEqual(
    [between?.status, between?.done, between?.next?.quest],
    ['started', 2, "Eitrigg's Wisdom"],
  );

  for (const faction of ['Alliance', 'Horde']) {
    const last = attunementChain(faction)!.at(-1)!.quest;
    assert.equal(attunementProgress(faction, [last], [])?.status, 'done', faction);
  }
  assert.equal(attunementProgress('', [], []), null);
});

test('a quest with several parts is only finished after all of them', () => {
  const parts = (count: number) =>
    attunementProgress('Alliance', Array(count).fill('The True Masters'), []);
  assert.equal(parts(5)?.next?.quest, 'The True Masters');
  assert.equal(parts(6)?.next?.quest, 'Marshal Windsor');
});

test('the quest log alone proves progress but never its absence', () => {
  assert.equal(attunementFromLog('Horde', ["Warlord's Command"])?.status, 'active');
  assert.equal(attunementFromLog('Horde', ['Unrelated']), null);
});

test('gear review names empty, weak, and unenchanted slots', () => {
  const review = reviewGear([
    item('MAIN_HAND', { twoHanded: true }),
    item('CHEST', { enchantments: ['+4 All Stats'] as EquipmentItem['enchantments'] }),
    item('HEAD', { quality: 'UNCOMMON' }),
    item('SHIRT', { quality: 'COMMON' }),
  ]);
  assert.deepEqual(review.unenchanted.map(({ slot }) => slot), ['MAIN_HAND', 'HEAD']);
  assert.deepEqual(review.upgradeFirst.map(({ slot }) => slot), ['HEAD']);
  assert.ok(!review.emptySlots.includes('OFF_HAND'));
  assert.ok(review.emptySlots.includes('NECK'));
});

test('only ranged weapons that take a scope need an enchantment', () => {
  const ranged = (subclass: string) =>
    reviewGear([item('RANGED', { details: { subclass } as EquipmentItem['details'] })]).unenchanted.length;
  assert.deepEqual(['Bow', 'Gun', 'Crossbow', 'Wand', 'Idol'].map(ranged), [1, 1, 1, 0, 0]);
  assert.equal(reviewGear([item('OFF_HAND')]).unenchanted.length, 1);
  assert.equal(reviewGear([item('SHOULDER')]).unenchanted.length, 0);
});

test('a temporary effect does not count as an enchantment', () => {
  const imbued = item('MAIN_HAND', {
    enchantments: ['Flametongue 3'], temporaryEnchantments: ['Flametongue 3'],
  });
  assert.equal(reviewGear([imbued]).unenchanted.length, 1);
  assert.equal(
    reviewGear([{ ...imbued, enchantments: ['Enchanted: Crusader', 'Flametongue 3'] }]).unenchanted.length,
    0,
  );
});

test('PvP rewards stop at the last rank and are all translated', () => {
  assert.equal(nextPvpReward(0)?.reward, 'Tabard');
  assert.equal(nextPvpReward(14), null);
  for (const reward of Object.values(PVP_REWARDS))
    assert.ok(es.endgame.rewards[reward], reward);
});

test('a single honorable kill reads in the singular', () => {
  assert.deepEqual(
    [0, 1, 2].map((count) => en.endgame.kills(count, String(count))),
    ['0 honorable kills', '1 honorable kill', '2 honorable kills'],
  );
  assert.deepEqual(
    [0, 1, 2].map((count) => es.endgame.kills(count, String(count))),
    ['0 muertes honorables', '1 muerte honorable', '2 muertes honorables'],
  );
});

function endgameClient(level: number, responses: Record<string, [unknown, number]>) {
  const requested: string[] = [];
  const reply = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth.battle.net')
      return reply({ access_token: 'test', expires_in: 3600 });
    const path = url.pathname.replace('/profile/wow/character/test-hero', '');
    requested.push(path);
    if (path === '')
      return reply({
        id: 1, name: 'Test', surname: 'Hero', level,
        race: { id: 5, name: 'Undead' }, character_class: { id: 5, name: 'Priest' },
        faction: { type: 'HORDE', name: 'Horde' }, ruleset: { id: 2, name: 'Normal' },
        gender: { type: 'MALE' },
      });
    const [value, status] = responses[path] ?? [{}, 404];
    return reply(value, status);
  };
  const client = new BlizzardClient({ clientId: 'id', clientSecret: 'secret' }, fetcher);
  return { requested, load: () => client.character('us', 'Test', 'Hero') };
}

const progress: Record<string, [unknown, number]> = {
  '/reputations': [{ reputations: [{
    faction: { id: 529, name: 'Argent Dawn' },
    standing: { raw: 3500, value: 500, max: 6000, name: 'Friendly' },
  }] }, 200],
  '/pvp-summary': [{ honorable_kills: 120, pvp_rank: 3 }, 200],
  '/quests/completed': [{ quests: [{ id: 4903, name: "Warlord's Command" }] }, 200],
};

test('reputation and PvP are read from Blizzard only at the cap', async () => {
  const capped = await endgameClient(60, progress).load();
  assert.deepEqual(capped.endgame?.reputations, [
    { name: 'Argent Dawn', standing: 'Friendly', value: 500, max: 6000 },
  ]);
  assert.deepEqual(capped.endgame?.pvp, { rank: 3, honorableKills: 120 });
  assert.equal(capped.endgame?.attunement?.next?.quest, "Eitrigg's Wisdom");

  const leveling = endgameClient(59, progress);
  assert.equal((await leveling.load()).endgame, undefined);
  for (const path of ['/reputations', '/pvp-summary'])
    assert.ok(!leveling.requested.includes(path), path);
});

test('finished quests reach the profile at any level but not the plan', async () => {
  const finished = [{ id: 4903, name: "Warlord's Command" }];
  const leveling = await endgameClient(25, progress).load();
  assert.deepEqual(leveling.completedQuests, finished);
  assert.equal(buildGuideContext(request, leveling).character.completedQuests, undefined);
  assert.equal((await endgameClient(25, {}).load()).completedQuests, undefined);
});

test('missing or unexpected level 60 data stays unknown', async () => {
  const unknown = { reputations: null, pvp: null, attunement: null };
  const missing = await endgameClient(60, {}).load();
  assert.deepEqual(missing.endgame, unknown);
  assert.equal(missing.incomplete, undefined);

  const reshaped = await endgameClient(60, {
    '/reputations': [{}, 200],
    '/pvp-summary': [{}, 200],
    '/quests/completed': [{ quests: [] }, 200],
  }).load();
  assert.deepEqual(reshaped.endgame, unknown);

  const outage = await endgameClient(60, { ...progress, '/pvp-summary': [{}, 503] }).load();
  assert.equal(outage.incomplete, true);
  assert.equal(outage.endgame?.pvp, null);
});

test('level 60 rules and sources reach the plan only at the cap', () => {
  assert.ok(guidePromptFor('en', 60).includes(endgamePrompt));
  assert.equal(guidePromptFor('en', 59), guidePromptFor('en'));
  const official = (level: number) =>
    guideSourcesFor(character({ level })).filter(({ id }) => id.startsWith('blizzard-'));
  assert.equal(official(60).length, 4);
  assert.equal(official(59).length, 0);

  const context = buildGuideContext(request, character());
  assert.equal(context.endgameReference?.onyxiaAttunement, 'unknown');
  assert.equal(context.endgameReference?.gear, null);
  assert.equal(
    buildGuideContext(request, character({ level: 59 })).endgameReference,
    undefined,
  );
});

test('plans cannot claim Blizzard published something without citing it', () => {
  const action = (sourceIds: string[]) => ({
    title: 'Prepare', reason: 'Why', nextStep: 'Next', category: 'route', priority: 'high',
    trainer: null, location: null, evidence: 'blizzard-reference', sourceIds,
  });
  const guide = normalizeGuide(
    {
      summary: 'Summary',
      actions: [action(['blizzard-raids']), action([]), action(['blizzard-invented'])],
      sources: [], missingInformation: [],
    },
    'model',
    character(),
  );
  assert.deepEqual(
    guide.actions.map(({ evidence }) => evidence),
    ['blizzard-reference', 'needs-verification', 'needs-verification'],
  );
});

test('the level 60 panel shows progress, unknowns, and nothing below the cap', () => {
  const render = (extra: Partial<Character>) =>
    renderToStaticMarkup(<EndgamePanel character={character(extra)} />);
  assert.equal(render({ level: 59 }), '');

  const unknown = render({});
  assert.ok(unknown.includes('Hyjal Summit'));
  assert.ok(unknown.includes('Weekly reset: Tuesday, 7:00 PST'));
  assert.ok(unknown.includes('Blizzard did not return this'));
  assert.ok(!unknown.includes('Starts with'));

  const known = render({
    equipment: [item('HANDS')],
    endgame: {
      reputations: [{ name: 'Argent Dawn', standing: 'Friendly', value: 500, max: 6000 }],
      pvp: { rank: 3, honorableKills: 120 },
      attunement: attunementProgress('Horde', ["Warlord's Command"], []),
    },
  });
  assert.ok(known.includes('Rank 3 · 120 honorable kills'));
  assert.ok(known.includes('2 of 12 steps'));
  assert.ok(known.includes('Eitrigg&#x27;s Wisdom'));
  assert.ok(known.includes('rank 4 reward: Necklace'));
  assert.ok(known.includes('No enchantment (1)'));
  assert.ok(known.includes('500 / 6,000'));
});
