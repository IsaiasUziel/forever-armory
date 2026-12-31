import data from './model-catalog.json';

export interface ItemDisplay {
  type: number[];
  models?: number[];
  skins?: number[];
  parts?: number[][];
  geosets?: number[];
  attached?: number[];
  hides?: number[];
  override?: number;
  flags?: number;
  visual?: number;
}

export interface ModelCatalog {
  source: string;
  build: string;
  items: Record<string, number>;
  displays: Record<string, ItemDisplay>;
  models: Record<string, number[][]>;
  textures: Record<string, number[][]>;
  helmets: Record<string, number[][]>;
}

export interface Wearer {
  raceId: number;
  gender: number;
}

const catalog = data as unknown as ModelCatalog;
const NO_GROUPS = [0, 0, 0, 0, 0, 0];
const CLOAK = 16;
const CLOAK_SECTION = 12;
const SKIN_KEY = 2;
const ANY_GENDER = 2;
const RECORD_PATH = /^meta\/(?:armor\/(\d+)|item)\/(\d+)\.json$/;

export const itemDisplay = (item: number): number | undefined => catalog.items[item];

const partsOf = ({ models, skins = [], parts = [], type: [type] }: ItemDisplay) =>
  type === CLOAK && !models && skins[0] ? [...parts, [CLOAK_SECTION, skins[0]]] : parts;

const skinOf = (material: number | undefined): number | undefined =>
  material ? catalog.textures[material]?.[0]?.[0] : undefined;

const files = (rows: number[][] = []) =>
  rows.map(([FileDataId, Gender, Class, Race, ExtraData = 0]) => ({
    FileDataId, Gender, Class, Race, ExtraData,
  }));

const hidden = (id: number | undefined) =>
  id
    ? (catalog.helmets[id] ?? []).map(([RaceId, GeosetGroup, RaceBitSelection]) => ({
        RaceId, GeosetGroup, RaceBitSelection,
      }))
    : null;

const orNull = <T extends object>(record: T): T | null =>
  Object.keys(record).length ? record : null;

export function viewerRecord(path: string): object | null {
  const [, slot, id] = RECORD_PATH.exec(path) ?? [];
  const display = id ? catalog.displays[id] : undefined;
  if (!display) return null;
  const { models = [], skins = [], type, geosets, attached, hides = [] } = display;
  const parts = partsOf(display);
  const worn = Object.fromEntries(models.flatMap((model, index) => (model ? [[index, model]] : [])));
  const skin = (index: number) => {
    const file = models.length ? skinOf(skins[index]) : undefined;
    return file ? { [SKIN_KEY]: file } : null;
  };
  return {
    Model: 0,
    Textures: skin(0),
    Textures2: skin(1),
    TextureFiles: orNull(
      Object.fromEntries(parts.map(([, material]) => [material, files(catalog.textures[material])])),
    ),
    ModelFiles: orNull(
      Object.fromEntries(models.filter(Boolean).map((model) => [model, files(catalog.models[model])])),
    ),
    Item: {
      Flags: display.flags ?? 0,
      InventoryType: slot ? Number(slot) : type[0],
      ItemClass: type[1],
      ItemSubClass: type[2],
      HideGeosetMale: hidden(hides[0]),
      HideGeosetFemale: hidden(hides[1]),
      GeosetGroup: geosets ?? NO_GROUPS,
      AttachGeosetGroup: attached ?? NO_GROUPS,
      GeosetGroupOverride: display.override ?? 0,
      ItemVisual: display.visual ?? 0,
      ParticleColor: null,
    },
    Creature: null,
    Character: null,
    ItemEffects: null,
    Equipment: null,
    ComponentTextures: orNull(Object.fromEntries(parts)),
    ComponentModels: orNull(worn),
    StateKits: null,
    Decor: null,
    Scale: 1,
  };
}

export function filesToDraw(id: number, { raceId, gender }: Wearer): string[] | null {
  const display = catalog.displays[id];
  if (!display) return null;
  const { models = [], skins = [] } = display;
  const fits = ([, sex, , race]: number[]) =>
    (sex >= ANY_GENDER || sex === gender) && (race === 0 || race === raceId);
  const meshes = models.filter(Boolean).map((model) => (catalog.models[model] ?? []).filter(fits));
  const layers = partsOf(display).map(([, material]) =>
    (catalog.textures[material] ?? []).filter(fits),
  );
  const drawn = [...meshes, ...layers];
  if (!drawn.length || drawn.some((group) => !group.length)) return null;
  const textures = [
    ...(models.length ? skins.flatMap((material) => skinOf(material) ?? []) : []),
    ...layers.flat().map(([file]) => file),
  ];
  return [
    ...new Set([
      ...textures.map((file) => `textures/${file}.webp`),
      ...meshes.flat().map(([file]) => `m2/${file}.m2`),
    ]),
  ];
}
