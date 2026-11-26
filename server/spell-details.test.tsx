import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { spellCatalogFor } from '../shared/spell-catalog';
import { SpellDetailsButton, SpellRankDescription } from '../src/components/SpellDetailsButton';

const light = spellCatalogFor('Paladin', 'Dwarf')!.spells.find((spell) => spell.key === 'paladin-holy-light')!;

test('each rank exposes its own healing and mana reference rather than the maximum rank tooltip', () => {
  const rank3 = light.ranks.find((rank) => rank.rank === 3)!;
  const rank4 = light.ranks.find((rank) => rank.rank === 4)!;
  assert.ok(rank3.description && rank4.description);
  assert.notEqual(rank3.description, rank4.description);
  assert.notEqual(rank3.cost, rank4.cost);
  const html = renderToStaticMarkup(<SpellRankDescription spell={light} rank={rank3} build="test" />);
  assert.ok(html.includes(rank3.description));
  assert.ok(html.includes(rank3.cost!));
  assert.ok(!html.includes(rank4.description));
  assert.ok(html.includes('not the gold cost to train'));
});

test('missing rank metadata is disclosed and external description text is escaped', () => {
  const rank = { rank: 1, level: 1, spellId: 635 };
  const missing = renderToStaticMarkup(<SpellRankDescription spell={light} rank={rank} />);
  assert.ok(missing.includes('No description is available'));
  const injected = renderToStaticMarkup(<SpellRankDescription spell={light} rank={{ ...rank, description: '<script>alert(1)</script>' }} />);
  assert.ok(!injected.includes('<script>'));
  assert.ok(injected.includes('&lt;script&gt;'));
});

test('future ranks remain focusable for inspection but are marked unavailable for selection', () => {
  const html = renderToStaticMarkup(<SpellDetailsButton spell={light} rank={light.ranks.at(-1)!} locked />);
  assert.ok(html.includes('aria-disabled="true"'));
  assert.ok(!html.includes(' disabled=""'));
  assert.ok(html.includes('Holy Light, rank'));
});
