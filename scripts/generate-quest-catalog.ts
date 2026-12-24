import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CatalogQuest } from '../shared/quest-catalog';

const SITE = 'https://wowforever.wclbox.com';
const REQUEST_GAP_MS = 125;
const LEVEL_CAP = 60;
const EXCLUDED_TYPES = new Set(['pvp', 'raid']);
const ZONE_GROUPS = new Set(['eastern-kingdoms', 'kalimdor']);
const DUNGEONS_LISTED_AS_ZONES = new Set(['Blackrock Depths', 'Blackrock Spire']);
const BATTLEGROUNDS = new Set(['Alterac Valley']);
const WIDESPREAD_SPOTS = 60;

interface ListedQuest {
  i: number;
  l: number | null;
  y: string;
  x: number | null;
}

interface QuestDetail {
  cat: { n: string; g: string };
  need?: unknown[];
  goals?: unknown[];
  end?: { z?: string };
  zones?: { n: string; r?: unknown[]; s?: unknown[] }[];
}

async function read<T>(path: string): Promise<T> {
  await Bun.sleep(REQUEST_GAP_MS);
  const response = await fetch(`${SITE}${path}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`${path} -> HTTP ${response.status}`);
  return (await response.json()) as T;
}

const isDungeon = ({ n, g }: QuestDetail['cat']) =>
  g === 'dungeon' || DUNGEONS_LISTED_AS_ZONES.has(n);

function placeOf({ cat, need, goals, end, zones }: QuestDetail): string | undefined {
  const listed = ZONE_GROUPS.has(cat.g) ? cat.n : undefined;
  const targets = (zones ?? [])
    .map(({ n, r, s }) => ({ name: n, spots: (r?.length ?? 0) + (s?.length ?? 0) }))
    .filter(({ name, spots }) => spots > 0 && !BATTLEGROUNDS.has(name));
  if (targets.some(({ name }) => name === listed)) return listed;
  if (targets.length)
    return targets.length === 1 && targets[0].spots < WIDESPREAD_SPOTS
      ? targets[0].name
      : undefined;
  return need?.length || goals?.length ? listed : (end?.z ?? listed);
}

const { release } = await read<{ release?: string }>('/site-version.json');
if (!release) throw new Error('WCLBox did not return a release id');
const data = `/_shuju/${release}/en`;
const { foreverBuild } = await read<{ foreverBuild?: string }>(`${data}/meta.json`);
if (!foreverBuild) throw new Error('WCLBox did not return a build');

const quests: Record<string, CatalogQuest> = {};
for (const { i: id, l: level, y: type, x: experience } of await read<ListedQuest[]>(
  `${data}/renwu/list.json`,
)) {
  if (!level || level > LEVEL_CAP || EXCLUDED_TYPES.has(type)) continue;
  const detail = await read<QuestDetail>(`${data}/renwu/q/${id}.json`);
  const inDungeon = isDungeon(detail.cat);
  const place = inDungeon ? detail.cat.n : type === 'dungeon' ? undefined : placeOf(detail);
  const group = inDungeon ? 'dungeon' : type === 'elite' ? 'elite' : undefined;
  quests[id] = {
    level,
    ...(place ? { place } : {}),
    ...(group ? { group } : {}),
    ...(experience ? { experience } : {}),
  };
}

const target = join(import.meta.dir, '..', 'shared', 'quest-catalog.json');
await writeFile(
  target,
  `${JSON.stringify({
    source: 'WCLBox WoW Forever Database',
    build: foreverBuild,
    generatedAt: new Date().toISOString(),
    quests,
  })}\n`,
);
console.log(`Wrote ${target} (Forever ${foreverBuild}): ${Object.keys(quests).length} quests`);
