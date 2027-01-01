import lootData from '../shared/loot-catalog.json';
import { edits } from '../shared/similar-names';

const MOST_EDITS = 2;
const LETTERS_PER_EDIT = 4;
const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

const plain = (word: string) => word.normalize('NFC').replace(/['’]/g, '').toLowerCase();

const dungeons = lootData.dungeons.map(({ name }) => {
  const exact = name.replace(/^The /, '');
  return { exact, words: (exact.match(WORD) ?? []).map(plain) };
});
const longest = Math.max(...dungeons.map(({ words }) => words.length));

function distance(written: string[], known: string[]): number {
  if (written.length !== known.length) return Infinity;
  return written.reduce((total, word, index) => {
    const { length } = known[index];
    const allowed = Math.floor(length / LETTERS_PER_EDIT);
    if (total === Infinity || Math.abs(word.length - length) > allowed) return Infinity;
    const wrong = edits(word, known[index]);
    return wrong <= allowed ? total + wrong : Infinity;
  }, 0);
}

function intendedName(written: string[]): string | null {
  const ranked = dungeons
    .map(({ exact, words }) => ({ exact, wrong: distance(written, words) }))
    .filter(({ wrong }) => wrong <= MOST_EDITS)
    .sort((a, b) => a.wrong - b.wrong);
  const [closest, next] = ranked;
  return closest && closest.wrong > 0 && closest.wrong !== next?.wrong ? closest.exact : null;
}

export function withDungeonNames(text: string): string {
  const words = [...text.matchAll(WORD)].map((match) => ({
    word: plain(match[0]),
    capital: /^\p{Lu}/u.test(match[0]),
    start: match.index,
    end: match.index + match[0].length,
  }));
  let result = '';
  let copied = 0;
  for (let first = 0; first < words.length; first += 1) {
    if (!words[first].capital) continue;
    for (let count = Math.min(longest, words.length - first); count > 0; count -= 1) {
      const run = words.slice(first, first + count);
      const together = run
        .slice(1)
        .every(({ start }, index) => /^[ :-]+$/.test(text.slice(run[index].end, start)));
      const name = together ? intendedName(run.map(({ word }) => word)) : null;
      if (!name) continue;
      result += text.slice(copied, run[0].start) + name;
      copied = run[count - 1].end;
      first += count - 1;
      break;
    }
  }
  return result + text.slice(copied);
}
