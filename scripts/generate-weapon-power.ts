import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readClientWeapons } from './client-weapons';

const { source, commit, weapons: all } = await readClientWeapons();
const weapons = Object.fromEntries(
  [...all]
    .filter(([, { healing, spellDamage }]) => healing || spellDamage)
    .sort(([a], [b]) => a - b)
    .map(([id, { healing, spellDamage }]) => [id, [spellDamage, healing]]),
);
const target = join(import.meta.dir, '..', 'shared', 'weapon-power.json');
await writeFile(target, `${JSON.stringify({ source, commit, weapons })}\n`);
console.log(`Wrote ${target}: ${Object.keys(weapons).length} weapons`);
