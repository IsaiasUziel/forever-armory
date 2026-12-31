import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  CLASSES,
  FACTIONS,
  openSourceReader,
  SIM_STATS,
  type SimPlaces,
  type SimSource,
} from './gear-sources';
import { need, openItemReader, readEach, SITE } from './item-reader';
import { questRewardCatalog } from './quest-rewards';
import { readSimDatabase } from './sim-database';
import { LOOT_SLOTS, type LootCatalog, type LootItem } from '../shared/dungeon-loot';
import {
  QUEST_REWARDS_FILE,
  type GearCatalog,
  type GearItem,
  type GearSource,
  type GearSuffix,
} from '../shared/gear-upgrades';
import { addStat, type ItemStats } from '../shared/item-stats';
import dungeonCatalog from '../shared/dungeon-catalog.json';
import lootCatalog from '../shared/loot-catalog.json';

const RELEASED_PHASE = 1;
const UNCOMMON = 2;
const PAGE = 100;
const ITEM_CLASSES = [2, 4];
const UNRATED_TYPES = new Set(['Cosmetic', 'Fishing Pole']);
const QUALITIES: LootItem['quality'][] = [
  'POOR', 'COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY',
];
const BINDINGS: Record<number, string> = { 1: 'Binds when picked up', 2: 'Binds when equipped' };
const FILES: Record<number, string> = {
  1: 'head', 2: 'neck', 3: 'shoulder', 4: 'back', 5: 'chest', 6: 'wrist', 7: 'hands',
  8: 'waist', 9: 'legs', 10: 'feet', 11: 'finger', 12: 'trinket', 13: 'weapon', 14: 'ranged',
};

interface SimItem {
  id: number;
  name: string;
  type?: number;
  quality: number;
  phase: number;
  reqLvl?: number;
  bindType?: number;
  weaponSpeed?: number;
  factionRestriction?: number;
  classAllowlist?: number[];
  randomSuffixOptions?: number[];
  itemEffects?: unknown[];
  procRate?: unknown;
  unique?: boolean;
  sources?: SimSource[];
  scalingOptions: Record<
    string,
    {
      ilvl?: number;
      randPropPoints?: number;
      weaponDamageMin?: number;
      weaponDamageMax?: number;
      stats?: Record<string, number>;
    }
  >;
}

interface SimDatabase extends SimPlaces {
  items: SimItem[];
  randomSuffixes: { id: number; name: string; unitStats: { stats: number[] } }[];
}

interface ListedItem {
  id: number;
  nameEn: string;
  itemLevel: number;
  slot: string | null;
  type: string;
  status: string;
  icon: string | null;
}

const { release } = await need<{ release: string }>(`${SITE}/site-version.json`);
const { foreverBuild: build } = await need<{ foreverBuild: string }>(
  `${SITE}/_shuju/${release}/en/meta.json`,
);

async function listedItems(): Promise<Map<number, ListedItem>> {
  const found = new Map<number, ListedItem>();
  for (const classId of ITEM_CLASSES)
    for (let offset = 0, total = 1; offset < total; offset += PAGE) {
      const page = await need<{ total: number; items: ListedItem[] }>(
        `${SITE}/api/open/v1/items?classId=${classId}&sort=id&order=asc&limit=${PAGE}&offset=${offset}`,
      );
      total = page.total;
      for (const item of page.items) if (item.status !== 'missing') found.set(item.id, item);
    }
  return found;
}

const listed = await listedItems();
const main = await readSimDatabase<SimDatabase>('db');
const rest = await readSimDatabase<SimDatabase>('leftover_db');
const simItems = new Map([...rest.items, ...main.items].map((item) => [item.id, item]));
const suffixes = new Map(main.randomSuffixes.map((suffix) => [suffix.id, suffix]));
const loot = lootCatalog as unknown as LootCatalog;
const known: LootCatalog['items'] = {
  ...(dungeonCatalog.items as unknown as LootCatalog['items']),
  ...loot.items,
};
const { items: described, keep, unread } = await openItemReader();

const dungeonSources = new Map<number, GearSource[]>();
for (const { id: dungeon, drops } of loot.dungeons)
  for (const { item, bosses } of drops) {
    const found = dungeonSources.get(item) ?? [];
    found.push({ kind: 'dungeon', dungeon, bosses });
    dungeonSources.set(item, found);
  }

function readStats(values: [number, number][]): ItemStats {
  const stats: ItemStats = {};
  const attackPower = values.find(([index]) => SIM_STATS[index] === 'attackPower')?.[1];
  for (const [index, value] of values) {
    const key = SIM_STATS[index];
    if (!key || (key === 'rangedAttackPower' && value === attackPower)) continue;
    addStat(stats, key, value);
  }
  return stats;
}

const { quests, skippedQuests, readSources } = openSourceReader(release, main, rest, dungeonSources);

