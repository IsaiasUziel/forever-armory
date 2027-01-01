const FIRST_AID = /first aid|primeros auxilios/i;
const BANDAGE = /(?<!\p{L})venda/iu;
const MADE_BANDAGE =
  /(?<=(?<!\p{L})(?:fabri[cq]|cos)\p{L}*\s+(?:(?:las|tus|unas|más|mejores)\s+)*)(b)anda(?=s?(?!\p{L}))/giu;
const CLOTH_BANDAGE =
  /(?<!\p{L})(b)anda(?=s?\s+de\s+(?:lino|lana|seda|tela|tejido|paño)(?!\p{L}))/giu;
const FIRST_AID_BANDAGE =
  /(?<!\p{L})(?<!(?<!\p{L})(?:en|para|de|a)\s+(?:(?:la|las|una|unas|tu|tus)\s+)?)(b)anda(?=s?(?!\p{L}))/giu;
const SHEARING = /(?<!\p{L})(e)squil(?=(\p{L}+))/giu;
const STRESSED_ENDING = /^(?:o|[ae][sn]?)$/i;

const sameCase = (letter: string, word: string) =>
  letter === letter.toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word;
const asBandage = (_: string, letter: string) => sameCase(letter, 'venda');

export const spanishWords = (subject = '') => (text: string): string => {
  const corrected = text
    .replace(MADE_BANDAGE, asBandage)
    .replace(CLOTH_BANDAGE, asBandage)
    .replace(SHEARING, (_, letter: string, ending: string) =>
      sameCase(letter, STRESSED_ENDING.test(ending) ? 'desuell' : 'desoll'),
    );
  return FIRST_AID.test(subject) && !BANDAGE.test(text)
    ? corrected.replace(FIRST_AID_BANDAGE, asBandage)
    : corrected;
};
