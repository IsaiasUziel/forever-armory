import type { Character, EndgameProgress, EquipmentItem, Language, Region } from './types';

export const MAX_LEVEL = 60;
export const ENDGAME_CHECKED_AT = '2026-12-23';

export const isMaxLevel = (level: number) => level >= MAX_LEVEL;

const NEWS = 'https://worldofwarcraft.blizzard.com/en-us/news';

export const ENDGAME_SOURCES = {
  raids: `${NEWS}/24320506/world-of-warcraft-forever-raids-now-live`,
  onyxia: `${NEWS}/24303009`,
  pvp: `${NEWS}/24303316`,
  battleground: `${NEWS}/24307308`,
} as const;

export interface RaidReference {
  name: string;
  players: number;
  bosses: number;
  location: string;
  requires: string | null;
}

export const RAIDS: RaidReference[] = [
  { name: 'The Barrow Deeps', players: 10, bosses: 8, location: 'Mount Hyjal', requires: null },
  { name: 'Hyjal Summit', players: 20, bosses: 13, location: 'Mount Hyjal', requires: null },
  { name: "Onyxia's Lair", players: 40, bosses: 1, location: 'Dustwallow Marsh', requires: 'Drakefire Amulet' },
];

export const RAID_RESET: Record<Region, { day: number; time: string }> = {
  us: { day: 2, time: '7:00 PST' },
  eu: { day: 3, time: '5:00 CET' },
  kr: { day: 4, time: '8:00 KST' },
  tw: { day: 4, time: '7:00 CST' },
};

export const resetDay = (region: Region, language: Language) =>
  new Date(Date.UTC(2026, 0, 4 + RAID_RESET[region].day)).toLocaleDateString(language, {
    weekday: 'long',
    timeZone: 'UTC',
  });

export interface AttunementStep {
  quest: string;
  place: string;
  parts?: number;
}

const ONYXIA_CHAIN: Record<'Alliance' | 'Horde', AttunementStep[]> = {
  Alliance: [
    { quest: 'Dragonkin Menace', place: 'Helendis Riverhorn, Burning Steppes' },
    { quest: 'The True Masters', place: 'Helendis Riverhorn, Burning Steppes', parts: 6 },
    { quest: 'Marshal Windsor', place: "Marshal Maxwell, Morgan's Vigil" },
    { quest: 'Abandoned Hope', place: 'Blackrock Depths' },
    { quest: 'A Crumpled Up Note', place: 'Blackrock Depths' },
    { quest: 'A Shred of Hope', place: 'Blackrock Depths' },
    { quest: 'Jail Break!', place: 'Blackrock Depths' },
    { quest: 'Stormwind Rendezvous', place: "Marshal Maxwell, Morgan's Vigil" },
    { quest: 'The Great Masquerade', place: 'Stormwind' },
    { quest: "The Dragon's Eye", place: 'Highlord Bolvar Fordragon, Stormwind' },
    { quest: 'Drakefire Amulet', place: 'Upper Blackrock Spire' },
  ],
  Horde: [
    { quest: 'Blood and Thunder', place: 'Warlord Goretooth, Kargath' },
    { quest: "Warlord's Command", place: 'Lower Blackrock Spire' },
    { quest: "Eitrigg's Wisdom", place: 'Eitrigg, Orgrimmar' },
    { quest: 'For the Horde!', place: 'Lower Blackrock Spire' },
    { quest: 'What the Wind Carries', place: 'Thrall, Orgrimmar' },
    { quest: 'The Champion of the Horde', place: 'Rexxar, Desolace' },
    { quest: 'The Testament of Rexxar', place: 'Myranda the Hag, Western Plaguelands' },
    { quest: 'Oculus Illusions', place: 'Myranda the Hag, Western Plaguelands' },
    { quest: 'Emberstrife', place: 'Dustwallow Marsh' },
    { quest: 'The Test of Skulls', place: 'Emberstrife, Dustwallow Marsh', parts: 4 },
    { quest: 'Ascension...', place: 'Rexxar, Desolace' },
    { quest: 'Blood of the Black Dragon Champion', place: 'Upper Blackrock Spire' },
  ],
};

export const attunementChain = (faction: string): AttunementStep[] | null =>
  faction === 'Alliance' || faction === 'Horde' ? ONYXIA_CHAIN[faction] : null;

const sameQuest = (name: string, step: AttunementStep) => {
  const value = name.trim().toLowerCase();
  const quest = step.quest.toLowerCase();
  return step.parts ? value.startsWith(quest) : value === quest;
};

export interface AttunementProgress {
  status: 'done' | 'active' | 'started' | 'not-started';
  done: number;
  total: number;
  next: AttunementStep | null;
}

