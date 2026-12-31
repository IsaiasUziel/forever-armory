import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readTable } from './client-tables';
import type { ClientRow } from './table-text';
import loot from '../shared/loot-catalog.json';
import type { ItemDisplay, ModelCatalog } from '../server/model-catalog';

const VISIBLE_TYPES = new Set([1, 3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 16, 17, 19, 20, 21, 22, 23]);
const VIEWER_RACES = 8;
const TABLES = [
  'Item', 'ItemModifiedAppearance', 'ItemAppearance', 'ItemDisplayInfo',
  'ItemDisplayInfoMaterialRes', 'TextureFileData', 'ModelFileData', 'ComponentModelFileData',
  'ComponentTextureFileData', 'HelmetGeosetData',
];
const { build } = loot;
const tables = new Map(
  await Promise.all(TABLES.map(async (name) => [name, await readTable(name, build)] as const)),
);
const rowsOf = (name: string) => tables.get(name)!;
const byId = (name: string) => new Map(rowsOf(name).map((row) => [row.ID, row]));
const grouped = (name: string, key: string) => Map.groupBy(rowsOf(name), (row) => row[key]);
const numbers = (row: ClientRow, ...keys: string[]) => keys.map((key) => Number(row[key]));
const fields = (row: ClientRow, name: string, count: number) =>
  numbers(row, ...Array.from({ length: count }, (_, index) => `${name}_${index}`));
const used = (values: number[]) => values.some((value) => value !== 0);
const isDrawnRace = (race: number) => race <= VIEWER_RACES;

const infos = byId('ItemDisplayInfo');
const appearances = byId('ItemAppearance');
const modelParts = byId('ComponentModelFileData');
const textureParts = byId('ComponentTextureFileData');
const materials = grouped('ItemDisplayInfoMaterialRes', 'ItemDisplayInfoID');
const textureFiles = grouped('TextureFileData', 'MaterialResourcesID');
const modelFiles = grouped('ModelFileData', 'ModelResourcesID');
const helmets = grouped('HelmetGeosetData', 'HelmetGeosetVisDataID');

const catalog: ModelCatalog = {
  source: 'WoW Forever client tables on Wago Tools',
  build,
  items: {}, displays: {}, models: {}, textures: {}, helmets: {},
};

function keepTexture(material: number): number[][] {
  return (catalog.textures[material] ??= (textureFiles.get(String(material)) ?? [])
    .map(({ FileDataID }) => {
      const part = textureParts.get(FileDataID);
      return [
        Number(FileDataID), ...(part ? numbers(part, 'GenderIndex', 'ClassID', 'RaceID') : [3, 0, 0]),
      ];
    })
    .filter(([, , , race]) => isDrawnRace(race))
    .sort(([a], [b]) => a - b));
}

function keepModel(resource: number): void {
  catalog.models[resource] ??= (modelFiles.get(String(resource)) ?? [])
    .map(({ FileDataID }) => {
      const part = modelParts.get(FileDataID);
      return [
        Number(FileDataID),
        ...(part ? numbers(part, 'GenderIndex', 'ClassID', 'RaceID', 'PositionIndex') : [2, 0, 0, -1]),
      ];
    })
    .filter(([, , , race]) => isDrawnRace(race))
    .sort(([a], [b]) => a - b);
}

function keepHelmet(id: number): void {
  if (id)
    catalog.helmets[id] ??= (helmets.get(String(id)) ?? [])
      .map((row) => numbers(row, 'RaceID', 'HideGeosetGroup', 'RaceBitSelection'))
      .filter(([race]) => isDrawnRace(race));
}

function displayOf(id: string, type: number[]): ItemDisplay {
  const info = infos.get(id)!;
  const models = fields(info, 'ModelResourcesID', 2);
  const skins = fields(info, 'ModelMaterialResourcesID', 2);
  const geosets = fields(info, 'GeosetGroup', 6);
  const attached = fields(info, 'AttachmentGeosetGroup', 6);
  const hides = fields(info, 'HelmetGeosetVis', 2);
  const [override, flags, visual] = numbers(info, 'GeosetGroupOverride', 'Flags', 'ItemVisual');
  const parts = (materials.get(id) ?? []).map((row) =>
    numbers(row, 'ComponentSection', 'MaterialResourcesID'),
  );
  models.filter(Boolean).forEach(keepModel);
  [...skins, ...parts.map(([, material]) => material)].filter(Boolean).forEach(keepTexture);
  hides.forEach(keepHelmet);
  return {
    type,
    ...(used(models) ? { models } : {}),
    ...(used(skins) ? { skins } : {}),
    ...(parts.length ? { parts } : {}),
    ...(used(geosets) ? { geosets } : {}),
    ...(used(attached) ? { attached } : {}),
    ...(used(hides) ? { hides } : {}),
    ...(override ? { override } : {}),
    ...(flags ? { flags } : {}),
    ...(visual ? { visual } : {}),
  };
}

const items = byId('Item');
for (const { ItemID, ItemAppearanceID, ItemAppearanceModifierID } of rowsOf('ItemModifiedAppearance')) {
  const item = items.get(ItemID);
  const display = appearances.get(ItemAppearanceID)?.ItemDisplayInfoID;
  if (!item || !display || !infos.has(display) || ItemAppearanceModifierID !== '0') continue;
  const type = numbers(item, 'InventoryType', 'ClassID', 'SubclassID');
  if (!VISIBLE_TYPES.has(type[0])) continue;
  catalog.items[ItemID] = Number(display);
  catalog.displays[display] ??= displayOf(display, type);
}

const target = join(import.meta.dir, '..', 'server', 'model-catalog.json');
await writeFile(target, `${JSON.stringify(catalog)}\n`);
console.log(
  `Wrote ${target} (Forever ${build}): ${Object.keys(catalog.items).length} items, ${Object.keys(catalog.displays).length} displays`,
);
