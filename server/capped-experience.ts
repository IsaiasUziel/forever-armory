import { SENTENCE_END } from './internal-text';

const GAIN = String.raw`(?<!\p{L})(?:d[aeé]n?|dar(?:te|á|án)?|dando|gan\p{L}*|obt\p{L}*|cons[ei]g\p{L}*|otorg\p{L}*|ofre\p{L}*|recib\p{L}*|aport\p{L}*|sum\p{L}*|acumul\p{L}*|mucha|buena|más|fuente de|puntos de|giv\p{L}*|gain\p{L}*|earn\p{L}*|gets?|grants?|awards?|provid\p{L}*|offers?|yields?|more|good|extra|bonus)(?!\p{L})`;
const EXPERIENCE = String.raw`(?<!\p{L})(?<!(?:con|with)\s(?:\p{L}+\s)?)(?:experiencia|experience|e?xp)(?!\p{L})`;
const GAIN_CLAIM = new RegExp(String.raw`${GAIN}[^.;:]*?${EXPERIENCE}`, 'iu');
const DENIAL = new RegExp(
  String.raw`(?<!\p{L})(?:no|nunca|tampoco|sin|not|never|without|cannot|\p{L}+n['’]t)(?!\p{L})[^.,;:]*${EXPERIENCE}`,
  'iu',
);

const promisesExperience = (sentence: string) =>
  GAIN_CLAIM.test(sentence) && !DENIAL.test(sentence);

export const withoutExperience = (text: string): string =>
  promisesExperience(text)
    ? text
        .split(SENTENCE_END)
        .filter((sentence) => !promisesExperience(sentence))
        .join(' ')
    : text;
