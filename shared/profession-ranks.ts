import { skillOf, type Skill } from './profession-skill';
import type { Character, Language, Profession } from './types';

type Faction = 'Alliance' | 'Horde';

export const PROFESSION_TRAINER_LIST =
  'https://www.warcrafttavern.com/forever/guides/profession-trainers/';

export interface ProfessionRank {
  tier: 'Journeyman' | 'Expert' | 'Artisan';
  cap: number;
  requiredSkill: number;
  requiredLevel: number;
  costCopper: number;
}

const FIRST_CAP = 75;
export const PROFESSION_RANKS: ProfessionRank[] = [
  { tier: 'Journeyman', cap: 150, requiredSkill: 50, requiredLevel: 10, costCopper: 500 },
  { tier: 'Expert', cap: 225, requiredSkill: 125, requiredLevel: 20, costCopper: 5000 },
  { tier: 'Artisan', cap: 300, requiredSkill: 200, requiredLevel: 35, costCopper: 50000 },
];

export const FINAL_CAP = 300;

export const levelForSkill = (skill: number): number =>
  PROFESSION_RANKS.findLast((_, index) => skill > (PROFESSION_RANKS[index - 1]?.cap ?? FIRST_CAP))
    ?.requiredLevel ?? 1;

const QUEST_SKILL = 225;
const GATHERING = new Set(['Herbalism', 'Mining', 'Skinning']);

type Teacher = [name: string, place: string];
type Teachers = Record<Faction, Teacher>;
const both = (...teacher: Teacher): Teachers => ({ Alliance: teacher, Horde: teacher });

interface Lesson {
  kind: 'trainer' | 'book' | 'quest';
  title?: string;
  teachers: Partial<Teachers>;
}

const trained = (teachers: Partial<Teachers>): Lesson => ({ kind: 'trainer', teachers });

const LESSONS: Record<string, Partial<Record<ProfessionRank['tier'], Lesson>>> = {
  Alchemy: {
    Expert: trained({
      Alliance: ['Ainethil', 'Darnassus'], Horde: ['Doctor Herbert Halsey', 'Undercity'],
    }),
    Artisan: trained({
      Alliance: ['Kylanna Windwhisper', 'Feathermoon Stronghold, Feralas'], Horde: ['Rogvar', 'Stonard, Swamp of Sorrows'],
    }),
  },
  Blacksmithing: {
    Expert: trained({
      Alliance: ['Bengus Deepforge', 'Ironforge'], Horde: ['Saru Steelfury', 'Orgrimmar'],
    }),
    Artisan: trained(both('Brikk Keencraft', 'Booty Bay, Stranglethorn Vale')),
  },
  Enchanting: {
    Expert: trained({
      Alliance: ['Kitta Firewind', 'Tower of Azora, Elwynn Forest'], Horde: ['Hgarth', 'Sun Rock Retreat, Stonetalon Mountains'],
    }),
    Artisan: trained(both('Annora', 'Uldaman')),
  },
  Engineering: {
    Expert: trained({
      Alliance: ['Springspindle Fizzlegear', 'Ironforge'], Horde: ['Roxxik', 'Orgrimmar'],
    }),
    Artisan: trained(both('Buzzek Bracketswing', 'Gadgetzan, Tanaris')),
  },
  Leatherworking: {
    Journeyman: trained({ Alliance: ['Fimble Finespindle', 'Ironforge'] }),
    Expert: trained({ Alliance: ['Telonis', 'Darnassus'], Horde: ['Una', 'Thunder Bluff'] }),
    Artisan: trained({
      Alliance: ['Drakk Stonehand', 'Aerie Peak, The Hinterlands'], Horde: ['Hahrana Ironhide', 'Camp Mojache, Feralas'],
    }),
  },
  Tailoring: {
    Expert: trained({
      Alliance: ['Georgio Bolero', 'Stormwind'], Horde: ['Josef Gregorian', 'Undercity'],
    }),
    Artisan: trained({
      Alliance: ['Timothy Worthington', 'Theramore Isle, Dustwallow Marsh'],
      Horde: ['Daryl Stack', 'Tarren Mill, Hillsbrad Foothills'],
    }),
  },
  Cooking: {
    Expert: {
      kind: 'book', title: 'Expert Cookbook',
      teachers: { Alliance: ['Shandrina', 'Ashenvale'], Horde: ['Wulan', 'Shadowprey Village, Desolace'] },
    },
    Artisan: {
      kind: 'quest', title: 'Clamlette Surprise', teachers: both('Dirge Quikcleave', 'Gadgetzan, Tanaris'),
    },
  },
  'First Aid': {
    Expert: {
      kind: 'book', title: 'Expert First Aid - Under Wraps',
      teachers: {
        Alliance: ['Deneb Walker', 'Stromgarde Keep, Arathi Highlands'],
        Horde: ["Balai Lok'Wein", 'Brackenwall Village, Dustwallow Marsh'],
      },
    },
    Artisan: {
      kind: 'quest', title: 'Triage',
      teachers: {
        Alliance: ['Doctor Gustaf VanHowzen', 'Theramore Isle, Dustwallow Marsh'],
        Horde: ['Doctor Gregory Victor', 'Hammerfall, Arathi Highlands'],
      },
    },
  },
  Fishing: {
    Expert: {
      kind: 'book', title: 'Expert Fishing - The Bass and You',
      teachers: both('Old Man Heming', 'Booty Bay, Stranglethorn Vale'),
    },
    Artisan: {
      kind: 'quest', title: 'Nat Pagle, Angler Extreme',
      teachers: both('Nat Pagle', 'Dustwallow Marsh'),
    },
  },
};

