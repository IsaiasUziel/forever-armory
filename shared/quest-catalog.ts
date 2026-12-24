import catalog from './quest-catalog.json';
import type { Character, QuestSummary } from './types';

export interface CatalogQuest {
  level: number;
  place?: string;
  group?: 'dungeon' | 'elite';
  experience?: number;
}

export interface QuestPlace {
  name: string;
  experience: number;
  quests: string[];
  elite: string[];
  easy: string[];
}

export interface LevelingQuestReview {
  zone: QuestPlace | null;
  dungeon: QuestPlace | null;
}

interface PlacedQuest {
  name: string;
  place: string;
  group?: CatalogQuest['group'];
  experience: number;
  easy: boolean;
}

const quests = catalog.quests as Record<string, CatalogQuest>;
const dungeons = new Set(
  Object.values(quests).flatMap(({ group, place }) =>
    group === 'dungeon' && place ? [place] : [],
  ),
);

const TOO_HARD_ABOVE = 5;
const FULL_EXPERIENCE_BELOW = 5;
const LOST_PER_LEVEL = 0.2;
const LEAST_SHARE = 0.1;

const highestTrivialLevel = (level: number) =>
  level <= 5
    ? 0
    : level < 40
      ? level - 5 - Math.floor(level / 10)
      : level - 1 - Math.floor(level / 5);

function experienceShare(level: number, questLevel: number): number {
  const lost = Math.max(0, level - questLevel - FULL_EXPERIENCE_BELOW) * LOST_PER_LEVEL;
  return Math.max(LEAST_SHARE, 1 - lost);
}

export const questLevel = (id: number): number | undefined => quests[id]?.level;

function placed(quest: QuestSummary, level: number): PlacedQuest[] {
  const known = quests[quest.id];
  if (known && known.level >= level + TOO_HARD_ABOVE) return [];
  const place = known ? known.place : quest.area;
  const share = known ? experienceShare(level, known.level) : 1;
  const experience = Math.round((quest.experience ?? known?.experience ?? 0) * share);
  if (!place || !experience) return [];
  const group = known ? known.group : dungeons.has(place) ? 'dungeon' : undefined;
  const easy = known !== undefined && known.level <= highestTrivialLevel(level);
  return [{ name: quest.name, place, group, experience, easy }];
}

function bestPlace(candidates: PlacedQuest[]): QuestPlace | null {
  const places = new Map<string, QuestPlace>();
  for (const { name, place, group, experience, easy } of [...candidates].sort(
    (a, b) => b.experience - a.experience || a.name.localeCompare(b.name),
  )) {
    const entry = places.get(place) ?? {
      name: place, experience: 0, quests: [], elite: [], easy: [],
    };
    places.set(place, entry);
    if (easy) entry.easy.push(name);
    else if (group === 'elite') entry.elite.push(name);
    else {
      entry.quests.push(name);
      entry.experience += experience;
    }
  }
  const [best] = [...places.values()]
    .filter(({ experience }) => experience > 0)
    .sort((a, b) => b.experience - a.experience || a.name.localeCompare(b.name));
  return best ?? null;
}

export function reviewLevelingQuests(
  character: Pick<Character, 'level' | 'questsInProgress'>,
): LevelingQuestReview {
  const candidates = character.questsInProgress.flatMap((quest) =>
    placed(quest, character.level),
  );
  return {
    zone: bestPlace(candidates.filter(({ group }) => group !== 'dungeon')),
    dungeon: bestPlace(candidates.filter(({ group }) => group === 'dungeon')),
  };
}
