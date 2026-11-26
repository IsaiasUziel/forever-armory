import assert from 'node:assert/strict';
import test from 'node:test';
import { spellCatalogFor } from '../shared/spell-catalog';
import { normalizeSpellSelections, suggestSpellSelections } from '../shared/spell-selections';
import { applyTrainingPriorities, coreTrainingTargets, trainingPrioritiesFor } from '../shared/training-priorities';
import type { Character } from '../shared/types';

export const holyCharacter: Character = {
  id: 1, slug: 'uzgar-ashhammer', name: 'Uzgar', surname: 'Ashhammer',
  region: 'us', level: 25, race: 'Dwarf', raceId: 3, class: 'Paladin', classId: 2,
  gender: 'MALE', faction: 'Alliance', ruleset: 'Normal', averageItemLevel: null,
  equipment: [], stats: [], professions: [], questsInProgress: [],
  specialization: {
    name: 'Holy', spentPoints: 16, totalPoints: 16, unspentPoints: 0,
    talents: [], branches: [{ name: 'Holy', spentPoints: 16, talents: [] }],
  },
  media: {}, appearance: {}, source: 'blizzard', fetchedAt: '', warnings: [],
};
const spells = spellCatalogFor('Paladin', 'Dwarf')!.spells;

test('Holy dungeon training prioritizes healing and group utility across spellbook tabs', () => {
  const plan = trainingPrioritiesFor(holyCharacter, 'dungeons', spells);
  const targets = coreTrainingTargets(plan);
  assert.equal(plan.available, true);
  assert.ok(targets.has('paladin-holy-light'));
  assert.ok(targets.has('paladin-flash-of-light'));
  assert.ok(targets.has('paladin-blessing-of-wisdom'));
  assert.ok(targets.has('paladin-blessing-of-kings'));
  assert.ok(!targets.has('paladin-righteous-fury'));
  assert.ok(!targets.has('paladin-seal-of-fury'));
  assert.ok(!targets.has('paladin-holy-strike'));
  assert.ok(!targets.has('paladin-consecration'));
  assert.equal(targets.get('paladin-redemption'), 1);
  const suggested = suggestSpellSelections([], spells, 25, targets);
  assert.ok(suggested.length < suggestSpellSelections([], spells, 25).length);
  assert.deepEqual(normalizeSpellSelections(suggested, spells, 25), suggested);
});

test('Holy solo leveling retains damage and PvP prioritizes control instead', () => {
  const leveling = coreTrainingTargets(trainingPrioritiesFor(holyCharacter, 'leveling', spells));
  assert.ok(leveling.has('paladin-holy-strike'));
  assert.ok(leveling.has('paladin-judgement'));
  assert.ok(leveling.has('paladin-seal-of-righteousness'));
  const pvp = coreTrainingTargets(trainingPrioritiesFor(holyCharacter, 'pvp', spells));
  assert.ok(pvp.has('paladin-hammer-of-justice'));
  assert.ok(pvp.has('paladin-blessing-of-freedom'));
  assert.ok(!pvp.has('paladin-holy-strike'));
});

test('priorities replace old bulk assumptions while preserving reported ranks in any branch', () => {
  const plan = trainingPrioritiesFor(holyCharacter, 'dungeons', spells);
  const all = suggestSpellSelections([], spells, 25);
  const reported = all.map((spell) => spell.key === 'paladin-righteous-fury'
    ? { ...spell, source: 'player-reported' as const } : spell);
  const filtered = applyTrainingPriorities(reported, plan);
  assert.equal(filtered.find((spell) => spell.key === 'paladin-righteous-fury')?.source, 'player-reported');
  assert.ok(!filtered.some((spell) => spell.key === 'paladin-holy-strike'));
  assert.equal(filtered.find((spell) => spell.key === 'paladin-redemption')?.rank, 1);
});

test('unreviewed and ambiguous builds do not silently receive a Holy policy', () => {
  const noBuild = trainingPrioritiesFor({ ...holyCharacter, specialization: null }, 'leveling', spells);
  assert.equal(noBuild.available, false);
  const hybrid = trainingPrioritiesFor({ ...holyCharacter, specialization: {
    ...holyCharacter.specialization!,
    branches: [{ name: 'Holy', spentPoints: 8, talents: [] }, { name: 'Retribution', spentPoints: 8, talents: [] }],
  } }, 'leveling', spells);
  assert.equal(hybrid.available, false);
  const warrior = trainingPrioritiesFor({ ...holyCharacter, class: 'Warrior' }, 'dungeons', spells);
  assert.equal(warrior.available, false);
  assert.deepEqual(coreTrainingTargets(warrior), new Map());
});

test('future unlocks are not suggested and Cleanse avoids redundant Purify suggestions', () => {
  const low = coreTrainingTargets(trainingPrioritiesFor({ ...holyCharacter, level: 11 }, 'dungeons', spells));
  assert.ok(!low.has('paladin-flash-of-light'));
  assert.ok(!low.has('paladin-redemption'));
  const high = coreTrainingTargets(trainingPrioritiesFor({ ...holyCharacter, level: 60 }, 'dungeons', spells));
  assert.ok(high.has('paladin-cleanse'));
  assert.ok(!high.has('paladin-purify'));
});
