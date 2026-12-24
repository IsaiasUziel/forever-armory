import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ArmorRecipe } from '../shared/gear-catalog';

const SITE = 'https://wowforever.wclbox.com';
const ITEMS = `${SITE}/api/open/v1/items`;
const TABLES = 'https://wago.tools/db2';
const CREATE_ITEM = '24';
const PAGE = 100;
const REQUEST_GAP_MS = 125;
const WEAPON = 2;
const ARMOR = 4;
const UNCOMMON = 2;

const UNRATED_SLOTS = new Set(['Shirt', 'Tabard', 'Trinket', 'Relic', 'Ammo']);
const UNRATED_TYPES = new Set(['Cosmetic', 'Fishing Pole']);
const ARMOR_SLOTS: Record<string, string> = {
  Head: 'HEAD', Neck: 'NECK', Shoulder: 'SHOULDER', Back: 'BACK', Chest: 'CHEST',
  Wrist: 'WRIST', Hands: 'HANDS', Waist: 'WAIST', Legs: 'LEGS', Feet: 'FEET',
};

interface Item {
  id: number;
  nameEn: string;
  quality: number;
  itemLevel: number;
  requiredLevel: number;
  slot: string | null;
  type: string;
  classId: number;
  status: string;
}

async function read(url: string): Promise<Response> {
  const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`);
  return response;
}

async function readItemApi<T>(path: string): Promise<T> {
  await Bun.sleep(REQUEST_GAP_MS);
  return (await (await read(`${ITEMS}${path}`)).json()) as T;
}

async function itemsOf(classId: number): Promise<Item[]> {
  const items: Item[] = [];
  for (;;) {
    const page = await readItemApi<{ total: number; items: Item[] }>(
      `?classId=${classId}&sort=id&order=asc&limit=${PAGE}&offset=${items.length}`,
    );
    items.push(...page.items);
    if (items.length >= page.total) return items;
    if (!page.items.length) throw new Error(`Items of class ${classId} ended early`);
  }
}

async function table(name: string, build: string): Promise<Record<string, string>[]> {
  const body = await (await read(`${TABLES}/${name}/csv?version=${build}`)).text();
  if (body.includes('"')) throw new Error(`${name} has quoted fields`);
  const [header, ...rows] = body.trim().split(/\r?\n/).map((row) => row.split(','));
  return rows.map((row) => Object.fromEntries(header.map((key, index) => [key, row[index]])));
}

const { release } = (await (await read(`${SITE}/site-version.json`)).json()) as {
  release?: string;
};
if (!release) throw new Error('WCLBox did not return a release id');
const { foreverBuild } = (await (
  await read(`${SITE}/_shuju/${release}/en/meta.json`)
).json()) as { foreverBuild?: string };
if (!foreverBuild) throw new Error('WCLBox did not return a build');

const items = new Map(
  [...(await itemsOf(WEAPON)), ...(await itemsOf(ARMOR))]
    .filter(({ status }) => status !== 'missing')
    .map((item) => [item.id, item]),
);

const itemLevels = Object.fromEntries(
  [...items.values()]
    .filter(
      ({ slot, type, itemLevel }) =>
        slot && !UNRATED_SLOTS.has(slot) && !UNRATED_TYPES.has(type) && itemLevel > 1,
    )
    .map(({ id, itemLevel }) => [id, itemLevel]),
);

const crafted = new Map<string, number>();
for (const effect of await table('SpellEffect', foreverBuild))
  if (effect.Effect === CREATE_ITEM && !crafted.has(effect.SpellID))
    crafted.set(effect.SpellID, Number(effect.EffectItemType));

const armorRecipes: Record<string, ArmorRecipe> = {};
for (const recipe of await table('SkillLineAbility', foreverBuild)) {
  const item = items.get(crafted.get(recipe.Spell) ?? 0);
  const slot = ARMOR_SLOTS[item?.slot ?? ''];
  if (!item || !slot || !(item.id in itemLevels) || item.classId !== ARMOR) continue;
  if (item.quality < UNCOMMON) continue;
  const { classes } = await readItemApi<{ classes: string[] }>(`/${item.id}`);
  armorRecipes[recipe.ID] = {
    name: item.nameEn,
    slot,
    type: item.type,
    itemLevel: item.itemLevel,
    requiredLevel: item.requiredLevel,
    ...(classes.length ? { classes } : {}),
  };
}

const target = join(import.meta.dir, '..', 'shared', 'gear-catalog.json');
await writeFile(
  target,
  `${JSON.stringify({
    source: 'WCLBox WoW Forever Database and Wago Tools',
    build: foreverBuild,
    generatedAt: new Date().toISOString(),
    itemLevels,
    armorRecipes,
  })}\n`,
);
console.log(
  `Wrote ${target} (Forever ${foreverBuild}): ${Object.keys(itemLevels).length} items, ${Object.keys(armorRecipes).length} armor recipes`,
);
