import {
  canUse,
  enemyLand,
  isSuited,
  levelRange,
  rate,
  slotsFor,
  type Dungeon,
  type LootCatalog,
  type LootItem,
  type Rating,
} from './dungeon-loot';
import type { SheetQuest } from './dungeon-sheet';
import { WINGS } from './dungeon-wings';
import { mayHelp } from './item-effects';
import { addStat, type ItemStats, type StatKey } from './item-stats';
import { playstyleAt, worth, type Playstyle } from './playstyles';
import { unratedEffects } from './temporary-effects';
import type { Character } from './types';

export type GearSource =
  | { kind: 'quest'; quest: number; options?: number }
  | { kind: 'dungeon'; dungeon: string; bosses: string[] }
  | { kind: 'raid'; place: string; bosses: string[] }
  | { kind: 'creature'; place: string; names: string[] }
  | { kind: 'world' }
  | { kind: 'crafted'; profession: string }
  | { kind: 'vendor'; name: string; place: string; faction?: string }
  | { kind: 'reputation'; reputation: string; standing: number; faction?: string }
  | { kind: 'pvp'; ranked?: true; faction?: string };
export type SourceKind = GearSource['kind'];

export interface GearItem extends LootItem {
  sources: GearSource[];
  faction?: string;
  suffixes?: number[];
  budget?: number;
}

export type GearQuest = Omit<SheetQuest, 'rewards' | 'unknownReward' | 'experience'> & {
  group?: 'dungeon' | 'elite' | 'raid';
  dungeon?: string;
};

export interface GearSuffix {
  name: string;
  shares: ItemStats;
}

export interface GearCatalog {
  build: string;
  generatedAt: string;
  items: Record<string, GearItem>;
  quests: Record<string, GearQuest>;
  dungeons: Record<string, Pick<Dungeon, 'name' | 'levels'>>;
  suffixes: Record<string, GearSuffix>;
  sets: LootCatalog['sets'];
}

export const GEAR_GROUPS = ['easy', 'effort', 'luck', 'later'] as const;
export type GearGroup = (typeof GEAR_GROUPS)[number];

export interface Way {
  source: GearSource;
  group: GearGroup;
  fromLevel: number | null;
  inLog?: boolean;
  area?: string;
  after?: string;
  anyWing?: { instance: string; wings: Way[] };
}

export interface Upgrade {
  rating: Rating;
  ways: Way[];
  suffix: string | null;
}

export interface SlotReview {
  upgrades: Upgrade[];
  unrated: Upgrade[];
}

const LEVEL_CAP = 60;
const LEVELS_AHEAD = 10;
const LEVELS_ABOVE_QUEST = 2;
const HARDEST_QUEST_ABOVE = 5;
const LEAST_GAIN = 1;
const SHARE = 10_000;
const BOUND = 'Binds when picked up';
const PLAIN_GOODS = new Set<LootItem['quality']>(['COMMON', 'UNCOMMON']);
const NEEDED_SKILL = /^Requires ([A-Z][a-z]+) \((\d+)\)$/;

const FILES: Record<string, string> = {
  HEAD: 'head', NECK: 'neck', SHOULDER: 'shoulder', BACK: 'back', CHEST: 'chest',
  WRIST: 'wrist', HANDS: 'hands', WAIST: 'waist', LEGS: 'legs', FEET: 'feet',
  FINGER_1: 'finger', FINGER_2: 'finger', TRINKET_1: 'trinket', TRINKET_2: 'trinket',
  MAIN_HAND: 'weapon', OFF_HAND: 'weapon', RANGED: 'ranged',
};
export const gearFile = (slot: string): string | undefined => FILES[slot];
export const GEAR_FILES = [...new Set(Object.values(FILES))];
export const QUEST_REWARDS_FILE = 'quest-rewards';

type Player = Pick<
  Character,
  'level' | 'class' | 'race' | 'faction' | 'professions' | 'questsInProgress' | 'completedQuests'
>;

const isOpenTo = (faction: string | undefined, player: Player) =>
  !faction || faction === player.faction;

