import catalog from './quest-catalog.json';
import { blizzardPlaceName } from './place-names';
import { questExperience } from './quest-experience';
import type { Character, QuestSummary } from './types';

export interface CatalogQuest {
  level: number;
  place?: string;
  group?: 'dungeon' | 'elite';
  experience?: number;
}

export interface ListedQuest {
  name: string;
  experience: number;
}

export interface QuestPlace {
  name: string;
  experience: number;
  quests: ListedQuest[];
  elite: ListedQuest[];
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
  trivial: boolean;
}

const quests = catalog.quests as Record<string, CatalogQuest>;
const dungeons = new Set(
  Object.values(quests).flatMap(({ group, place }) =>
    group === 'dungeon' && place ? [place] : [],
  ),
);

export const questPlaces: string[] = [
  ...new Set(Object.values(quests).flatMap(({ place }) => (place ? [place] : []))),
];

const TOO_HARD_ABOVE = 5;

const highestTrivialLevel = (level: number) =>
  level <= 5
    ? 0
    : level < 40
      ? level - 5 - Math.floor(level / 10)
      : level - 1 - Math.floor(level / 5);

export const withQuestReference = (quest: QuestSummary): QuestSummary => {
  const known = quests[quest.id];
  if (!known) return quest;
  const area = quest.area ?? (known.place && blizzardPlaceName(known.place));
  return {
    ...quest,
    ...(area ? { area } : {}),
    level: known.level,
    experience: quest.experience ?? known.experience,
  };
};

function placed(quest: QuestSummary, level: number): PlacedQuest[] {
  const known = quests[quest.id];
  if (known && known.level >= level + TOO_HARD_ABOVE) return [];
  const place = known ? known.place : quest.area;
  const experience = questExperience(withQuestReference(quest), level)?.atLevel;
  if (!place || !experience) return [];
  const group = known ? known.group : dungeons.has(place) ? 'dungeon' : undefined;
  const trivial = known !== undefined && known.level <= highestTrivialLevel(level);
  return [{ name: quest.name, place, group, experience, trivial }];
}

function bestPlace(candidates: PlacedQuest[]): QuestPlace | null {
  const suitable = new Set(
    candidates.flatMap(({ place, group, trivial }) =>
      trivial || group === 'elite' ? [] : [place],
    ),
  );
  const ordered = candidates
    .filter(({ place }) => suitable.has(place))
    .sort((a, b) => b.experience - a.experience || a.name.localeCompare(b.name));
  const places = new Map<string, QuestPlace>();
  for (const { name, place, group, experience } of ordered) {
    const entry = places.get(place) ?? {
      name: place, experience: 0, quests: [], elite: [],
    };
    places.set(place, entry);
    if (group === 'elite') entry.elite.push({ name, experience });
    else {
      entry.quests.push({ name, experience });
      entry.experience += experience;
    }
  }
  const [best] = [...places.values()].sort(
    (a, b) => b.experience - a.experience || a.name.localeCompare(b.name),
  );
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
