import assert from 'node:assert/strict';
import test from 'node:test';
import { spellCatalogFor } from '../shared/spell-catalog';
import { highestEligibleRank, normalizeSpellSelections, selectSpellRank, suggestSpellSelections } from '../shared/spell-selections';
import type { CatalogSpell, SelectedSpell } from '../shared/types';
import { selectedSpellSchema } from './schemas';

const spells: CatalogSpell[] = [
  { key: 'heal', name: 'Heal', category: 'holy', ranks: [
    { rank: 3, level: 14, spellId: 3 },
    { rank: 1, level: 1, spellId: 1 },
    { rank: 2, level: 6, spellId: 2 },
  ] },
  { key: 'quest-spell', name: 'Quest Spell', category: 'holy', ranks: [{ rank: 1, level: 12, spellId: 4 }] },
];

test('suggestions use the highest eligible rank and never include future unlocks', () => {
  assert.equal(highestEligibleRank(spells[0], 11)?.rank, 2);
  assert.equal(highestEligibleRank(spells[0], 0), undefined);
  assert.deepEqual(suggestSpellSelections([], spells, 11), [
    { key: 'heal', name: 'Heal', rank: 2, source: 'level-suggestion' },
  ]);
  assert.equal(suggestSpellSelections([], spells, 12)[1].source, 'level-suggestion');
});

test('suggestions preserve player-reported lower ranks when leveling up', () => {
  const reported: SelectedSpell[] = [{ key: 'heal', name: 'Heal', rank: 1, source: 'player-reported' }];
  const suggested = suggestSpellSelections(reported, spells, 14);
  assert.deepEqual(suggested[0], reported[0]);
  assert.equal(suggested[1].source, 'level-suggestion');
  assert.equal(suggestSpellSelections(suggested, spells, 20)[0].rank, 1);
});

test('core training targets do not fill every spell or force every ability to maximum rank', () => {
  const targets = new Map([['heal', 1]]);
  const suggested = suggestSpellSelections([], spells, 14, targets);
  assert.deepEqual(suggested, [
    { key: 'heal', name: 'Heal', rank: 1, source: 'level-suggestion' },
  ]);
  assert.deepEqual(normalizeSpellSelections(suggested, spells, 14), suggested);
});

test('clicking an assumed rank confirms it, a lower rank overrides it, and a second click clears it', () => {
  const suggested = suggestSpellSelections([], spells, 11);
  const confirmed = selectSpellRank(suggested, spells[0], spells[0].ranks[2]);
  assert.equal(confirmed[0].source, 'player-reported');
  assert.deepEqual(selectSpellRank(confirmed, spells[0], spells[0].ranks[2]), []);
  assert.equal(selectSpellRank(suggested, spells[0], spells[0].ranks[1])[0].rank, 1);
});

test('normalization migrates legacy names, removes invalid or over-level picks, and canonicalizes suggestions', () => {
  const next = normalizeSpellSelections([
    { key: 'old-heal-key', name: 'heal', rank: 1, source: 'player-reported' },
    { key: 'heal', name: 'Forged name', rank: 20, source: 'level-suggestion' },
    { key: 'quest-spell', name: 'Quest Spell', rank: 1, source: 'player-reported' },
    { key: 'unknown', name: 'Unknown', rank: 1, source: 'player-reported' },
  ], spells, 11);
  assert.deepEqual(next, [{ key: 'heal', name: 'Heal', rank: 1, source: 'player-reported' }]);
  assert.equal(normalizeSpellSelections([
    { key: 'heal', name: 'Forged', rank: 20, source: 'level-suggestion' },
  ], spells, 11)[0].rank, 2);
  assert.deepEqual(normalizeSpellSelections(next, [], 11), []);
});

test('all class catalogs can be suggested within request limits and racial filtering', () => {
  for (const name of ['Druid', 'Hunter', 'Mage', 'Paladin', 'Priest', 'Rogue', 'Shaman', 'Warlock', 'Warrior']) {
    const catalog = spellCatalogFor(name)!;
    const suggestions = suggestSpellSelections([], catalog.spells, 60);
    assert.ok(suggestions.length > 0 && suggestions.length <= 60, name);
    assert.ok(suggestions.every((spell) => spell.source === 'level-suggestion'));
  }
  const priest = spellCatalogFor('Priest', 'Dwarf')!;
  assert.ok(!suggestSpellSelections([], priest.spells, 60).some((spell) => spell.key === 'priest-devouring-plague'));
});

test('old request payloads remain player-reported and invalid provenance is rejected', () => {
  const legacy = { key: 'heal', name: 'Heal', rank: 1 };
  assert.equal(selectedSpellSchema.parse(legacy).source, 'player-reported');
  assert.equal(selectedSpellSchema.safeParse({ ...legacy, source: 'blizzard' }).success, false);
});
