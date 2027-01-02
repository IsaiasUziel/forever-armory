import { SENTENCE_END } from './internal-text';

const SPELLS_ES = String.raw`(?:rangos?|hechizos?|habilidad(?:es)?)`;
const SPELLS_EN = String.raw`(?:ranks?|spells?|abilit(?:y|ies))`;
const DETAILS_ES = String.raw`(?:\s+(?:del?|tus?|los|las|hechizos?|habilidades|clase|principales|clave|importantes|recientes|nuevos|altos|últimos))*`;
const AMOUNT_ES = String.raw`(?:\s+(?:\d+|por|aprender|entrenar|los|las|tus|un|unos|algun[oa]s?|vari[oa]s|much[oa]s|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|nuev[oa]s|últim[oa]s|principales))*`;
const YET_ES = String.raw`(?:\s+(?:aún|todavía|te))*`;

const LACKING_ES = new RegExp(
  String.raw`(?<!\p{L})(${SPELLS_ES}${DETAILS_ES})(?:\s+que${YET_ES}\s+(?:faltan?|no\s+(?:tienes|conoces|has\s+aprendido))|\s+(?:faltantes?|pendientes?))(?!\p{L})`,
  'giu',
);
const LACKING_EN = new RegExp(
  String.raw`(?<!\p{L})(?<!(?:are|is|['’]re|still)\s)(?:(?:the|your|all|any|some)\s+)?missing(?=\s+(?:\p{L}+\s+){0,2}${SPELLS_EN}(?!\p{L}))`,
  'giu',
);
const YOU_LACK = new RegExp(
  String.raw`(?<!\p{L})(${SPELLS_EN}\s+(?:that\s+)?you)(?:\s+still)?(?:['’]re|\s+are)?(?:\s+still)?\s+(?:missing|lack)(?!\p{L})`,
  'giu',
);
const CLAIM = new RegExp(
  [
    String.raw`(?<!(?:\p{L}|que\s|que\ste\s))faltan?${AMOUNT_ES}\s+${SPELLS_ES}`,
    String.raw`no\s+has\s+aprendido${AMOUNT_ES}\s+${SPELLS_ES}`,
    String.raw`tienes${AMOUNT_ES}\s+${SPELLS_ES}${DETAILS_ES}\s+(?:pendientes|sin\s+(?:aprender|entrenar)|por\s+(?:aprender|entrenar))`,
    String.raw`you(?:['’]re|\s+are|\s+still)*\s+(?:missing|lack)\s+(?:\S+\s+){0,3}?${SPELLS_EN}`,
    String.raw`you\s+(?:have\s+not|haven['’]t)\s+learned\s+(?:\S+\s+){0,3}?${SPELLS_EN}`,
  ]
    .map((claim) => String.raw`(?<!\p{L})(?:${claim})(?!\p{L})`)
    .join('|'),
  'iu',
);
const CONDITION = /(?<!\p{L})(?:si|cuáles|cuál|qué|if|whether|which)(?!\p{L})/iu;

function claimsUnlearned(sentence: string): boolean {
  const claim = CLAIM.exec(sentence);
  return claim !== null && !CONDITION.test(sentence.slice(0, claim.index));
}

const asPossible = (sentence: string) =>
  sentence
    .replace(LACKING_ES, (_, spells: string) =>
      `${spells} que te ${/^\S+s(?!\S)/i.test(spells) ? 'falten' : 'falte'}`,
    )
    .replace(LACKING_EN, (words) => (/^\p{Lu}/u.test(words) ? 'Any missing' : 'any missing'))
    .replace(YOU_LACK, '$1 may be missing');

export const withoutUnknownRanks = (text: string): string =>
  text
    .split(SENTENCE_END)
    .filter((sentence) => !claimsUnlearned(sentence))
    .map(asPossible)
    .join(' ');