export interface RankLesson {
  kind: Lesson['kind'];
  title?: string;
  teacher?: { name: string; place: string };
}

export function rankLesson(
  profession: string,
  tier: ProfessionRank['tier'],
  faction: string,
): RankLesson {
  const { kind, title, teachers } = LESSONS[profession]?.[tier] ?? trained({});
  const teacher =
    faction === 'Alliance' || faction === 'Horde' ? teachers[faction] : undefined;
  return {
    kind,
    ...(title ? { title } : {}),
    ...(teacher ? { teacher: { name: teacher[0], place: teacher[1] } } : {}),
  };
}

export interface NextRank {
  profession: Profession;
  skill: Skill;
  cap: number;
  capped: boolean;
  unlocksAtLevel: number | null;
  lesson: RankLesson;
}

export function nextRankOf(
  profession: Profession,
  { level, faction }: Pick<Character, 'level' | 'faction'>,
): NextRank | null {
  const skill = skillOf(profession);
  const rank = PROFESSION_RANKS.find(({ cap }) => cap > skill.max);
  if (!skill.max || !rank) return null;
  const lesson = rankLesson(profession.name, rank.tier, faction);
  const requiredSkill = lesson.kind === 'quest' ? QUEST_SKILL : rank.requiredSkill;
  const requiredLevel = GATHERING.has(profession.name) ? 1 : rank.requiredLevel;
  const capped = skill.level >= skill.max;
  const locked = level < requiredLevel;
  if (!capped && (locked || skill.level < requiredSkill)) return null;
  return {
    profession, skill, cap: rank.cap, capped, lesson,
    unlocksAtLevel: locked ? requiredLevel : null,
  };
}

const text = {
  en: {
    trainer: (profession: string, from?: string) =>
      from ? `Train with ${from}.` : `Train with a ${profession} trainer in a capital city.`,
    book: (title: string, from?: string) =>
      `Buy and read ${title}${from ? `, sold by ${from}` : ''}.`,
    quest: (title: string, from?: string) =>
      `Do the quest ${title}${from ? `, from ${from}` : ''}.`,
    from: (name: string, place: string) => `${name} in ${place}`,
  },
  es: {
    trainer: (profession: string, from?: string) =>
      from
        ? `Apréndelo con ${from}.`
        : `Apréndelo con un instructor de ${profession} en una capital.`,
    book: (title: string, from?: string) =>
      `Compra y lee ${title}${from ? `, que vende ${from}` : ''}.`,
    quest: (title: string, from?: string) =>
      `Haz la misión ${title}${from ? `, que da ${from}` : ''}.`,
    from: (name: string, place: string) => `${name} en ${place}`,
  },
} satisfies Record<Language, unknown>;

export function lessonText(
  { profession, lesson: { kind, title, teacher } }: Pick<NextRank, 'profession' | 'lesson'>,
  language: Language,
): string {
  const t = text[language];
  const from = teacher && t.from(teacher.name, teacher.place);
  return kind === 'trainer' || !title ? t.trainer(profession.name, from) : t[kind](title, from);
}
