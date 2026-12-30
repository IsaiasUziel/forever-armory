import { WINGS } from '../shared/dungeon-wings';
import { readSimDatabase, SIM_REPOSITORY } from './sim-database';
import { TRASH_WINGS } from './trash-wings';

const RELEASED_PHASE = 1;
const UNNAMED_SOURCES = new Set(['Trash', 'Multiple NPCs']);
const ZONES: Record<string, string> = {
  'sunken-temple': "The Temple of Atal'Hakkar",
  'hall-of-thanes': 'The Hall of Thanes',
  'shapers-terrace': "The Shaper's Terrace",
};
const WINGED_ZONES = Object.keys(WINGS);
const DIRE_MAUL_WEST_ENEMIES = [
  'Arcane Aberration', 'Arcane Torrent', 'Mana Remnant', 'Residual Monstrosity',
  'Eldreth Apparition', 'Eldreth Phantasm', 'Eldreth Spectre', 'Eldreth Spirit',
  'Ironbark Protector', 'Petrified Guardian', 'Petrified Treant',
];
const SOURCE_WINGS: Record<string, string> = {
  Tribute: 'Dire Maul North',
  Isalien: 'Dire Maul East',
  Pimgib: 'Dire Maul East',
  'Mor Grayhoof': 'Lower Blackrock Spire',
  'Scarlet Abbot': 'Scarlet Monastery Cathedral',
  "Sothos and Jarien's Heirlooms": 'Stratholme Main Gate',
  ...Object.fromEntries(DIRE_MAUL_WEST_ENEMIES.map((name) => [name, 'Dire Maul West'])),
};
const LISTED_NAMES: Record<string, string> = {
  'Chest of The Seven': 'The Seven',
  "Tor'Rel": "Izha'Rel and Tor'Rel",
};

interface SimDrop {
  npcId?: number;
  zoneId?: number;
  otherName?: string;
  category?: string;
}

interface SimDatabase {
  items: { id: number; phase?: number; sources?: { drop?: SimDrop }[] }[];
  npcs: { id: number; name: string }[];
  zones: { id: number; name: string }[];
}

export interface KnownLoot {
  id: string;
  name: string;
  bosses: string[];
  items: number[];
}

export interface SourcedDrop {
  item: number;
  bosses: string[];
}

const zoneOf = ({ id, name }: KnownLoot) =>
  ZONES[id] ?? WINGED_ZONES.find((zone) => name.includes(zone)) ?? name;
const cleanName = (name: string) => name.replaceAll('\\"', '"').trim();

export async function readDungeonDrops(dungeons: KnownLoot[]) {
  const { items, npcs, zones } = await readSimDatabase<SimDatabase>('db');
  const npcNames = new Map(npcs.map(({ id, name }) => [id, cleanName(name)]));
  const zoneNames = new Map(zones.map(({ id, name }) => [id, name]));
  const byZone = new Map<string, KnownLoot[]>();
  for (const dungeon of dungeons)
    byZone.set(zoneOf(dungeon), [...(byZone.get(zoneOf(dungeon)) ?? []), dungeon]);
  const drops = new Map(dungeons.map(({ id }) => [id, new Map<number, Set<string>>()]));

  function wingsOf(wings: KnownLoot[], item: number, source: string): KnownLoot[] {
    if (wings.length === 1) return wings;
    const named = wings.filter(
      ({ name, bosses }) => SOURCE_WINGS[source] === name || bosses.includes(source),
    );
    if (named.length) return named;
    const holding = wings.filter(
      (wing) => wing.items.includes(item) || TRASH_WINGS[wing.name]?.includes(item),
    );
    return holding.length ? holding : wings;
  }

  for (const { id: item, phase = RELEASED_PHASE, sources = [] } of items) {
    if (phase > RELEASED_PHASE) continue;
    for (const { drop } of sources) {
      const wings = byZone.get(zoneNames.get(drop?.zoneId ?? 0) ?? '');
      if (!drop || !wings) continue;
      const name =
        drop.category ?? npcNames.get(drop.npcId ?? 0) ?? cleanName(drop.otherName ?? '');
      const source = LISTED_NAMES[name] ?? name;
      for (const { id } of wingsOf(wings, item, source)) {
        const found = drops.get(id)!;
        const bosses = found.get(item) ?? new Set();
        if (source && !UNNAMED_SOURCES.has(source)) bosses.add(source);
        found.set(item, bosses);
      }
    }
  }
  const empty = dungeons.filter(({ id }) => !drops.get(id)!.size);
  if (empty.length)
    throw new Error(`${SIM_REPOSITORY} has no loot for ${empty.map(({ name }) => name).join(', ')}`);
  return (id: string): SourcedDrop[] =>
    [...drops.get(id)!].map(([item, bosses]) => ({ item, bosses: [...bosses] }));
}
