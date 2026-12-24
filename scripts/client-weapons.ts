const REPOSITORY = 'wowsims/forever';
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

async function read<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`);
  return (await response.json()) as T;
}

export async function readClientWeapons() {
  const { sha } = await read<{ sha: string }>(
    `https://api.github.com/repos/${REPOSITORY}/commits/HEAD`,
  );
  const files = await Promise.all(
    ['leftover_db', 'db'].map((name) =>
      read<{ items: SimItem[] }>(
        `https://raw.githubusercontent.com/${REPOSITORY}/${sha}/assets/database/${name}.json`,
      ),
    ),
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
  if (!weapons.size) throw new Error(`${REPOSITORY} has no weapons`);
  return { source: `https://github.com/${REPOSITORY} (MIT)`, commit: sha, weapons };
}
