import { armorWeight, heaviestArmor } from './armor';
import { reviewGear } from './endgame';
import { mayHelp, mostExtra } from './item-effects';
import {
  total,
  weaponSpeed,
  withEffects,
  wornStats,
  type ItemStats,
  type StatKey,
} from './item-stats';
import { lootEquipment } from './loot-equipment';
import {
  coreWorth,
  playstyleAt,
  strikeShare,
  usefulDps,
  worth,
  type Playstyle,
} from './playstyles';
import { lostBonuses, type LostBonus } from './set-bonuses';
import { statCaps, type CapReader } from './stat-caps';
import {
  effectGain,
  effectWorth,
  isFelt,
  unratedEffects,
  type EffectGain,
} from './temporary-effects';
import type { Character, EquipmentItem, ItemDetails } from './types';

export type LootDetails = Partial<
  Pick<
    ItemDetails,
    'binding' | 'unique' | 'subclass' | 'damage' | 'speed' | 'requirements' | 'description'
  >
>;

export interface LootSet {
  name: string;
  pieces: { id: number; name: string }[];
  effects: string[];
}

export interface LootItem {
  name: string;
  quality: EquipmentItem['quality'];
  itemLevel: number;
  requiredLevel: number;
  slot: string;
  type: string;
  icon: string;
  stats: ItemStats;
  details: LootDetails;
  set?: number;
  effects?: string[];
  classes?: string[];
}

export interface Drop {
  item: number;
  bosses: string[];
}

export interface Dungeon {
  id: string;
  name: string;
  levels: [number, number];
  raid?: true;
  drops: Drop[];
}

export interface LootCatalog {
  build: string;
  generatedAt: string;
  dungeons: Dungeon[];
  items: Record<string, LootItem>;
  sets: Record<string, LootSet>;
}

export type Verdict = 'empty' | 'better' | 'sturdier' | 'similar' | 'worse' | 'check' | 'worn';

export interface StatChange {
  key: StatKey;
  value: number;
}

export type Advice = 'equip' | 'covered';

export interface RatedDrop extends Drop {
  collected: boolean;
  advice: Advice | null;
  piece: LootItem;
  slot: string;
  verdict: Verdict;
  gain: number;
  replaces: EquipmentItem[];
  changes: StatChange[];
  capped: StatKey[];
  counted: ItemStats;
  lostBonuses: LostBonus[];
  averageHit: { next: number; current: number } | null;
  effect: EffectGain | null;
  wornEffects: (EffectGain & { name: string })[];
  fromLevel: number | null;
}

export interface DungeonReview {
  dungeon: Dungeon;
  suited: RatedDrop[];
  others: RatedDrop[];
}

const TWO_HAND = 'Two-Hand';
const OFF_HAND_ONLY = new Set(['Shield', 'Held In Off-hand', 'Off Hand']);
const SLOTS: Record<string, string[]> = {
  Head: ['HEAD'], Neck: ['NECK'], Shoulder: ['SHOULDER'], Back: ['BACK'], Chest: ['CHEST'],
  Wrist: ['WRIST'], Hands: ['HANDS'], Waist: ['WAIST'], Legs: ['LEGS'], Feet: ['FEET'],
  Finger: ['FINGER_1', 'FINGER_2'], Trinket: ['TRINKET_1', 'TRINKET_2'],
  'Main Hand': ['MAIN_HAND'], 'One-Hand': ['MAIN_HAND'], [TWO_HAND]: ['MAIN_HAND'],
  Shield: ['OFF_HAND'], 'Held In Off-hand': ['OFF_HAND'], 'Off Hand': ['OFF_HAND'],
  Ranged: ['RANGED'], Thrown: ['RANGED'], Relic: ['RANGED'],
};
export const LOOT_SLOTS = new Set(Object.keys(SLOTS));
const HANDS_IN_USE = /^(MAIN|OFF)_HAND$/;
const NAMED_BOSSES = 3;

export function dropSource(
  bosses: string[],
  { several, more }: { several: string; more: (count: number) => string },
): string {
  if (!bosses.length) return several;
  return bosses.length > NAMED_BOSSES
    ? `${bosses[0]} ${more(bosses.length - 1)}`
    : bosses.join(', ');
}

export const competesFor = ({ slot }: LootItem, worn: string): boolean =>
  SLOTS[slot].some(
    (entry) => entry === worn || (HANDS_IN_USE.test(entry) && HANDS_IN_USE.test(worn)),
  );
