import { skillOf, type Skill } from '../shared/profession-skill';
import type { Character, Language } from '../shared/types';

const SPANISH_NAMES: Record<string, string> = {
  Alchemy: 'alquimia',
  Blacksmithing: 'herrer[ií]a',
  Cooking: 'cocina',
  Enchanting: 'encantamiento',
  Engineering: 'ingenier[ií]a',
  'First Aid': 'primeros auxilios',
  Fishing: 'pesca',
  Herbalism: 'herborister[ií]a|bot[aá]nica',
  Leatherworking: 'peleter[ií]a',
  Mining: 'miner[ií]a',
  Skinning: 'desuello',
  Tailoring: 'sastrer[ií]a',
};

const START = '(?<![\\p{L}\\p{N}])';
const END = '(?![\\p{L}\\p{N}])';
const JOINED =
  '(?:\\s*,\\s*|\\s*,?\\s+(?:y|e|and|&)\\s+)(?:(?:tus?|your|de|en|la|el)\\s+)?';

const DEGREE = {
  es: '(?:(?:ya|muy|bastante|relativamente|casi|pr[aá]cticamente)\\s+)*',
  en: '(?:(?:already|very|quite|fairly|relatively|pretty|almost|nearly)\\s+)*',
};
const AMOUNT = {
  es: '(?:alt|baj|avanzad|elevad)[oa]s?',
  en: '(?:high|low|advanced)',
};
const CAPPED = {
  es: `${DEGREE.es}(?:al|en\\s+(?:el|su)|(?:muy\\s+)?cerca\\s+del|(?:cercan|pr[oó]xim)[oa]s?\\s+al)\\s+(?:nivel\\s+)?m[aá]ximo(?:\\s+nivel)?`,
  en: `${DEGREE.en}(?:maxed(?:\\s+out)?|(?:(?:at|near|close\\s+to)\\s+)(?:(?:the|its|their)\\s+)?max(?:imum)?(?:\\s+(?:level|skill))?)`,
};
const LEVELLED = {
  es: `(?:a|en|con)\\s+(?:un(?:os)?\\s+)?(?:nivel(?:es)?\\s+${DEGREE.es}${AMOUNT.es}|${DEGREE.es}${AMOUNT.es}\\s+nivel(?:es)?)`,
  en: `(?:at|with)\\s+(?:an?\\s+)?${DEGREE.en}${AMOUNT.en}\\s+(?:levels?|skills?)`,
};
const SUBJECT_TAIL = {
  es: '(?:\\s+tambi[eé]n)?',
  en: '(?:\\s+(?:skills?|levels?|professions?))?(?:\\s+also)?',
};
const STATED = {
  es: `(?:(?:ya\\s+)?(?:est[aá]n?|es|son|van?)\\s+(?:${CAPPED.es}|${LEVELLED.es}|${DEGREE.es}(?:${AMOUNT.es}|complet[oa]s?|terminad[oa]s?))|tienen?\\s+(?:un(?:os)?\\s+)?nivel(?:es)?\\s+${DEGREE.es}${AMOUNT.es})`,
  en: `(?:(?:is|are)\\s+(?:${CAPPED.en}|${LEVELLED.en}|${DEGREE.en}(?:${AMOUNT.en}|complete|finished|capped))|(?:has|have)\\s+(?:an?\\s+)?${DEGREE.en}${AMOUNT.en}\\s+(?:levels?|skills?))`,
};
const QUALIFIED = {
  es: `(?:nivel(?:es)?\\s+${DEGREE.es}${AMOUNT.es}|(?:alto|elevado|buen|bajo)\\s+nivel)\\s+(de|en)\\s+(?:la\\s+)?`,
  en: `${AMOUNT.en}\\s+(?:(skills?|levels?)\\s+(in|of)\\s+)?`,
};
const PARTIAL = /casi|pr[aá]cticamente|cerca|pr[oó]xim|almost|nearly|near|close|\bbaj|\blow\b/iu;
const FULL = /m[aá]xim|max|complet|terminad|finished|capped/iu;

export function professionFacts(
  professions: Character['professions'] = [],
  language: Language = 'en',
): (text: string) => string {
  const known = professions.flatMap((profession) => {
    const skill = skillOf(profession);
    const alias = SPANISH_NAMES[profession.name];
    const pattern = [profession.name.replace(/[^\p{L}\p{N} ]/gu, ''), alias]
      .filter(Boolean)
      .join('|');
    return skill.max && pattern ? [{ skill, pattern }] : [];
  });
  if (!known.length) return (text) => text;

  const name = `(?:${known.map(({ pattern }) => pattern).join('|')})`;
  const list = `${name}(?:${JOINED}${name})*`;
  const regex = (source: string) => new RegExp(source, 'giu');
  const skillsIn = (names: string) =>
    (names.match(regex(`${START}${name}${END}`)) ?? []).flatMap(
      (found) =>
        known.find(({ pattern }) => new RegExp(`^(?:${pattern})$`, 'iu').test(found))?.skill ?? [],
    );
  const of = language === 'es' ? 'de' : 'of';
  const figures = (skills: Skill[]) =>
    skills
      .map(({ level, max }) => `${level} ${of} ${max}`)
      .join(language === 'es' ? ' y ' : ' and ');
  const holds = (skills: Skill[], claim: string) =>
    FULL.test(claim) &&
    !PARTIAL.test(claim) &&
    skills.every(({ level, max }) => level === max);
  const repeated = '(?:\\s*\\([^)]*\\d+\\s*(?:/|de|of)\\s*\\d+[^)]*\\))?';

  const claims = regex(
    `${START}(${list})(${SUBJECT_TAIL[language]})(,?\\s+)(?:(${STATED[language]})|(${CAPPED[language]}|${LEVELLED[language]}))${END}${repeated}`,
  );
  const qualified = regex(
    `${START}${QUALIFIED[language]}(${list})${language === 'en' ? '(\\s+(?:skills?|levels?))?' : ''}${END}${repeated}`,
  );

  return (text) =>
    text
      .replace(claims, (match, names: string, tail: string, gap: string, stated?: string) => {
        const skills = skillsIn(names);
        if (!skills.length || holds(skills, match.slice(names.length))) return match;
        const verb =
          language === 'es'
            ? stated
              ? skills.length > 1 ? 'van por' : 'va por'
              : 'en'
            : stated
              ? skills.length > 1 ? 'are at' : 'is at'
              : 'at';
        return `${names}${tail}${gap}${verb} ${figures(skills)}`;
      })
      .replace(qualified, (match, ...groups: (string | undefined)[]) => {
        const [first, second, third, fourth] = groups;
        const names = (language === 'es' ? second : third) ?? '';
        const skills = skillsIn(names);
        if (!skills.length) return match;
        const subject =
          language === 'es'
            ? `nivel ${first} ${names}`
            : first
              ? `${first} ${second} ${names}`
              : `${names}${fourth ?? ''}`;
        const start = /^\p{Lu}/u.test(match) ? subject[0].toUpperCase() + subject.slice(1) : subject;
        return `${start} (${figures(skills)})`;
      });
}
