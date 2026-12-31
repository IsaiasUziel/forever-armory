import assert from 'node:assert/strict';
import test from 'node:test';
import { filesToDraw, itemDisplay, viewerRecord } from './model-catalog';

type ViewerRecord = {
  Item: { InventoryType: number };
  ComponentTextures: Record<string, number> | null;
  ComponentModels: Record<string, number> | null;
  TextureFiles: Record<string, unknown[]> | null;
  ModelFiles: Record<string, unknown[]> | null;
  Textures: Record<string, number> | null;
};

const record = (path: string) => viewerRecord(path) as ViewerRecord;
const DWARF = { raceId: 3, gender: 0 };

test('every texture and model a record names comes with its files', () => {
  for (const path of [
    'meta/armor/8/737519.json',
    'meta/armor/6/740811.json',
    'meta/armor/1/15315.json',
    'meta/armor/3/16111.json',
    'meta/item/8585.json',
  ]) {
    const { ComponentTextures, ComponentModels, TextureFiles, ModelFiles } = record(path);
    const textures = Object.values(ComponentTextures ?? {});
    const models = Object.values(ComponentModels ?? {});
    assert.ok(textures.length + models.length, path);
    for (const id of textures) assert.ok(TextureFiles?.[id]?.length, `${path} texture ${id}`);
    for (const id of models) assert.ok(ModelFiles?.[id]?.length, `${path} model ${id}`);
  }
});

test('a cloak puts its own texture on the back section', () => {
  const { ComponentTextures, TextureFiles } = record('meta/armor/16/23021.json');
  const texture = ComponentTextures?.[12];
  assert.ok(texture);
  assert.ok(TextureFiles?.[texture]?.length);
  assert.ok(filesToDraw(23021, DWARF)?.some((file) => file.startsWith('textures/')));
});

test('the files to draw depend on who wears the piece', () => {
  const helmet = itemDisplay(283545)!;
  const dwarf = filesToDraw(helmet, DWARF);
  const troll = filesToDraw(helmet, { raceId: 8, gender: 1 });
  assert.ok(dwarf?.some((file) => file.endsWith('.m2')));
  assert.notDeepEqual(dwarf, troll);
});

test('only known displays on viewer record paths have a record', () => {
  assert.equal(itemDisplay(999999), undefined);
  assert.equal(filesToDraw(999999999, DWARF), null);
  for (const path of [
    'meta/armor/8/999999999.json',
    'meta/character/3.json',
    'textures/737519.webp',
    'meta/item/constructor.json',
  ])
    assert.equal(viewerRecord(path), null, path);
});
