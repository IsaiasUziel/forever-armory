import type { LootCatalog } from './dungeon-loot';
import { questExperience } from './quest-experience';
import type { Character } from './types';

export interface SheetBoss {
  name: string;
  level?: [number, number];
  rare?: true;
}

export interface QuestReward {
  item: number;
  options?: number;
}

export interface SheetQuest {
  name: string;
  level: number;
  minLevel: number;
  experience?: number;
  faction?: string;
  races?: string[];
  classes?: string[];
  giver?: string;
  zone?: string;
  after?: { ids: number[]; name: string };
  rewards?: QuestReward[];
  unknownReward?: true;
}

export interface DungeonSheet {
  place?: string;
  entryLevel?: number;
  bosses: SheetBoss[];
  quests: number[];
}

export interface DungeonCatalog {
  build: string;
  dungeons: Record<string, DungeonSheet>;
  quests: Record<string, SheetQuest>;
  items: LootCatalog['items'];
  sets: LootCatalog['sets'];
}

export interface QuestLead {
  id: number;
  name: string;
  experience: number | null;
  giver?: string;
  zone?: string;
  after?: string;
  fromLevel: number | null;
  rewards?: QuestReward[];
  unknownReward?: true;
}

export interface DungeonQuestReview {
  active: QuestLead[];
  ready: QuestLead[];
  later: QuestLead[];
  experience: number;
  historyKnown: boolean;
  sharedWithWings: boolean;
}

type QuestTaker = Pick<
  Character,
  'level' | 'faction' | 'race' | 'class' | 'questsInProgress' | 'completedQuests'
>;

export const placeKey = (name: string) => name.replace(/^The /, '').toLowerCase();

export const isPartOf = (dungeon: string, place: string) =>
  placeKey(dungeon).includes(placeKey(place));

const isOpenTo = (
  { faction, races, classes }: SheetQuest,
  character: Pick<Character, 'faction' | 'race' | 'class'>,
) =>
  (!faction || faction === character.faction) &&
  (!races || races.includes(character.race)) &&
  (!classes || classes.includes(character.class));

const bestPaidFirst = (a: QuestLead, b: QuestLead) =>
  (b.experience ?? 0) - (a.experience ?? 0) || a.name.localeCompare(b.name);
const knownGiverFirst = (a: QuestLead, b: QuestLead) =>
  Number(!a.giver) - Number(!b.giver) || bestPaidFirst(a, b);
const soonestFirst = (a: QuestLead, b: QuestLead) =>
  (a.fromLevel ?? 0) - (b.fromLevel ?? 0) || bestPaidFirst(a, b);
const isReady = ({ after, fromLevel }: QuestLead) => !after && fromLevel === null;

export function reviewDungeonQuests(
  { id, name }: { id: string; name: string },
  { dungeons, quests }: DungeonCatalog,
  character: QuestTaker,
): DungeonQuestReview {
  const listed = new Set(dungeons[id]?.quests ?? []);
  const done = new Set(character.completedQuests?.map((quest) => quest.id));
  const lead = (questId: number, quest: SheetQuest): QuestLead => {
    const { after } = quest;
    const follows = after && !after.ids.some((earlier) => done.has(earlier));
    return {
      id: questId,
      name: quest.name,
      experience: questExperience(quest, character.level)?.atLevel ?? null,
      giver: quest.giver,
      zone: quest.zone,
      after: follows ? after.name : undefined,
      fromLevel: quest.minLevel > character.level ? quest.minLevel : null,
      rewards: quest.rewards,
      unknownReward: quest.unknownReward,
    };
  };
  const active = character.questsInProgress
    .filter((quest) =>
      quests[quest.id]
        ? listed.has(quest.id)
        : Boolean(quest.area) && isPartOf(name, quest.area!),
    )
    .map((quest): QuestLead => {
      const known = quests[quest.id];
      return known
        ? { ...lead(quest.id, known), name: quest.name, after: undefined, fromLevel: null }
        : {
            id: quest.id,
            name: quest.name,
            experience: questExperience(quest, character.level)?.atLevel ?? null,
            fromLevel: null,
          };
    })
    .sort(bestPaidFirst);
  const open = [...listed].flatMap((questId) =>
    isOpenTo(quests[questId], character) ? [lead(questId, quests[questId])] : [],
  );
  const settled = new Set([
    ...active.map((quest) => quest.name),
    ...open.filter((quest) => done.has(quest.id)).map((quest) => quest.name),
  ]);
  const missing = open
    .sort((a, b) => Number(!isReady(a)) - Number(!isReady(b)) || a.id - b.id)
    .filter((quest) => !settled.has(quest.name) && settled.add(quest.name));
  return {
    active,
    ready: missing.filter(isReady).sort(knownGiverFirst),
    later: missing.filter((quest) => !isReady(quest)).sort(soonestFirst),
    experience: active.reduce((total, quest) => total + (quest.experience ?? 0), 0),
    historyKnown: character.completedQuests !== undefined,
    sharedWithWings: missing.some((quest) =>
      Object.entries(dungeons).some(
        ([other, sheet]) => other !== id && sheet.quests.includes(quest.id),
      ),
    ),
  };
}
