import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { need, openItemReader, SITE, TABLES } from './item-reader';
import {
  isPartOf,
  type DungeonSheet,
  type QuestReward,
  type SheetBoss,
  type SheetQuest,
} from '../shared/dungeon-sheet';
import loot from '../shared/loot-catalog.json';
import questCatalog from '../shared/quest-catalog.json';

const LEVEL_CAP = 60;
const LEVELS_ABOVE_DUNGEON = 5;
const DUNGEON_INSTANCE = '1';
const DUNGEON_DIFFICULTIES = new Set(['0', '1']);
const UNNAMED_SOURCE = 'Trash mobs';
const ENCOUNTERS_LISTED_BY_MEMBER = new Set(['The Lost Dwarves', 'The Vault']);
const LEAST_BOSS_ITEMS = 3;
const NOT_BOSSES = new Set([
  'Balcony Minibosses', 'Dark Coffer', 'Tribute', "Sothos and Jarien's Heirlooms",
]);
const BOSS_NAMES: Record<string, string> = {
  Geilhast: 'Gelihast',
  Kirtonos: 'Kirtonos the Herald',
  'Ras Frostwhisperer': 'Ras Frostwhisper',
  'Handler Ashka': 'War Handler Ashka',
  'Overseer Mugg': 'Overlord Mugg',
};
const PLACES: Record<string, string> = {
  'hall-of-thanes': 'Ironforge',
  'ruins-of-lordaeron': 'Tirisfal Glades',
  'excavation-site': 'Wetlands',
  'city-of-dalaran': 'Alterac Mountains',
  'kroldok-stronghold': 'Riverglades',
  'alcaz-prison': 'Dustwallow Marsh',
};
const FACTIONS: Record<string, string | undefined> = {
  Alliance: 'Alliance', Horde: 'Horde', 'Both factions': undefined,
};
const RACES: Record<string, string> = { Orcs: 'Orc', Tauren: 'Tauren', Trolls: 'Troll' };

interface SiteDungeon {
  qianzhi?: { where?: string };
  bosses?: { n: string; v?: string }[];
  detail?: unknown;
}

interface SiteQuest {
  n: string;
  l: number | null;
  m: number | null;
  x: number | null;
  money: number | null;
  side: string;
  class: string | null;
  start?: { n?: string; z?: string } | null;
  choose: { i: number }[];
  get: { i: number }[];
  chain?: { steps: { i: number; n: string }[][]; here: number } | null;
}

const { release } = await need<{ release: string }>(`${SITE}/site-version.json`);
const data = `${SITE}/_shuju/${release}/en`;
const { foreverBuild: build } = await need<{ foreverBuild: string }>(`${data}/meta.json`);