async function readPiece(item: SimItem, entry: ListedItem): Promise<LootItem | null> {
  if (known[item.id]) return known[item.id];
  if (!entry.slot || !LOOT_SLOTS.has(entry.slot) || UNRATED_TYPES.has(entry.type)) return null;
  const crafted = item.sources?.some((source) => source.crafted);
  if (item.itemEffects?.length || item.procRate || (crafted && !item.reqLvl))
    return (await keep(item.id)) ? described[item.id] : null;
  const { ilvl, weaponDamageMin: low, weaponDamageMax: high, stats = {} } =
    item.scalingOptions['0'];
  const speed = item.weaponSpeed;
  const armed = low !== undefined && high !== undefined && speed !== undefined;
  return {
    name: item.name,
    quality: QUALITIES[item.quality],
    itemLevel: ilvl ?? entry.itemLevel,
    requiredLevel: item.reqLvl ?? 0,
    slot: entry.slot,
    type: entry.type,
    icon: entry.icon?.split('/').at(-1) ?? '',
    stats: {
      ...readStats(Object.entries(stats).map(([index, value]) => [Number(index), value])),
      ...(armed ? { dps: Math.round(((low + high) / 2 / speed) * 10) / 10 } : {}),
    },
    details: {
      ...(BINDINGS[item.bindType ?? 0] ? { binding: BINDINGS[item.bindType ?? 0] } : {}),
      ...(item.unique ? { unique: 'Unique' } : {}),
      subclass: entry.type,
      ...(armed
        ? { damage: `${low} - ${high} Damage`, speed: `Speed ${speed.toFixed(2)}` }
        : {}),
    },
    ...(item.classAllowlist?.length
      ? { classes: item.classAllowlist.flatMap((id) => CLASSES[id] ?? []) }
      : {}),
  };
}

const sets = { ...(dungeonCatalog.sets as unknown as LootCatalog['sets']), ...loot.sets };
const files = new Map<string, Record<string, GearItem>>();
await readEach(simItems.values(), async (item) => {
  const file = FILES[item.type ?? 0];
  const entry = listed.get(item.id);
  if (!file || !entry || item.phase > RELEASED_PHASE || item.quality < UNCOMMON) return;
  const sources = await readSources(item.id, item.sources);
  if (!sources.length) return;
  const read = await readPiece(item, entry);
  if (!read) return;
  const { set, ...piece } = read;
  const faction = FACTIONS[item.factionRestriction ?? 0];
  const options = item.randomSuffixOptions?.filter((id) => suffixes.has(id)) ?? [];
  const budget = item.scalingOptions['0'].randPropPoints;
  const items = files.get(file) ?? {};
  items[item.id] = {
    ...piece,
    ...(set !== undefined && sets[set] ? { set } : {}),
    sources,
    ...(faction ? { faction } : {}),
    ...(options.length && budget ? { suffixes: options, budget } : {}),
  };
  files.set(file, items);
});

function used<T>(all: Record<string, T>, ids: Iterable<string | number>): Record<string, T> {
  return Object.fromEntries([...new Set(ids)].flatMap((id) => (all[id] ? [[id, all[id]]] : [])));
}

const suffixTable: Record<string, GearSuffix> = Object.fromEntries(
  [...suffixes.values()].map(({ id, name, unitStats }) => [
    id,
    { name, shares: readStats([...unitStats.stats.entries()].filter(([, share]) => share)) },
  ]),
);
const dungeons = Object.fromEntries(
  loot.dungeons.map(({ id, name, levels }) => [id, { name, levels }]),
);
const folder = join(import.meta.dir, '..', 'shared', 'gear-upgrades');
await mkdir(folder, { recursive: true });
const written: GearCatalog[] = [];
for (const [file, items] of files) {
  const entries = Object.values(items);
  const sources = entries.flatMap((item) => item.sources);
  const catalog: GearCatalog = {
    build,
    generatedAt: new Date().toISOString(),
    items,
    quests: used(quests, sources.flatMap((source) => (source.kind === 'quest' ? source.quest : []))),
    dungeons: used(
      dungeons, sources.flatMap((source) => (source.kind === 'dungeon' ? source.dungeon : [])),
    ),
    suffixes: used(suffixTable, entries.flatMap((item) => item.suffixes ?? [])),
    sets: used(sets, entries.flatMap(({ set }) => set ?? [])),
  };
  await writeFile(join(folder, `${file}.json`), `${JSON.stringify(catalog)}\n`);
  written.push(catalog);
  console.log(`${file}: ${entries.length} items`);
}
await writeFile(
  join(folder, `${QUEST_REWARDS_FILE}.json`),
  `${JSON.stringify(questRewardCatalog(written))}\n`,
);
if (unread.size) console.warn(`Tooltip lines left out:\n${[...unread].join('\n')}`);
if (skippedQuests.size) console.warn(`${skippedQuests.size} quests left out`);
