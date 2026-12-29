import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGuideContext, guideCacheKey, guidePromptFor, normalizeGuide } from './guide';
import { spellCatalogFor } from '../shared/spell-catalog';
import { suggestSpellSelections } from '../shared/spell-selections';
import type { Character, GuideRequest } from '../shared/types';

const character: Character = {
  id: 1, slug: 'uzgar-ashhammer', name: 'Uzgar', surname: 'Ashhammer',
  region: 'us', level: 25, race: 'Dwarf', raceId: 3, class: 'Paladin', classId: 2,
  gender: 'MALE', faction: 'Alliance', ruleset: 'Normal', averageItemLevel: null,
  equipment: [], stats: [], professions: [], questsInProgress: [],
  specialization: {
    name: 'Holy', spentPoints: 16, totalPoints: 16, unspentPoints: 0,
    talents: [], branches: [{ name: 'Holy', spentPoints: 16, talents: [] }],
  },
  media: {}, appearance: {}, source: 'blizzard', fetchedAt: new Date().toISOString(), warnings: [],
};
const request: GuideRequest = {
  character: { region: 'us', name: 'Uzgar', surname: 'Ashhammer' },
  goal: 'leveling', spellRanks: [], location: '', budgetGold: null, question: '', language: 'en',
};

test('assumed spell ranks never enter player-reported knowledge in the AI context', () => {
  const catalog = spellCatalogFor('Paladin', 'Dwarf')!;
  const suggested = suggestSpellSelections([], catalog.spells, character.level);
  const context = buildGuideContext({ ...request, spellRanks: suggested }, character);
  assert.equal(context.playerReported.selectedSpellRanks, null);
  assert.ok(context.referenceEstimates.levelBasedSpellSuggestions?.length);
  assert.equal(context.character.specialization?.unspentPoints, 0);
  assert.deepEqual(context.character.specialization?.branches, character.specialization?.branches);
});

test('the server separates reported ranks and regenerates suggested ranks from its own catalog', () => {
  const spell = spellCatalogFor('Paladin', 'Dwarf')!.spells.find((spell) => spell.name === 'Holy Light')!;
  const context = buildGuideContext({
    ...request,
    spellRanks: [
      { key: spell.key, name: 'Untrusted name', rank: 20, source: 'level-suggestion' },
      { key: 'unknown', name: 'Unknown spell', rank: 1, source: 'player-reported' },
    ],
  }, character);
  assert.equal(context.playerReported.selectedSpellRanks, null);
  const suggestion = context.referenceEstimates.levelBasedSpellSuggestions![0];
  assert.equal(suggestion.name, 'Holy Light');
  assert.ok(suggestion.rank < 20);
  assert.equal(suggestion.source, 'level-suggestion');
  const reported = buildGuideContext({ ...request, spellRanks: [{ ...suggestion, rank: 1, source: 'player-reported' }] }, character);
  assert.equal(reported.playerReported.selectedSpellRanks?.[0].rank, 1);
  assert.equal(reported.referenceEstimates.levelBasedSpellSuggestions, null);
});

test('no spell selections leave learned ranks unknown', () => {
  const context = buildGuideContext(request, character);
  assert.equal(context.playerReported.selectedSpellRanks, null);
  assert.equal(context.referenceEstimates.levelBasedSpellSuggestions, null);
});

test('guide context uses the active Holy build and current goal without recommending every assumed rank', () => {
  const all = suggestSpellSelections([], spellCatalogFor('Paladin', 'Dwarf')!.spells, 25);
  const context = buildGuideContext({ ...request, goal: 'dungeons', spellRanks: all }, character);
  assert.equal(context.referenceEstimates.trainingPriorities.build, 'Holy');
  assert.equal(context.referenceEstimates.trainingPriorities.goal, 'dungeons');
  assert.ok(!context.referenceEstimates.levelBasedSpellSuggestions?.some((spell) => spell.key === 'paladin-righteous-fury'));
  assert.equal(context.playerReported.selectedSpellRanks, null);
  assert.equal(context.referenceEstimates.levelBasedSpellSuggestions?.find((spell) => spell.key === 'paladin-redemption')?.rank, 1);
});

test('the plan language changes the prompt, the sources, and the cache key', () => {
  assert.match(guidePromptFor('es'), /Latin American Spanish/);
  assert.match(guidePromptFor('en'), /clear English/);
  assert.notEqual(
    guideCacheKey(request, character, 'm', 'visitor'),
    guideCacheKey({ ...request, language: 'es' }, character, 'm', 'visitor'),
  );
  const raw = {
    summary: 's', missingInformation: [],
    actions: [{ title: 't', category: 'route', priority: 'low', reason: 'r', nextStep: 'n', trainer: null, location: null, evidence: 'character-data', sourceIds: [] }],
  };
  assert.match(normalizeGuide(raw, 'm', character, '', 'es').sources[0].note, /Jugadores/);
});

test('quest prose stays out of the model context but zones and levels do not', () => {
  const context = buildGuideContext(request, {
    ...character,
    questsInProgress: [{ id: 128, name: 'Q', area: 'Duskwood', description: 'Long prose', experience: 5 }],
  });
  assert.deepEqual(context.character.questsInProgress, [{ id: 128, name: 'Q', area: 'Duskwood', experience: 5, level: 25 }]);
});

test('the AI and the spell step follow the playstyle the player chose', () => {
  const contextFor = (playstyle: string | null, goal: GuideRequest['goal'] = 'dungeons') =>
    buildGuideContext({ ...request, goal, playstyle }, character);
  const trainingStep = (context: ReturnType<typeof contextFor>) =>
    'computedSteps' in context
      ? context.computedSteps?.find(({ id }) => id === 'training')?.nextStep
      : undefined;

  const tank = contextFor('tank');
  assert.equal(tank.playerReported.playstyle, 'Tank');
  assert.equal(tank.referenceEstimates.trainingPriorities.build, 'Protection');
  assert.match(trainingStep(tank)!, /Righteous Fury/);
  assert.doesNotMatch(trainingStep(tank)!, /Flash of Light/);

  for (const context of [contextFor(null), contextFor('unknown'), contextFor('tank', 'pvp')]) {
    assert.equal(context.playerReported.playstyle, null);
    assert.equal(context.referenceEstimates.trainingPriorities.build, 'Holy');
  }
  assert.match(guidePromptFor('en'), /playerReported\.playstyle, when present, is the role/);
});
