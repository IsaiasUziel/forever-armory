import { readSimDatabase, simCommit, SIM_REPOSITORY } from './sim-database';

const HEALING = '4';
const SPELL_DAMAGE = '5';

interface SimItem {
  id: number;
  weaponSpeed?: number;
  scalingOptions?: Record<
    string,
    { weaponDamageMin?: number; weaponDamageMax?: number; stats?: Record<string, number> }
  >;
}

export interface ClientWeapon {
  damage: string;
  dps: number;
  healing: number;
  spellDamage: number;
}

export async function readClientWeapons() {
  const files = await Promise.all(
    (['leftover_db', 'db'] as const).map((name) => readSimDatabase<{ items: SimItem[] }>(name)),
  );
  const weapons = new Map<number, ClientWeapon>();
  for (const { id, weaponSpeed, scalingOptions } of files.flatMap(({ items }) => items)) {
    const { weaponDamageMin: low, weaponDamageMax: high, stats = {} } = scalingOptions?.['0'] ?? {};
    if (!low || !high || !weaponSpeed) continue;
    weapons.set(id, {
      damage: `${low} - ${high} Damage`,
      dps: Math.round(((low + high) / 2 / weaponSpeed) * 10) / 10,
      healing: stats[HEALING] ?? 0,
      spellDamage: stats[SPELL_DAMAGE] ?? 0,
    });
  }
  if (!weapons.size) throw new Error(`${SIM_REPOSITORY} has no weapons`);
  return { source: `https://github.com/${SIM_REPOSITORY} (MIT)`, commit: await simCommit(), weapons };
}
