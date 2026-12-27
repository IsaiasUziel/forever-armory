import assert from 'node:assert/strict';
import test from 'node:test';
import lootData from '../shared/loot-catalog.json';
import questData from '../shared/quest-catalog.json';
import spellData from '../shared/spell-catalog.json';
import { withDungeonNames } from './dungeon-names';

test('a misspelled dungeon gets its exact name', () => {
  const cases = {
    'Completa Wailing Cavernes para subir.': 'Completa Wailing Caverns para subir.',
    'Ve a Shadowfang Kepp, luego descansa.': 'Ve a Shadowfang Keep, luego descansa.',
    'Run the Deadmimes and Gnomeregán.': 'Run the Deadmines and Gnomeregan.',
    'Prueba Dire Maul Norte.': 'Prueba Dire Maul North.',
    "Entra en Zul'Farak.": "Entra en Zul'Farrak.",
  };
  for (const [written, expected] of Object.entries(cases))
    assert.equal(withDungeonNames(written), expected);
});

test('correct names, other places and plain words stay as written', () => {
  for (const text of [
    ...lootData.dungeons.map(({ name }) => `Entra en ${name} con tu grupo.`),
    'Entra en wailing caverns.',
    'Dire Maul Este tiene tres jefes.',
    'Visita Ulduar, Blackrock Mountain y Wailing. Cavernes.',
    'The stockades are full.',
  ])
    assert.equal(withDungeonNames(text), text);
});

test('no name of the catalogs is mistaken for a dungeon', () => {
  const names = (value: unknown): string[] =>
    typeof value === 'string'
      ? [value]
      : value && typeof value === 'object'
        ? [...Object.keys(value), ...Object.values(value).flatMap(names)]
        : [];
  const changed = [lootData, questData, spellData]
    .flatMap(names)
    .filter((name) => withDungeonNames(name) !== name);
  assert.deepEqual([...new Set(changed)], []);
});