const hasSkill = ({ details }: GearItem, { professions }: Player) =>
  (details.requirements ?? []).every((line) => {
    const [, skill, level] = NEEDED_SKILL.exec(line) ?? [];
    return (
      !skill ||
      professions.some(
        ({ name, tiers }) => name === skill && tiers.some((tier) => tier.level >= Number(level)),
      )
    );
  });

function questWay(
  source: Extract<GearSource, { kind: 'quest' }>,
  quest: GearQuest | undefined,
  player: Player,
): Way | null {
  if (!quest || !isOpenTo(quest.faction, player)) return null;
  if (quest.races && !quest.races.includes(player.race)) return null;
  if (quest.classes && !quest.classes.includes(player.class)) return null;
  const done = new Set(player.completedQuests?.map(({ id }) => id));
  if (done.has(source.quest)) return null;
  const active = player.questsInProgress.find(({ id }) => id === source.quest);
  const inLog = active !== undefined;
  const after = inLog || quest.after?.ids.some((id) => done.has(id)) ? undefined : quest.after?.name;
  const hard = quest.group || after || quest.level > player.level + LEVELS_ABOVE_QUEST;
  return {
    source,
    group: hard ? 'effort' : 'easy',
    fromLevel: inLog ? null : Math.max(quest.minLevel, quest.level - HARDEST_QUEST_ABOVE),
    ...(inLog ? { inLog } : {}),
    ...(active?.area ? { area: active.area } : {}),
    ...(after ? { after } : {}),
  };
}

function wayOf(
  source: GearSource,
  item: GearItem,
  { quests, dungeons }: Pick<GearCatalog, 'quests' | 'dungeons'>,
  player: Player,
): Way | null {
  const tradable = item.details.binding !== BOUND;
  switch (source.kind) {
    case 'quest':
      return questWay(source, quests[source.quest], player);
    case 'dungeon': {
      const [low, high] = dungeons[source.dungeon].levels;
      const outgrown = player.level > high && !enemyLand({ id: source.dungeon }, player);
      return { source, group: outgrown ? 'easy' : 'effort', fromLevel: low };
    }
    case 'raid':
      return { source, group: 'effort', fromLevel: LEVEL_CAP };
    case 'creature':
      return { source, group: tradable ? 'luck' : 'effort', fromLevel: null };
    case 'world':
      return { source, group: 'luck', fromLevel: null };
    case 'crafted': {
      const own = player.professions.find(({ name }) => name === source.profession);
      if (!own) return tradable ? { source, group: 'luck', fromLevel: null } : null;
      const known = own.tiers.some(({ recipes }) => recipes.some(({ name }) => name === item.name));
      return { source, group: known ? 'easy' : 'effort', fromLevel: null };
    }
    case 'vendor':
      return isOpenTo(source.faction, player)
        ? { source, group: PLAIN_GOODS.has(item.quality) ? 'easy' : 'effort', fromLevel: null }
        : null;
    case 'reputation':
    case 'pvp':
      return isOpenTo(source.faction, player) ? { source, group: 'effort', fromLevel: null } : null;
  }
}

const byEase = (a: Way, b: Way) =>
  GEAR_GROUPS.indexOf(a.group) - GEAR_GROUPS.indexOf(b.group) ||
  (a.fromLevel ?? 0) - (b.fromLevel ?? 0);

const isWingOf = (wings: string[], source: GearSource) =>
  source.kind === 'dungeon' && !source.bosses.length && wings.includes(source.dungeon);

function joinWings(ways: Way[], sources: GearSource[]): Way[] {
  return Object.entries(WINGS).reduce((joined, [instance, wings]) => {
    if (sources.filter((source) => isWingOf(wings, source)).length < wings.length) return joined;
    const open = joined.filter(({ source }) => isWingOf(wings, source));
    return joined.flatMap((way) => {
      if (way === open[0]) return [{ ...way, anyWing: { instance, wings: open } }];
      return open.includes(way) ? [] : [way];
    });
  }, ways);
}

