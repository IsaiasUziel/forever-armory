import { characterKey } from './character-path';
import type { Region } from './types';

export interface NamedCharacter {
  region: Region;
  name: string;
  surname: string;
  searches: number;
}

const MOST_SUGGESTIONS = 3;
const MOST_EDITS = 3;
const LETTERS_PER_EDIT = 3;
const LEAST_PREFIX = 3;
const OTHER_REGION_PENALTY = 0.5;

const plain = (text: string) =>
  text.normalize('NFD').replace(/[^\p{L}]/gu, '').toLowerCase();

export function edits(from: string, to: string): number {
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: to.length + 1 }, (_, index) => index);
  for (let row = 1; row <= from.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= to.length; column += 1) {
      const same = from[row - 1] === to[column - 1];
      const swapped =
        row > 1 &&
        column > 1 &&
        from[row - 1] === to[column - 2] &&
        from[row - 2] === to[column - 1];
      current[column] = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + (same ? 0 : 1),
        swapped ? beforePrevious[column - 2] + 1 : Infinity,
      );
    }
    beforePrevious = previous;
    previous = current;
  }
  return previous[to.length];
}

function wordDistance(typed: string, known: string): number {
  if (typed.length >= LEAST_PREFIX && known !== typed && known.startsWith(typed)) return 1;
  const distance = edits(typed, known);
  const allowed = Math.max(1, Math.floor(known.length / LETTERS_PER_EDIT));
  return distance <= allowed ? distance : Infinity;
}

export function similarCharacters<T extends NamedCharacter>(
  target: Pick<NamedCharacter, 'region' | 'name' | 'surname'>,
  known: T[],
): T[] {
  const name = plain(target.name);
  const surname = plain(target.surname);
  const key = characterKey(target);
  return known
    .filter((character) => characterKey(character) !== key)
    .map((character) => {
      const knownName = plain(character.name);
      const knownSurname = plain(character.surname);
      const distance = Math.min(
        wordDistance(name, knownName) + wordDistance(surname, knownSurname),
        wordDistance(surname, knownName) + wordDistance(name, knownSurname) + 1,
      );
      return { character, distance };
    })
    .filter(({ distance }) => distance <= MOST_EDITS)
    .map(({ character, distance }) => ({
      character,
      rank: distance + (character.region === target.region ? 0 : OTHER_REGION_PENALTY),
    }))
    .sort((a, b) => a.rank - b.rank || b.character.searches - a.character.searches)
    .slice(0, MOST_SUGGESTIONS)
    .map(({ character }) => character);
}