const SLOT_ORDER = [
  'HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET',
  'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2', 'MAIN_HAND', 'OFF_HAND', 'RANGED',
];

const SWORDS = ['One-Handed Swords', 'Two-Handed Swords'];
const AXES = ['One-Handed Axes', 'Two-Handed Axes'];
const MACES = ['One-Handed Maces', 'Two-Handed Maces'];
const BOWS = ['Bow', 'Gun', 'Crossbow'];
const CLASS_WEAPONS: Record<string, string[]> = {
  Warrior: [
    ...SWORDS, ...AXES, ...MACES, ...BOWS, 'Thrown', 'Dagger', 'Fist Weapon', 'Polearm', 'Staff',
    'Shield',
  ],
  Paladin: [...SWORDS, ...AXES, ...MACES, 'Polearm', 'Shield', 'Libram'],
  Hunter: [...SWORDS, ...AXES, ...BOWS, 'Dagger', 'Fist Weapon', 'Polearm', 'Staff'],
  Rogue: [
    'One-Handed Swords', 'One-Handed Axes', 'One-Handed Maces', ...BOWS, 'Thrown', 'Dagger',
    'Fist Weapon',
  ],
  Priest: ['One-Handed Maces', 'Dagger', 'Staff', 'Wand'],
  Shaman: [...AXES, ...MACES, 'Dagger', 'Fist Weapon', 'Staff', 'Shield', 'Totem'],
  Mage: ['One-Handed Swords', 'Dagger', 'Staff', 'Wand'],
  Warlock: ['One-Handed Swords', 'Dagger', 'Staff', 'Wand'],
  Druid: [...MACES, 'Dagger', 'Fist Weapon', 'Polearm', 'Staff', 'Idol'],
};
const DUAL_WIELD = new Set(['Warrior', 'Hunter', 'Rogue']);
const WEARABLE_BY_ALL = new Set(['Miscellaneous', 'Cloth']);

const CLEARLY_BETTER = 1.1;
const LEAST_GAIN = 1;

export function canUse(
  { type, slot, classes }: LootItem,
  { class: characterClass, level }: Pick<Character, 'class' | 'level'>,
): boolean {
  if (classes && !classes.includes(characterClass)) return false;
  if (slot === 'Off Hand' && !DUAL_WIELD.has(characterClass)) return false;
  if (WEARABLE_BY_ALL.has(type)) return true;
  const weight = armorWeight(type);
  return weight >= 0
    ? weight <= armorWeight(heaviestArmor(characterClass, level) ?? undefined)
    : (CLASS_WEAPONS[characterClass]?.includes(type) ?? false);
}

export const slotsFor = (
  { slot }: LootItem,
  { class: characterClass }: Pick<Character, 'class'>,
): string[] =>
  slot === 'One-Hand' && DUAL_WIELD.has(characterClass) ? [...SLOTS[slot], 'OFF_HAND'] : SLOTS[slot];

export const statsOf = ({ stats, effects }: Pick<LootItem, 'stats' | 'effects'>): ItemStats =>
  withEffects(stats, effects);

export const mayVary = ({ stats, effects }: LootItem): boolean =>
  !effects && Object.keys(stats).every((key) => key === 'armor' || key === 'dps');

function changesBetween(next: ItemStats, current: ItemStats): StatChange[] {
  const keys = new Set([...Object.keys(next), ...Object.keys(current)] as StatKey[]);
  return [...keys]
    .map((key) => ({
      key,
      value: Math.round(((next[key] ?? 0) - (current[key] ?? 0)) * 10) / 10,
    }))
    .filter(({ value }) => value !== 0);
}

const NOTICEABLE_SPEED = 0.3;
const RELIES_ON_STRIKES = 0.5;

function averageHits(
  piece: LootItem,
  replaces: EquipmentItem[],
  style: Playstyle,
  slot: string,
): RatedDrop['averageHit'] {
  const worn = replaces.find((item) => item.slot === slot);
  const next = weaponSpeed(piece.details);
  const current = weaponSpeed(worn?.details);
  if (strikeShare(style, slot) < RELIES_ON_STRIKES || !worn || !next || !current) return null;
  if (Math.abs(next - current) < NOTICEABLE_SPEED) return null;
  return {
    next: Math.round((piece.stats.dps ?? 0) * next),
    current: Math.round((wornStats(worn).dps ?? 0) * current),
  };
}

const DAGGER = 'Dagger';

export type Rating = Omit<RatedDrop, 'collected' | 'advice'>;

