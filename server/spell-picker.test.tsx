import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { spellCatalogFor } from '../shared/spell-catalog';
import { trainingPrioritiesFor } from '../shared/training-priorities';
import { SpellPicker } from '../src/components/SpellPicker';
import type { SpellCatalogState } from '../src/lib/use-spell-catalog';
import { holyCharacter } from './training-priorities.test';

const { tabs, spells, note } = spellCatalogFor('Paladin', 'Dwarf')!;
const show = (state: Partial<SpellCatalogState>) =>
  renderToStaticMarkup(
    <SpellPicker
      character={holyCharacter}
      state={{ catalog: null, loading: false, failed: false, retry: () => {}, ...state }}
      training={trainingPrioritiesFor(holyCharacter, 'leveling', spells)}
      selection={[]}
      onChange={() => {}}
    />,
  );

test('spells that fail to load can be requested again', () => {
  const html = show({ failed: true });
  assert.ok(html.includes('role="alert"'));
  assert.match(html, /<button[^>]*>.*Try again<\/button>/);
});

test('the spell reference shows the date of its data', () => {
  const html = show({
    catalog: {
      available: true, build: '1.60', updatedAt: '2026-12-27T00:15:22.902Z',
      characterClass: 'Paladin', note, tabs, spells,
    },
  });
  assert.ok(html.includes('Forever 1.60'));
  assert.ok(html.includes('Data from Dec 27, 2026.'));
});
