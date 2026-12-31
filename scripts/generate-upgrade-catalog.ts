import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { need, openItemReader, readEach, SITE } from './item-reader';
import { dungeonOfQuest } from './quest-dungeons';
import { readQuest, type SiteQuest } from './quest-reader';
import { questRewardCatalog } from './quest-rewards';
import { readSimDatabase } from './sim-database';
import { RAIDS } from '../shared/endgame';
import { LOOT_SLOTS, type LootCatalog, type LootItem } from '../shared/dungeon-loot';
import {
  QUEST_REWARDS_FILE,
  type GearCatalog,
  type GearItem,
  type GearQuest,
  type GearSource,
  type GearSuffix,
} from '../shared/gear-upgrades';
import { addStat, type ItemStats, type StatKey } from '../shared/item-stats';
import dungeonCatalog from '../shared/dungeon-catalog.json';
import lootCatalog from '../shared/loot-catalog.json';

const LEVEL_CAP = 60;
const RELEASED_PHASE = 1;
const UNCOMMON = 2;
const PAGE = 100;
const ITEM_CLASSES = [2, 4];
const UNRATED_TYPES = new Set(['Cosmetic', 'Fishing Pole']);
const DUNGEON = 1;
const RAID = 2;
const NAMED_PLACES = 3;
const QUALITIES: LootItem['quality'][] = [
  'POOR', 'COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY',
];
const FACTIONS: Record<number, string> = { 1: 'Alliance', 2: 'Horde' };
const CLASSES: Record<number, string> = {
  1: 'Warrior', 2: 'Paladin', 3: 'Hunter', 4: 'Rogue', 5: 'Priest', 7: 'Shaman', 8: 'Mage',
  9: 'Warlock', 11: 'Druid',
};
const PROFESSIONS: Record<number, string> = {
  1: 'Alchemy', 2: 'Blacksmithing', 3: 'Enchanting', 4: 'Engineering', 5: 'Herbalism',
  8: 'Leatherworking', 9: 'Mining', 10: 'Skinning', 11: 'Tailoring',
};
const BINDINGS: Record<number, string> = { 1: 'Binds when picked up', 2: 'Binds when equipped' };
const FILES: Record<number, string> = {
  1: 'head', 2: 'neck', 3: 'shoulder', 4: 'back', 5: 'chest', 6: 'wrist', 7: 'hands',
  8: 'waist', 9: 'legs', 10: 'feet', 11: 'finger', 12: 'trinket', 13: 'weapon', 14: 'ranged',
};
const STATS: Record<number, StatKey> = {
  0: 'strength', 1: 'agility', 2: 'stamina', 3: 'intellect', 4: 'healing', 5: 'spellDamage',
  6: 'arcaneDamage', 7: 'fireDamage', 8: 'frostDamage', 9: 'holyDamage', 10: 'natureDamage',
  11: 'shadowDamage', 12: 'spellPiercing', 13: 'spirit', 14: 'attackPower',
  15: 'rangedAttackPower', 17: 'hit', 18: 'crit', 22: 'defense', 23: 'block', 24: 'blockValue',
  25: 'dodge', 26: 'parry', 27: 'armor', 28: 'armor', 31: 'mana5', 32: 'arcaneResistance',
  33: 'fireResistance', 34: 'frostResistance', 35: 'natureResistance', 36: 'shadowResistance',
  39: 'health5',
};
const UNNAMED_SOURCES = new Set(['Trash', 'Multiple NPCs']);
const CLOSED_QUESTS = new Set([
  'seasonal', 'lunar-festival', 'darkmoon-faire', 'midsummer', 'invasion', 'ahnqiraj-war',
  'naxxramas', 'zulgurub', 'ahnqiraj', 'blackwing-lair', 'special', 'legendary', 'uncategorized',
]);
const QUEST_GROUPS: Record<string, GearQuest['group']> = {
  dungeon: 'dungeon', raid: 'raid', elite: 'elite',
};

interface SimDrop {
  npcId?: number;
  zoneId?: number;
  otherName?: string;
}

interface SimSource {
  quest?: { id: number };
  drop?: SimDrop;
  crafted?: { profession?: number };
  soldBy?: { npcName: string; zoneId: number; faction?: number };
  rep?: { repFactionId: number; repLevel: number; factionId?: number };
  pvp?: { rankGear?: boolean; faction?: number };
}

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

interface SimDatabase {
  items: SimItem[];
  npcs: { id: number; name: string }[];
  zones: { id: number; name: string; instanceType?: number }[];
  factions: { id: number; name: string }[];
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
const npcs = new Map(main.npcs.map(({ id, name }) => [id, name.replaceAll('\\"', '"').trim()]));
const zones = new Map(main.zones.map((zone) => [zone.id, zone]));
const reputations = new Map(
  [...rest.factions, ...main.factions].map(({ id, name }) => [id, name]),
);
const suffixes = new Map(main.randomSuffixes.map((suffix) => [suffix.id, suffix]));
const raids = new Set(RAIDS.map(({ name }) => name));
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
  const attackPower = values.find(([index]) => STATS[index] === 'attackPower')?.[1];
  for (const [index, value] of values) {
    const key = STATS[index];
    if (!key || (key === 'rangedAttackPower' && value === attackPower)) continue;
    addStat(stats, key, value);
  }
  return stats;
}

