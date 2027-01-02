import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BLIZZARD_ICONS, WOWHEAD_ICONS } from '../shared/game-art';

const SHARED = join(import.meta.dir, '../shared');
const TARGET = 'spare-icons.json';
const AT_ONCE = 20;

const icons = new Set<string>();
const files = (await readdir(SHARED, { recursive: true })).filter((file) => file.endsWith('.json'));
for (const file of files)
  JSON.parse(await readFile(join(SHARED, file), 'utf8'), (key, value: unknown) => {
    if (key === 'icon' && typeof value === 'string' && value)
      icons.add(value.endsWith('.jpg') ? value : `${value}.jpg`);
    return value;
  });

async function exists(url: string): Promise<boolean> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  await response.arrayBuffer();
  const { ok, status } = response;
  if (!ok && status !== 403 && status !== 404) throw new Error(`${url} -> HTTP ${status}`);
  return ok;
}

const spare: string[] = [];
const waiting = [...icons];
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let icon = waiting.pop(); icon; icon = waiting.pop()) {
      if (await exists(`${BLIZZARD_ICONS}/${icon}`)) continue;
      if (await exists(`${WOWHEAD_ICONS}/${icon}`)) spare.push(icon);
      else console.warn(`no image for ${icon}`);
    }
  }),
);
await writeFile(join(SHARED, TARGET), `${JSON.stringify(spare.sort(), null, 2)}\n`);
console.log(`${spare.length} of ${icons.size} icons are missing from Blizzard`);
