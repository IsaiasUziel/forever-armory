import { isPartOf, placeKey } from './dungeon-sheet';
import { RAIDS } from './endgame';
import type { GearCatalog, Upgrade, Way } from './gear-upgrades';
import { nextStep, type ChainPlayer, type QuestChains } from './quest-chains';
import { CITY_FACTION } from './trainers';

const ENTRANCES: Record<string, string[]> = {
  'Alcaz Prison': ['Dustwallow Marsh'],
  'Blackfathom Deeps': ['Ashenvale'],
  Blackrock: ['Burning Steppes', 'Searing Gorge'],
  'Blackmaw Hold': ['Azshara'],
  'City of Dalaran': ['Alterac Mountains'],
  'Dire Maul': ['Feralas'],
  'Excavation Site': ['Wetlands'],
  Gnomeregan: ['Dun Morogh'],
  'Hall of Thanes': ['Ironforge'],
  "Krol'dok Stronghold": ['Riverglades'],
  Maraudon: ['Desolace'],
  'Ragefire Chasm': ['Orgrimmar'],
  Razorfen: ['The Barrens'],
  'Ruins of Lordaeron': ['Tirisfal Glades'],
  'Scarlet Monastery': ['Tirisfal Glades'],
  Scholomance: ['Western Plaguelands'],
  'Shadowfang Keep': ['Silverpine Forest'],
  "Shaper's Terrace": ["Un'Goro Crater"],
  Stratholme: ['Eastern Plaguelands'],
  'Sunken Temple': ['Swamp of Sorrows'],
  'The Deadmines': ['Westfall'],
  'The Stockade': ['Stormwind'],
  Uldaman: ['Badlands'],
  'Wailing Caverns': ['The Barrens'],
  "Zul'Farrak": ['Tanaris'],
  ...Object.fromEntries(RAIDS.map(({ name, location }) => [name, [location]])),
};
const OTHER_NAMES: Record<string, string> = {
  'Stormwind City': 'Stormwind',
  Undercity: 'The Undercity',
};

export const entranceZones = (place: string): string[] =>
  Object.entries(ENTRANCES).find(([name]) => isPartOf(place, name))?.[1] ?? [];

function zonesAt(place: string | undefined): string[] {
  if (!place) return [];
  const inside = entranceZones(place);
  return inside.length ? inside : [OTHER_NAMES[place] ?? place];
}

const OPPOSING: Record<string, string> = { Alliance: 'Horde', Horde: 'Alliance' };
const CITY_SIDES = new Map(
  Object.entries(CITY_FACTION).map(([city, side]) => [placeKey(city), side]),
);

export function isEnemyCity(zone: string, { faction }: Pick<ChainPlayer, 'faction'>): boolean {
  const side = CITY_SIDES.get(placeKey(zone));
  return side !== undefined && side === OPPOSING[faction];
}

export type ZonesOf = (way: Way) => string[];

export function zoneFinder(
  { quests, dungeons }: Pick<GearCatalog, 'quests' | 'dungeons'>,
  player: ChainPlayer,
  chains: QuestChains | null = null,
): ZonesOf {
  const startZones = new Set(Object.values(quests).flatMap(({ zone }) => zone ?? []));
  const questZones = ({ inLog, area }: Way, id: number): string[] => {
    const { dungeon, zone } = quests[id];
    const inside = entranceZones(dungeon ?? '');
    if (inLog) {
      const active = zonesAt(area).filter((name) => startZones.has(name));
      return [inside, active, zonesAt(zone)].find(({ length }) => length) ?? [];
    }
    const step = chains && nextStep(chains, id, player);
    const start = zonesAt(step ? step.zone : zone);
    return start.length || (step && step.left > 1) ? start : inside;
  };
  return (way) => {
    const { source } = way;
    switch (source.kind) {
      case 'quest':
        return questZones(way, source.quest);
      case 'dungeon':
        return entranceZones(dungeons[source.dungeon].name);
      case 'raid':
        return entranceZones(source.place);
      case 'creature':
      case 'vendor':
        return zonesAt(source.place);
      case 'world':
      case 'crafted':
      case 'reputation':
      case 'pvp':
        return [];
    }
  };
}

export const upgradesIn = (zone: string, upgrades: Upgrade[], zonesOf: ZonesOf): Upgrade[] =>
  upgrades.flatMap((upgrade) => {
    const ways = upgrade.ways.filter((way) => zonesOf(way).includes(zone));
    return ways.length ? [{ ...upgrade, ways }] : [];
  });

export function zoneCounts(
  upgrades: Upgrade[],
  unrated: Upgrade[],
  zonesOf: ZonesOf,
): [string, number][] {
  const zonesIn = (pieces: Upgrade[]) =>
    pieces.flatMap(({ ways }) => [...new Set(ways.flatMap(zonesOf))]);
  const counts = new Map(zonesIn(unrated).map((zone) => [zone, 0]));
  for (const zone of zonesIn(upgrades)) counts.set(zone, (counts.get(zone) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a.localeCompare(b));
}