export function waysTo(
  item: GearItem,
  catalog: Pick<GearCatalog, 'quests' | 'dungeons'>,
  player: Player,
  levelsAhead = LEVELS_AHEAD,
): Way[] {
  if (!isOpenTo(item.faction, player) || !hasSkill(item, player)) return [];
  const ways = item.sources
    .flatMap((source): Way[] => {
      const way = wayOf(source, item, catalog, player);
      if (!way) return [];
      const fromLevel = Math.max(way.fromLevel ?? 0, item.requiredLevel);
      if (fromLevel > player.level + levelsAhead) return [];
      if (fromLevel <= player.level) return [{ ...way, fromLevel: null }];
      return way.group === 'luck' ? [] : [{ ...way, group: 'later', fromLevel }];
    })
    .sort(byEase);
  return joinWings(ways, item.sources);
}

export function recommendedLevel(
  { source, anyWing }: Way,
  { quests, dungeons }: Pick<GearCatalog, 'quests' | 'dungeons'>,
  level: number,
): string | null {
  if (source.kind === 'quest') {
    const quest = quests[source.quest];
    return level < quest.level ? String(quest.level) : null;
  }
  if (source.kind !== 'dungeon') return null;
  const ranges = (anyWing?.wings ?? [{ source }]).flatMap(({ source: wing }) =>
    wing.kind === 'dungeon' ? dungeons[wing.dungeon].levels : [],
  );
  const levels: [number, number] = [Math.min(...ranges), Math.max(...ranges)];
  return level < levels[1] ? levelRange({ levels }) : null;
}

function withSuffix({ shares }: GearSuffix, item: GearItem): ItemStats {
  const stats = { ...item.stats };
  for (const [key, share] of Object.entries(shares))
    addStat(stats, key as StatKey, Math.round((share * item.budget!) / SHARE));
  return stats;
}

function bestVariant(
  item: GearItem,
  suffixes: GearCatalog['suffixes'],
  style: Playstyle,
  slot: string,
): { piece: LootItem; suffix: string | null } {
  if (!item.suffixes || !item.budget) return { piece: item, suffix: null };
  const [best] = item.suffixes
    .map((id) => ({ name: suffixes[id].name, stats: withSuffix(suffixes[id], item) }))
    .sort((a, b) => worth(b.stats, style, slot) - worth(a.stats, style, slot));
  return {
    piece: { ...item, name: `${item.name} ${best.name}`, stats: best.stats },
    suffix: best.name,
  };
}

function rateGear(
  id: number,
  item: GearItem,
  ways: Way[],
  { suffixes }: GearCatalog,
  character: Character,
  style: Playstyle,
  slot: string,
): Upgrade {
  const { piece, suffix } = bestVariant(
    item, suffixes, playstyleAt(style, character.level), slot,
  );
  return { rating: rate({ item: id, bosses: [] }, piece, character, style, slot), ways, suffix };
}

export function upgradeOf(
  catalog: GearCatalog,
  character: Character,
  style: Playstyle,
  slot: string,
  id: number,
): Upgrade | null {
  const item = catalog.items[id];
  if (!item) return null;
  const ways = waysTo(item, catalog, character, Infinity);
  return rateGear(id, item, ways, catalog, character, style, slot);
}

const biggestGainFirst = (a: Upgrade, b: Upgrade) =>
  b.rating.gain - a.rating.gain || a.rating.piece.name.localeCompare(b.rating.piece.name);
const isUpgrade = ({ rating }: Upgrade) => isSuited(rating) && rating.gain >= LEAST_GAIN;
const strongestFirst = (a: Upgrade, b: Upgrade) =>
  b.rating.piece.itemLevel - a.rating.piece.itemLevel ||
  a.rating.piece.name.localeCompare(b.rating.piece.name);

export function reviewSlot(
  catalog: GearCatalog,
  character: Character,
  style: Playstyle,
  slot: string,
  owned: ReadonlySet<number> = new Set(),
): SlotReview {
  const upgrades: Upgrade[] = [];
  const unrated: Upgrade[] = [];
  for (const [id, item] of Object.entries(catalog.items)) {
    if (owned.has(Number(id)) || !slotsFor(item, character).includes(slot)) continue;
    const ways = waysTo(item, catalog, character);
    if (!ways.length) continue;
    const level = Math.max(character.level, ways[0].fromLevel ?? 0);
    if (!canUse(item, { class: character.class, level })) continue;
    const upgrade = rateGear(Number(id), item, ways, catalog, character, style, slot);
    const { rating } = upgrade;
    if (isUpgrade(upgrade)) upgrades.push(upgrade);
    else if (rating.verdict === 'check' && mayHelp(unratedEffects(rating.item, rating.piece.effects), style, slot))
      unrated.push(upgrade);
  }
  return { upgrades: upgrades.sort(biggestGainFirst), unrated: unrated.sort(strongestFirst) };
}