const readers = new WeakMap<Character, Map<string, CapReader>>();

function capsOf(character: Character, style: Playstyle): CapReader {
  const known = readers.get(character) ?? new Map<string, CapReader>();
  readers.set(character, known);
  const reader = known.get(style.id) ?? statCaps(character, style);
  known.set(style.id, reader);
  return reader;
}

export function rate(
  drop: Drop,
  piece: LootItem,
  character: Character,
  playstyle: Playstyle,
  only?: string,
): Rating {
  const style = playstyleAt(playstyle, character.level);
  const pieceStats = statsOf(piece);
  const worn = new Map(character.equipment.map((item) => [item.slot, item]));
  const mainHand = worn.get('MAIN_HAND');
  const usesTwoHands = mainHand?.twoHanded === true;
  const wornIn = (slot: string): EquipmentItem[] => {
    const slots =
      piece.slot === TWO_HAND
        ? ['MAIN_HAND', 'OFF_HAND']
        : slot === 'OFF_HAND' && usesTwoHands
          ? ['MAIN_HAND']
          : [slot];
    return slots.flatMap((entry) => worn.get(entry) ?? []);
  };
  const caps = capsOf(character, style);
  const counted = (pieces: ItemStats[], replaced: EquipmentItem[]) =>
    caps(total(pieces), new Set(replaced.map((item) => item.slot)));
  const offHand = worn.get('OFF_HAND');
  const fitsOffHand =
    piece.slot === 'One-Hand' &&
    DUAL_WIELD.has(character.class) &&
    mainHand !== undefined &&
    !usesTwoHands &&
    (!offHand || offHand.details?.dps !== undefined);
  const changesAttacks =
    character.class === 'Rogue' &&
    mainHand?.details?.subclass !== undefined &&
    (piece.type === DAGGER) !== (mainHand.details.subclass === DAGGER);
  const inHand = (stats: ItemStats, details: { speed?: string } | undefined, slot: string) =>
    stats.dps
      ? {
          ...stats,
          dps: usefulDps(
            stats.dps, changesAttacks ? undefined : weaponSpeed(details), style, slot,
          ),
        }
      : stats;
  const compareIn = (slot: string) => {
    const replaces = wornIn(slot);
    const offered = counted([inHand(pieceStats, piece.details, slot)], replaces);
    const given = counted(
      replaces.map((item) => inHand(wornStats(item), item.details, item.slot)), replaces,
    );
    const effect = effectGain(drop.item, style, slot);
    const wornEffects = replaces.map((item) => ({
      name: item.name, slot: item.slot, ...effectGain(item.id, style, item.slot),
    }));
    const valueWith = (worthOf: typeof worth) => ({
      next: worthOf(offered.stats, style, slot) + effectWorth(effect, style, slot, worthOf),
      before: wornEffects.reduce(
        (sum, entry) => sum + effectWorth(entry, style, entry.slot, worthOf),
        worthOf(given.stats, style, slot),
      ),
    });
    const { next, before } = valueWith(worth);
    const core = valueWith(coreWorth);
    return {
      slot, replaces, offered, effect, wornEffects, next, before, gain: next - before,
      improvesRole: core.next > core.before,
    };
  };
  const { slot, replaces, offered, effect, wornEffects, next, before, gain, improvesRole } = (
    only ? [only] : [...SLOTS[piece.slot], ...(fitsOffHand ? ['OFF_HAND'] : [])]
  )
    .map(compareIn)
    .reduce((best, option) => (option.gain > best.gain ? option : best));
  const needsOneHander =
    (OFF_HAND_ONLY.has(piece.slot) || (only === 'OFF_HAND' && !fitsOffHand)) && usesTwoHands;
  const givesUpShield = style.usesShield === true && piece.slot === TWO_HAND;
  const verdict = (): Verdict => {
    if (character.equipment.some(({ id }) => id === drop.item)) return 'worn';
    if (needsOneHander || givesUpShield) return 'check';
    if (!replaces.length && next > 0) return 'empty';
    const isClearlyBetter = (value: number) =>
      value - before >= LEAST_GAIN && value >= before * CLEARLY_BETTER;
    if (isClearlyBetter(next) && improvesRole) return 'better';
    const extra = mostExtra(unratedEffects(drop.item, piece.effects), style, slot);
    if (extra === null || (extra > 0 && isClearlyBetter(next + extra)) || mayVary(piece))
      return 'check';
    if (isClearlyBetter(next))
      return replaces.some((item) =>
        mayHelp(unratedEffects(item.id, item.details?.spells), style, item.slot),
      )
        ? 'check'
        : 'sturdier';
    return Math.abs(gain) < Math.max(LEAST_GAIN, before * (CLEARLY_BETTER - 1))
      ? 'similar'
      : 'worse';
  };
  return {
    ...drop,
    piece,
    slot,
    verdict: verdict(),
    gain,
    replaces,
    changes: changesBetween(pieceStats, total(replaces.map(wornStats))),
    capped: offered.capped,
    counted: offered.stats,
    lostBonuses: lostBonuses(replaces, [piece.name]),
    averageHit: changesAttacks ? null : averageHits(piece, replaces, style, slot),
    effect: isFelt(effect) ? effect : null,
    wornEffects: wornEffects
      .filter(isFelt)
      .map(({ name, stats, damage }) => ({ name, stats, damage })),
    fromLevel: piece.requiredLevel > character.level ? piece.requiredLevel : null,
  };
}

