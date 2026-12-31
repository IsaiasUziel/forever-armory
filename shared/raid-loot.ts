import type { Dungeon, LootCatalog } from './dungeon-loot';
import { RAIDS, type RaidReference } from './endgame';

export const raidReference = ({ name }: Pick<Dungeon, 'name'>): RaidReference | undefined =>
  RAIDS.find((raid) => raid.name === name);

export const withRaids = (loot: LootCatalog, raids: LootCatalog): LootCatalog => ({
  ...loot,
  dungeons: [...loot.dungeons, ...raids.dungeons],
  items: { ...raids.items, ...loot.items },
  sets: { ...raids.sets, ...loot.sets },
});