const wearableFirst = (a: Upgrade, b: Upgrade) =>
  Number(a.ways[0].fromLevel !== null) - Number(b.ways[0].fromLevel !== null);

export function rewardsInLog(
  catalog: GearCatalog,
  character: Character,
  style: Playstyle,
  owned: ReadonlySet<number> = new Set(),
): Upgrade[] {
  const active = new Set(character.questsInProgress.map(({ id }) => id));
  const useful = Object.entries(catalog.items).flatMap(([id, item]): Upgrade[] => {
    const isOffered = item.sources.some(
      (source) => source.kind === 'quest' && active.has(source.quest),
    );
    if (!isOffered || owned.has(Number(id)) || !canUse(item, character)) return [];
    const [best] = slotsFor(item, character)
      .flatMap((slot) => upgradeOf(catalog, character, style, slot, Number(id)) ?? [])
      .filter(isUpgrade)
      .sort(biggestGainFirst);
    const ways = best?.ways.filter(({ inLog }) => inLog) ?? [];
    return ways.length ? [{ ...best, ways }] : [];
  });
  const chosen = new Set<number>();
  return useful
    .sort((a, b) => wearableFirst(a, b) || biggestGainFirst(a, b))
    .filter(({ ways: [{ source }] }) => {
      if (source.kind !== 'quest' || !source.options) return true;
      return !chosen.has(source.quest) && chosen.add(source.quest);
    });
}

export const inGroup = (upgrades: Upgrade[], group: GearGroup) =>
  upgrades.filter(({ ways }) => ways[0].group === group);

type Quests = GearCatalog['quests'];
type WayTest = (way: Way, piece: LootItem, quests: Quests) => boolean;

const sourceIs =
  (...kinds: SourceKind[]): WayTest =>
  ({ source }) =>
    kinds.includes(source.kind);
const isDrop = sourceIs('dungeon', 'raid');
const isSold = sourceIs('vendor', 'reputation', 'pvp');

function needsDungeon(way: Way, piece: LootItem, quests: Quests): boolean {
  if (way.source.kind !== 'quest') return isDrop(way, piece, quests);
  const { group } = quests[way.source.quest];
  return group === 'dungeon' || group === 'raid';
}

const FILTERS = {
  easy: ({ group }) => group === 'easy',
  noDungeons: (...way) => !needsDungeon(...way),
  bought: (way, piece, quests) =>
    isSold(way, piece, quests) || (way.group === 'luck' && piece.details.binding !== BOUND),
  quest: sourceIs('quest'),
  dungeon: isDrop,
  crafted: sourceIs('crafted'),
  enemies: sourceIs('creature', 'world'),
} satisfies Record<string, WayTest>;
export type UpgradeFilter = keyof typeof FILTERS;
const UPGRADE_FILTERS = Object.keys(FILTERS) as UpgradeFilter[];

export const filterUpgrades = (
  upgrades: Upgrade[],
  filter: UpgradeFilter,
  quests: Quests,
): Upgrade[] =>
  upgrades.flatMap(({ ways, ...upgrade }) => {
    const test: WayTest = FILTERS[filter];
    const matching = ways.filter((way) => test(way, upgrade.rating.piece, quests));
    return matching.length ? [{ ...upgrade, ways: matching }] : [];
  });

const countWays = (upgrades: Upgrade[]) =>
  upgrades.reduce((count, { ways }) => count + ways.length, 0);

export function usefulFilters(upgrades: Upgrade[], quests: Quests): UpgradeFilter[] {
  const all = countWays(upgrades);
  return UPGRADE_FILTERS.filter((filter) => {
    const kept = countWays(filterUpgrades(upgrades, filter, quests));
    return kept > 0 && kept < all;
  });
}