const slotRank = (slot: string) => SLOT_ORDER.indexOf(slot);
export const isSuited = ({ verdict }: Pick<RatedDrop, 'verdict'>) =>
  verdict === 'empty' || verdict === 'better';
const byLevel = (a: RatedDrop, b: RatedDrop) =>
  Number(a.fromLevel !== null) - Number(b.fromLevel !== null);
const byGain = (a: RatedDrop, b: RatedDrop) =>
  b.gain - a.gain || a.piece.name.localeCompare(b.piece.name);
const biggestUpgradeFirst = (a: RatedDrop, b: RatedDrop) =>
  Number(a.advice === 'covered') - Number(b.advice === 'covered') ||
  byLevel(a, b) ||
  byGain(a, b);
const slotBySlot = (a: RatedDrop, b: RatedDrop) =>
  byLevel(a, b) || slotRank(a.slot) - slotRank(b.slot) || byGain(a, b);

export function equip(character: Character, { item, piece, slot, replaces }: Rating): Character {
  const freed = new Set([slot, ...replaces.map((worn) => worn.slot)]);
  return {
    ...character,
    equipment: [
      ...character.equipment.filter((worn) => !freed.has(worn.slot)),
      {
        ...lootEquipment({ item, piece, slot }, {}, character),
        twoHanded: piece.slot === TWO_HAND,
      },
    ],
  };
}

export function wearCollected(
  character: Character,
  items: LootCatalog['items'],
  style: Playstyle,
  collected: ReadonlySet<number>,
  level = Infinity,
): Character {
  return [...collected]
    .flatMap((item) => {
      const piece = items[item];
      return piece && piece.requiredLevel <= level && canUse(piece, character)
        ? [rate({ item, bosses: [] }, piece, character, style)]
        : [];
    })
    .sort((a, b) => b.gain - a.gain || a.item - b.item)
    .reduce((outfit, { item, piece }) => {
      const rating = rate({ item, bosses: [] }, piece, outfit, style);
      return isSuited(rating) ? equip(outfit, rating) : outfit;
    }, character);
}

export interface Collection {
  items: ReadonlySet<number>;
  outfitAt: (level: number) => Character;
}

export function collectionOf(
  character: Character,
  items: LootCatalog['items'],
  style: Playstyle,
  collected: ReadonlySet<number>,
): Collection {
  const outfits = new Map<number, Character>();
  return {
    items: collected,
    outfitAt: (level) => {
      const outfit =
        outfits.get(level) ?? wearCollected(character, items, style, collected, level);
      outfits.set(level, outfit);
      return outfit;
    },
  };
}

export function reviewDungeon(
  dungeon: Dungeon,
  items: LootCatalog['items'],
  character: Character,
  style: Playstyle,
  collection?: Collection,
): DungeonReview {
  const advise = (rating: Rating): Advice | null => {
    if (!collection?.items.size || !isSuited(rating)) return null;
    const outfit = collection.outfitAt(Math.max(character.level, rating.piece.requiredLevel));
    if (outfit.equipment.some(({ id }) => id === rating.item))
      return rating.fromLevel === null ? 'equip' : null;
    return isSuited(rate(rating, rating.piece, outfit, style)) ? null : 'covered';
  };
  const rated = dungeon.drops.flatMap((drop) => {
    const piece = items[drop.item];
    if (!piece || !canUse(piece, character)) return [];
    const rating = rate(drop, piece, character, style);
    const collected = collection?.items.has(drop.item) ?? false;
    return [{ ...rating, collected, advice: advise(rating) }];
  });
  return {
    dungeon,
    suited: rated.filter(isSuited).sort(biggestUpgradeFirst),
    others: rated.filter((drop) => !isSuited(drop)).sort(slotBySlot),
  };
}

