import { MAX_LEVEL, RAIDS } from '../shared/endgame';
import type { Drop, LootCatalog } from '../shared/dungeon-loot';
import type { GearCatalog } from '../shared/gear-upgrades';

const idOf = (name: string) =>
  name.toLowerCase().replaceAll("'", '').replaceAll(' ', '-');

export function raidCatalog(catalogs: GearCatalog[]): LootCatalog {
  const [{ build, generatedAt }] = catalogs;
  const items: LootCatalog['items'] = {};
  const drops = new Map<string, Drop[]>(RAIDS.map(({ name }) => [name, []]));
  for (const [id, { sources, ...piece }] of catalogs.flatMap((catalog) =>
    Object.entries(catalog.items),
  ))
    for (const source of sources) {
      if (source.kind !== 'raid') continue;
      drops.get(source.place)?.push({ item: Number(id), bosses: source.bosses });
      items[id] = piece;
    }
  return {
    build,
    generatedAt,
    dungeons: [...drops].map(([name, found]) => ({
      id: idOf(name),
      name,
      levels: [MAX_LEVEL, MAX_LEVEL],
      raid: true,
      drops: found,
    })),
    items,
    sets: {},
  };
}
