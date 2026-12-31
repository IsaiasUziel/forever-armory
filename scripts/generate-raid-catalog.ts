import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { openItemReader, readEach } from './item-reader';
import { raidCatalog } from './raid-pieces';
import { readSimDatabase } from './sim-database';
import { GEAR_FILES, type GearCatalog } from '../shared/gear-upgrades';

const shared = join(import.meta.dir, '..', 'shared');
const catalogs = await Promise.all(
  GEAR_FILES.map(
    (file): Promise<GearCatalog> => Bun.file(join(shared, 'gear-upgrades', `${file}.json`)).json(),
  ),
);
const catalog = raidCatalog(catalogs);
const { items } = await readSimDatabase<{ items: { id: number; setId?: number }[] }>('db');
const { items: described, keep, readSets } = await openItemReader();
await readEach(
  items.filter(({ id, setId }) => setId && catalog.items[id]).map(({ id }) => id),
  keep,
);
for (const [id, { set }] of Object.entries(described))
  if (set !== undefined) catalog.items[id].set = set;
catalog.sets = await readSets(catalog.build);

const target = join(shared, 'raid-catalog.json');
await writeFile(target, `${JSON.stringify(catalog)}\n`);
console.log(
  `Wrote ${target} (Forever ${catalog.build}): ${Object.keys(catalog.items).length} items, ${Object.keys(catalog.sets).length} sets`,
);