const quests: Record<string, GearQuest> = {};
const rewardChoices = new Map<number, Set<number>>();
const skippedQuests = new Set<number>();

async function readQuestSource(id: number, item: number): Promise<GearSource | null> {
  if (skippedQuests.has(id)) return null;
  if (!quests[id]) {
    const quest = await need<SiteQuest>(`${SITE}/_shuju/${release}/en/renwu/q/${id}.json`).catch(
      () => null,
    );
    const inDungeon = quest?.cat.g === 'dungeon';
    if (!quest?.l || quest.l > LEVEL_CAP || quest.y === 'pvp' || CLOSED_QUESTS.has(quest.c)) {
      skippedQuests.add(id);
      return null;
    }
    const { experience: _, ...facts } = readQuest(quest, quest.l);
    const group = inDungeon ? 'dungeon' : QUEST_GROUPS[quest.y];
    const dungeon = dungeonOfQuest(id, group);
    quests[id] = { ...facts, ...(group ? { group } : {}), ...(dungeon ? { dungeon } : {}) };
    rewardChoices.set(id, new Set(quest.choose.map(({ i }) => i)));
  }
  const choices = rewardChoices.get(id)!;
  return {
    kind: 'quest',
    quest: id,
    ...(choices.size > 1 && choices.has(item) ? { options: choices.size } : {}),
  };
}

function readDrops(drops: SimDrop[], item: number): GearSource[] {
  const places = new Map<string, { kind: 'raid' | 'creature'; names: Set<string> }>();
  let world = false;
  for (const { npcId, zoneId, otherName } of drops) {
    const zone = zones.get(zoneId ?? 0);
    if (otherName === 'World Drop' || (!zone && !npcId)) {
      world = true;
      continue;
    }
    if (!zone || zone.instanceType === DUNGEON) continue;
    if (zone.instanceType === RAID ? !raids.has(zone.name) : zone.instanceType) continue;
    const kind = zone.instanceType === RAID ? 'raid' : 'creature';
    const place = places.get(zone.name) ?? { kind, names: new Set<string>() };
    const name = npcs.get(npcId ?? 0) ?? otherName ?? '';
    if (name && !UNNAMED_SOURCES.has(name)) place.names.add(name);
    places.set(zone.name, place);
  }
  return [
    ...(dungeonSources.get(item) ?? []),
    ...[...places].slice(0, NAMED_PLACES).map(([place, { kind, names }]): GearSource =>
      kind === 'raid'
        ? { kind, place, bosses: [...names] }
        : { kind, place, names: [...names] },
    ),
    ...(world ? [{ kind: 'world' } as const] : []),
  ];
}

function readVendors(sellers: NonNullable<SimSource['soldBy']>[]): GearSource[] {
  const bySide = new Map<string, GearSource>();
  for (const { npcName, zoneId, faction = 0 } of sellers) {
    const place = zones.get(zoneId)?.name;
    if (!place || bySide.has(FACTIONS[faction] ?? '')) continue;
    bySide.set(FACTIONS[faction] ?? '', {
      kind: 'vendor', name: npcName, place,
      ...(FACTIONS[faction] ? { faction: FACTIONS[faction] } : {}),
    });
  }
  return [...bySide.values()];
}

async function readSources({ id, sources = [] }: SimItem): Promise<GearSource[]> {
  const found: GearSource[] = [];
  for (const { quest } of sources) {
    const source = quest && (await readQuestSource(quest.id, id));
    if (source) found.push(source);
  }
  found.push(...readDrops(sources.flatMap(({ drop }) => drop ?? []), id));
  for (const { crafted, rep, pvp } of sources) {
    const profession = PROFESSIONS[crafted?.profession ?? 0];
    if (profession) found.push({ kind: 'crafted', profession });
    const reputation = rep && reputations.get(rep.repFactionId);
    if (rep && reputation) {
      const faction = FACTIONS[rep.factionId ?? 0];
      found.push({
        kind: 'reputation', reputation, standing: rep.repLevel, ...(faction ? { faction } : {}),
      });
    }
    if (pvp) {
      const faction = FACTIONS[pvp.faction ?? 0];
      found.push({
        kind: 'pvp',
        ...(pvp.rankGear ? { ranked: true } : {}),
        ...(faction ? { faction } : {}),
      });
    }
  }
  const needsStanding = found.some(({ kind }) => kind === 'reputation' || kind === 'pvp');
  if (!needsStanding) found.push(...readVendors(sources.flatMap(({ soldBy }) => soldBy ?? [])));
  return found;
}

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
  const sources = await readSources(item);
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