export const isWanted = ({ collected, advice }: RatedDrop) => !collected && advice === null;

const isNamed = ({ bosses }: Drop) => bosses.length > 0;

export const wantedNow = ({ suited }: DungeonReview): RatedDrop[] =>
  suited.filter((drop) => drop.fromLevel === null && isWanted(drop) && isNamed(drop));

export const improvedSlots = (review: DungeonReview): string[] => [
  ...new Set(wantedNow(review).map(({ slot }) => slot)),
];

export const inReach = ({ levels }: Dungeon, level: number): boolean =>
  levels[0] <= level && level <= levels[1];

const FACTION_LAND: Record<string, { faction: string; place: 'city' | 'zone' }> = {
  'the-stockade': { faction: 'Alliance', place: 'city' },
  'the-deadmines': { faction: 'Alliance', place: 'zone' },
  'ragefire-chasm': { faction: 'Horde', place: 'city' },
  'wailing-caverns': { faction: 'Horde', place: 'zone' },
  'shadowfang-keep': { faction: 'Horde', place: 'zone' },
};

export function enemyLand(
  { id }: Pick<Dungeon, 'id'>,
  { faction }: Pick<Character, 'faction'>,
): 'city' | 'zone' | null {
  const land = FACTION_LAND[id];
  return land && land.faction !== faction ? land.place : null;
}

export const levelRange = ({ levels }: Pick<Dungeon, 'levels'>): string =>
  [...new Set(levels)].join('–');

const raidLast = (a: Dungeon, b: Dungeon) => Number(a.raid ?? false) - Number(b.raid ?? false);
const helps = (review: DungeonReview) => improvedSlots(review).length > 0;

export function rankDungeons(reviews: DungeonReview[], level: number): DungeonReview[] {
  return [...reviews].sort(
    (a, b) =>
      Number(inReach(b.dungeon, level)) - Number(inReach(a.dungeon, level)) ||
      Number(helps(b)) - Number(helps(a)) ||
      raidLast(a.dungeon, b.dungeon) ||
      improvedSlots(b).length - improvedSlots(a).length ||
      a.dungeon.levels[0] - b.dungeon.levels[0],
  );
}

export function reviewLoot(
  { dungeons, items }: LootCatalog,
  character: Character,
  style: Playstyle,
  collected: ReadonlySet<number>,
): DungeonReview[] {
  const collection = collectionOf(character, items, style, collected);
  return rankDungeons(
    dungeons.map((dungeon) => reviewDungeon(dungeon, items, character, style, collection)),
    character.level,
  );
}

export interface CollectedDrop {
  dungeon: Dungeon;
  drop: RatedDrop;
}

export function collectedDrops(reviews: DungeonReview[]): CollectedDrop[] {
  const found = new Map<number, CollectedDrop>();
  for (const { dungeon, suited, others } of reviews)
    for (const drop of [...suited, ...others])
      if (drop.collected && !found.has(drop.item)) found.set(drop.item, { dungeon, drop });
  return [...found.values()].sort(
    (a, b) =>
      slotRank(a.drop.slot) - slotRank(b.drop.slot) ||
      a.drop.piece.name.localeCompare(b.drop.piece.name),
  );
}

export const openSlots = (character: Pick<Character, 'equipment'>): string[] =>
  reviewGear(character.equipment).emptySlots;

export interface SlotSource {
  dungeon: Dungeon;
  fromLevel: number | null;
}

const slotKind = (slot: string) => slot.replace(/_\d$/, '');

export function slotSource(reviews: DungeonReview[], slot: string): SlotSource | null {
  const options = reviews.flatMap(({ dungeon, suited }) =>
    suited
      .filter(
        (drop) =>
          drop.verdict === 'empty' && isWanted(drop) && slotKind(drop.slot) === slotKind(slot),
      )
      .map((drop) => ({ dungeon, fromLevel: drop.fromLevel, named: isNamed(drop) })),
  );
  const [first] = options.sort(
    (a, b) =>
      raidLast(a.dungeon, b.dungeon) ||
      Number(b.named) - Number(a.named) ||
      (a.fromLevel ?? 0) - (b.fromLevel ?? 0),
  );
  return first ? { dungeon: first.dungeon, fromLevel: first.fromLevel } : null;
}