export function attunementProgress(
  faction: string,
  completed: string[],
  active: string[],
): AttunementProgress | null {
  const chain = attunementChain(faction);
  if (!chain) return null;
  const total = chain.length;
  const last = chain.findLastIndex((step) =>
    completed.some((name) => sameQuest(name, step)),
  );
  const inLog = chain.findLastIndex((step) =>
    active.some((name) => sameQuest(name, step)),
  );
  if (last < total - 1 && inLog >= 0 && inLog >= last)
    return { status: 'active', done: inLog, total, next: chain[inLog] };
  if (last < 0) return { status: 'not-started', done: 0, total, next: chain[0] };
  const finished = completed.filter((name) => sameQuest(name, chain[last])).length;
  const done = finished >= (chain[last].parts ?? 1) ? last + 1 : last;
  return done === total
    ? { status: 'done', done, total, next: null }
    : { status: 'started', done, total, next: chain[done] };
}

export function attunementFromLog(faction: string, active: string[]) {
  const progress = attunementProgress(faction, [], active);
  return progress?.status === 'active' ? progress : null;
}

export const PVP_REWARDS: Record<number, string> = {
  1: 'Tabard',
  2: 'PvP Trinket',
  3: 'Cloaks',
  4: 'Necklace',
  5: 'Combat Potions',
  6: 'Tabard',
  7: 'Battle Standard',
  8: 'Epic Bracers and Belt Upgrade Token',
  9: 'Epic Boots Upgrade Token',
  10: 'Epic Gloves Upgrade Token',
  11: 'Mounts',
  12: 'Epic Legs and Shoulders Upgrade Token',
  13: 'Epic Chest and Helm Upgrade Token',
  14: 'Epic Weapons',
};

export const nextPvpReward = (rank: number) =>
  PVP_REWARDS[rank + 1]
    ? { rank: rank + 1, reward: PVP_REWARDS[rank + 1] }
    : null;

export const ENDGAME_REPUTATIONS = [
  'Theramore Expeditionary Force',
  'Darkspear Raiders',
  'The Watchers',
  'Guardians of Hyjal',
  'Argent Dawn',
  'Timbermaw Hold',
];

const ENCHANTABLE = new Set([
  'HEAD', 'NECK', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'LEGS', 'FEET', 'MAIN_HAND', 'OFF_HAND',
]);
const TAKES_SCOPE = new Set(['Bow', 'Gun', 'Crossbow']);
const GEAR_SLOTS = [
  'HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET',
  'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2', 'MAIN_HAND', 'OFF_HAND',
];
const LOW_QUALITY = new Set<EquipmentItem['quality']>(['POOR', 'COMMON', 'UNCOMMON']);

export interface GearReview {
  emptySlots: string[];
  unenchanted: { slot: string; name: string }[];
  upgradeFirst: { slot: string; name: string; quality: EquipmentItem['quality'] }[];
}

const PERMANENT_MARK = 'Enchanted: ';

export const permanentEnchantments = ({ enchantments }: Pick<EquipmentItem, 'enchantments'>) =>
  enchantments
    .filter((line) => line.startsWith(PERMANENT_MARK))
    .map((line) => line.slice(PERMANENT_MARK.length));

export function reviewGear(equipment: EquipmentItem[]): GearReview {
  const bySlot = new Map(equipment.map((item) => [item.slot, item]));
  const twoHanded = bySlot.get('MAIN_HAND')?.twoHanded === true;
  const canEnchant = ({ slot, details }: EquipmentItem) =>
    ENCHANTABLE.has(slot) || (slot === 'RANGED' && TAKES_SCOPE.has(details?.subclass ?? ''));
  return {
    emptySlots: GEAR_SLOTS.filter(
      (slot) => !bySlot.has(slot) && !(slot === 'OFF_HAND' && twoHanded),
    ),
    unenchanted: equipment
      .filter((item) => canEnchant(item) && permanentEnchantments(item).length === 0)
      .map(({ slot, name }) => ({ slot, name })),
    upgradeFirst: equipment
      .filter((item) => GEAR_SLOTS.includes(item.slot) && LOW_QUALITY.has(item.quality))
      .map(({ slot, name, quality }) => ({ slot, name, quality })),
  };
}

export function endgameReference(
  character: Pick<Character, 'level' | 'region' | 'faction' | 'equipment'> & {
    endgame?: EndgameProgress;
  },
) {
  if (!isMaxLevel(character.level)) return undefined;
  const { endgame } = character;
  const rank = endgame?.pvp?.rank;
  return {
    checkedAt: ENDGAME_CHECKED_AT,
    raids: RAIDS,
    onyxiaAttunement: endgame?.attunement ?? 'unknown',
    onyxiaChain: attunementChain(character.faction),
    nextPvpRankReward: rank === undefined ? null : nextPvpReward(rank),
    battleground: {
      name: 'Darkspear Islands',
      players: '15v15',
      reputation:
        character.faction === 'Horde'
          ? 'Darkspear Raiders'
          : 'Theramore Expeditionary Force',
    },
    gear: character.equipment.length ? reviewGear(character.equipment) : null,
    unverifiedByBlizzard: {
      dungeons: ['Blackmaw Hold (55-60)', "Shaper's Terrace (58-60)"],
      reputations: ENDGAME_REPUTATIONS.slice(2),
    },
  };
}
