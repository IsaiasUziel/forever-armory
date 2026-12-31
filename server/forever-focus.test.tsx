import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { guideSourcesFor } from '../shared/sources';
import { TRAINER_CLASSES } from '../shared/trainers';
import type { Character } from '../shared/types';
import { QuestsTab } from '../src/components/QuestsTab';
import { en } from '../src/locales/en';
import { es } from '../src/locales/es';

const texts = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') return [String(value)];
  return value && typeof value === 'object' ? Object.values(value).flatMap(texts) : [];
};

test('the interface and its sources talk about Forever, not Classic', () => {
  for (const messages of [en, es])
    for (const text of texts(messages)) assert.ok(!/classic/i.test(text), text);
  for (const language of ['en', 'es'] as const)
    for (const characterClass of TRAINER_CLASSES)
      for (const [race, faction] of [['Dwarf', 'Alliance'], ['Orc', 'Horde']] as const)
        for (const level of [30, 60]) {
          const character = { class: characterClass, race, faction, level };
          for (const { title, url, note } of guideSourcesFor(character, language))
            assert.ok(!/classic/i.test(`${title} ${url} ${note}`), title);
        }
});

test('every quest links to its Forever page', () => {
  const page = renderToStaticMarkup(
    <QuestsTab
      character={{
        level: 40, race: 'Orc', class: 'Hunter',
        questsInProgress: [{ id: 914, name: 'Leaders' }, { id: 100361, name: 'Hired' }],
      } as unknown as Character}
      active={false}
      playstyle={null}
      collected={new Set()}
      goals={[]}
      onGoals={() => undefined}
    />,
  );
  assert.match(page, /en\/renwu\/914"/);
  assert.match(page, /en\/renwu\/100361"/);
});
