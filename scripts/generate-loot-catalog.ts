import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { need, openItemReader, SITE } from './item-reader';
import type { Dungeon } from '../shared/dungeon-loot';

const UNNAMED_SOURCE = 'Trash mobs';

const DUNGEON_NAMES: Record<string, string> = {
  'the-stockade': 'The Stockade', 'the-drowned-city': 'The Drowned City',
  'dire-maul-east': 'Dire Maul East', 'dire-maul-north': 'Dire Maul North',
  'dire-maul-west': 'Dire Maul West', 'kroldok-stronghold': "Krol'dok Stronghold",
  'alcaz-prison': 'Alcaz Prison', 'blackmaw-hold': 'Blackmaw Hold',
  'shapers-terrace': "Shaper's Terrace", 'stratholme-main-gate': 'Stratholme Main Gate',
  'stratholme-service-gate': 'Stratholme Service Gate',
};
const UNLISTED_LEVELS: Record<string, [number, number]> = {
  'city-of-dalaran': [28, 35], 'the-drowned-city': [35, 40],
};

interface SiteDungeon {
  qianzhi?: { levels?: [number, number] };
  bosses?: { n: string; items: { i: number; d?: string }[] }[];
}

const { release } = await need<{ release: string }>(`${SITE}/site-version.json`);
const data = `${SITE}/_shuju/${release}/en`;
const { foreverBuild: build } = await need<{ foreverBuild: string }>(`${data}/meta.json`);
const listed = await need<{ d: Record<string, unknown> }>(`${data}/dungeon-loot.json`);
const sources = await need<Record<string, { s: string; d: string }[]>>(`${data}/item-drops.json`);
const names = new Map(Object.values(sources).flat().map(({ s, d }) => [s, d]));

const { items, keep, readSets, unread } = await openItemReader();
const dungeons: Dungeon[] = [];
for (const id of Object.keys(listed.d)) {
  const { qianzhi, bosses = [] } = await need<SiteDungeon>(`${data}/dungeons/${id}.json`);
  const name = DUNGEON_NAMES[id] ?? names.get(id);
  const levels = qianzhi?.levels ?? UNLISTED_LEVELS[id];
  if (!name || !levels) throw new Error(`${id} has no name or level range`);
  const drops: Dungeon['drops'] = [];
  for (const { n: boss, items: loot } of bosses)
    for (const { i: item, d: chance } of loot)
      if (await keep(item))
        drops.push({
          item,
          boss: boss === UNNAMED_SOURCE ? null : boss,
          ...(chance ? { chance } : {}),
        });
  dungeons.push({ id, name, levels, drops });
}
dungeons.sort((a, b) => a.levels[0] - b.levels[0] || a.levels[1] - b.levels[1]);

const sets = await readSets(build);

const target = join(import.meta.dir, '..', 'shared', 'loot-catalog.json');
await writeFile(
  target,
  `${JSON.stringify({
    source: 'WCLBox WoW Forever Database; weapon damage and spell power from wowsims/forever (MIT)',
    build,
    generatedAt: new Date().toISOString(),
    dungeons,
    items,
    sets,
  })}\n`,
);
console.log(
  `Wrote ${target} (Forever ${build}): ${dungeons.length} dungeons, ${Object.keys(items).length} items, ${Object.keys(sets).length} sets`,
);
if (unread.size) console.warn(`Tooltip lines left out:\n${[...unread].join('\n')}`);