async function readTable(name: string): Promise<Record<string, string>[]> {
  const response = await fetch(`${TABLES}/${name}/csv?version=${build}`);
  if (!response.ok) throw new Error(`${name} -> HTTP ${response.status}`);
  const [header, ...rows] = (await response.text())
    .trim()
    .split(/\r?\n/)
    .map((line) =>
      [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map(([, cell]) =>
        cell.replace(/^"|"$/g, '').replaceAll('""', '"'),
      ),
    );
  return rows.map((row) => Object.fromEntries(header.map((key, index) => [key, row[index]])));
}

const maps = (await readTable('Map')).filter(
  ({ InstanceType }) => InstanceType === DUNGEON_INSTANCE,
);
const encounters = await readTable('DungeonEncounter');

function clientBosses(name: string): string[] {
  const matches = ({ MapName_lang: map }: Record<string, string>, dungeon: string) =>
    map !== '' && (isPartOf(dungeon, map) || isPartOf(map, dungeon));
  const own = maps.filter((map) => matches(map, name));
  if (own.length !== 1 || loot.dungeons.filter((entry) => matches(own[0], entry.name)).length > 1)
    return [];
  return encounters
    .filter(
      ({ MapID, DifficultyID, Name_lang }) =>
        MapID === own[0].ID &&
        DUNGEON_DIFFICULTIES.has(DifficultyID) &&
        !ENCOUNTERS_LISTED_BY_MEMBER.has(Name_lang),
    )
    .sort((a, b) => Number(a.OrderIndex) - Number(b.OrderIndex))
    .map(({ Name_lang }) => Name_lang);
}

const knownName = (name: string) => BOSS_NAMES[name] ?? name;

function readBoss({ n: name, v: note = '' }: { n: string; v?: string }, limit: number): SheetBoss {
  const [, low, high = low] = /(\d+)(?:\s*[–-]\s*(\d+))?/.exec(note) ?? [];
  return {
    name: knownName(name),
    ...(low && Number(high) <= limit ? { level: [Number(low), Number(high)] } : {}),
    ...(/rare/i.test(note) ? { rare: true } : {}),
  };
}

function withClientBosses(listed: SheetBoss[], names: string[]): SheetBoss[] {
  const bosses = [...listed];
  names.forEach((name, index) => {
    if (bosses.some((boss) => boss.name === name)) return;
    const earlier = bosses.findLastIndex((boss) => names.slice(0, index).includes(boss.name));
    bosses.splice(earlier + 1, 0, { name });
  });
  return bosses;
}

function withLootBosses(listed: SheetBoss[], drops: { bosses: string[] }[]): SheetBoss[] {
  const known = new Set(listed.map(({ name }) => name));
  const items = new Map<string, number>();
  for (const name of drops.flatMap(({ bosses }) => bosses))
    items.set(name, (items.get(name) ?? 0) + 1);
  const missing = [...items].filter(
    ([name, count]) => count >= LEAST_BOSS_ITEMS && !known.has(name) && !NOT_BOSSES.has(name),
  );
  return [...listed, ...missing.map(([name]) => ({ name }))];
}

function readSide(side: string): Pick<SheetQuest, 'faction' | 'races'> {
  if (side in FACTIONS) return FACTIONS[side] ? { faction: FACTIONS[side] } : {};
  const races = side.split(', ').map((race) => RACES[race]);
  if (races.some((race) => !race)) throw new Error(`Unknown quest side: ${side}`);
  return { races };
}

function readChain({ chain }: SiteQuest): Pick<SheetQuest, 'after'> {
  const here = chain?.steps.findIndex((step) => step.some(({ i }) => i === chain.here)) ?? -1;
  const earlier = here > 0 ? chain!.steps[here - 1] : [];
  return earlier.length
    ? { after: { ids: earlier.map(({ i }) => i), name: earlier[0].n } }
    : {};
}

const dungeons: Record<string, DungeonSheet> = {};
for (const { id, name, levels, drops } of loot.dungeons) {
  const { qianzhi, bosses = [], detail } = await need<SiteDungeon>(`${data}/dungeons/${id}.json`);
  const linked = [...JSON.stringify(detail ?? {}).matchAll(/"id":"quest-(\d+)"/g)];
  const place = PLACES[id] ?? qianzhi?.where;
  dungeons[id] = {
    ...(place ? { place } : {}),
    bosses: withLootBosses(
      withClientBosses(
        bosses
          .filter(({ n }) => n !== UNNAMED_SOURCE)
          .map((boss) => readBoss(boss, levels[1] + LEVELS_ABOVE_DUNGEON)),
        clientBosses(name).map(knownName),
      ),
      drops,
    ),
    quests: [...new Set(linked.map(([, quest]) => Number(quest)))],
  };
}

const linked = new Set(Object.values(dungeons).flatMap((sheet) => sheet.quests));
for (const [quest, { place, group }] of Object.entries(
  questCatalog.quests as Record<string, { place?: string; group?: string }>,
)) {
  if (group !== 'dungeon' || !place || linked.has(Number(quest))) continue;
  for (const { id, name } of loot.dungeons)
    if (isPartOf(name, place)) dungeons[id].quests.push(Number(quest));
}

const { items, keep, readSets, unread } = await openItemReader();

async function readRewards({
  choose, get, x: experience, money,
}: SiteQuest): Promise<Pick<SheetQuest, 'rewards' | 'unknownReward'>> {
  if (!experience && !money && !choose.length && !get.length) return { unknownReward: true };
  const options = choose.length > 1 ? { options: choose.length } : {};
  const offered: QuestReward[] = [
    ...get.map(({ i: item }) => ({ item })),
    ...choose.map(({ i: item }) => ({ item, ...options })),
  ];
  const rewards: QuestReward[] = [];
  for (const reward of offered) if (await keep(reward.item)) rewards.push(reward);
  return rewards.length ? { rewards } : {};
}

const quests: Record<string, SheetQuest> = {};
for (const id of new Set(Object.values(dungeons).flatMap((sheet) => sheet.quests))) {
  const quest = await need<SiteQuest>(`${data}/renwu/q/${id}.json`);
  if (!quest.l || quest.l > LEVEL_CAP) {
    for (const sheet of Object.values(dungeons))
      sheet.quests = sheet.quests.filter((entry) => entry !== id);
    continue;
  }
  quests[id] = {
    name: quest.n,
    level: quest.l,
    minLevel: quest.m ?? quest.l,
    ...(quest.x ? { experience: quest.x } : {}),
    ...readSide(quest.side),
    ...(quest.class ? { classes: quest.class.split(', ') } : {}),
    ...(quest.start?.n ? { giver: quest.start.n } : {}),
    ...(quest.start?.z ? { zone: quest.start.z } : {}),
    ...readChain(quest),
    ...(await readRewards(quest)),
  };
}

const target = join(import.meta.dir, '..', 'shared', 'dungeon-catalog.json');
await writeFile(
  target,
  `${JSON.stringify({
    source:
      'WCLBox WoW Forever Database; encounter names from the game client on Wago Tools; weapon damage and spell power from wowsims/forever (MIT)',
    build,
    generatedAt: new Date().toISOString(),
    dungeons,
    quests,
    items,
    sets: await readSets(build),
  })}\n`,
);
console.log(
  `Wrote ${target} (Forever ${build}): ${Object.keys(dungeons).length} dungeons, ${Object.keys(quests).length} quests, ${Object.keys(items).length} rewards`,
);
if (unread.size) console.warn(`Tooltip lines left out:\n${[...unread].join('\n')}`);
