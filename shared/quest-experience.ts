import { isMaxLevel } from './endgame';
import type { Character, QuestSummary } from './types';

const FULL_EXPERIENCE_BELOW = 5;
const LOST_PER_LEVEL = 0.2;
const LEAST_SHARE = 0.5;

export interface QuestExperience {
  full: number;
  atLevel: number;
}

export function questExperience(
  { level: questLevel, experience: full }: Pick<QuestSummary, 'level' | 'experience'>,
  level: number,
): QuestExperience | null {
  if (!full || isMaxLevel(level)) return null;
  const lost = Math.max(0, level - (questLevel ?? level) - FULL_EXPERIENCE_BELOW) * LOST_PER_LEVEL;
  return { full, atLevel: Math.round(full * Math.max(LEAST_SHARE, 1 - lost)) };
}

export const questText = (
  description: string,
  { name, race, class: characterClass }: Pick<Character, 'name' | 'race' | 'class'>,
): string =>
  description
    .replace(/\{name\}/gi, () => name)
    .replace(/\{race\}/gi, () => race)
    .replace(/\{class\}/gi, () => characterClass);
