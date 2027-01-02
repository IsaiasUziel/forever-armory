import { CLASS_NAMES_ES, FEMALE_CLASS_NAMES_ES } from '../shared/class-names';

const NOT_A_CLASS = 'hechicer[oa]';
const SOMEONE_ELSE = String.raw`(?!\p{L}|\s+(?:del?\s+(?:tu\s+)?)?(?:grupo|equipo|banda|aliad|amig|enemig|compañer))`;
const ADDRESSED = String.raw`(?<!\p{L})(?:tu|(?:como|eres|siendo)(?:\s+una?)?)`;
const DESCRIBED = String.raw`(?<!\p{L})(?:est[ea]|(?:para|de)\s+una?)`;

const sameCase = (word: string, like: string) =>
  like[0] === like[0].toUpperCase() ? word : word.toLowerCase();

export function withOwnClass(characterClass: string): (text: string) => string {
  const own = CLASS_NAMES_ES[characterClass];
  if (!own) return (text) => text;
  const ownFemale = FEMALE_CLASS_NAMES_ES[characterClass] ?? own;
  const others = (names: Record<string, string>) =>
    Object.entries(names).flatMap(([name, word]) => (name === characterClass ? [] : [word]));
  const female = new Set(
    ['hechicera', ...others(FEMALE_CLASS_NAMES_ES)].map((word) => word.toLowerCase()),
  );
  const words = [NOT_A_CLASS, ...others(CLASS_NAMES_ES), ...others(FEMALE_CLASS_NAMES_ES)].join('|');
  const wrong = new RegExp(
    String.raw`(?<=${ADDRESSED}\s+)(?:${words})${SOMEONE_ELSE}|(?<=${DESCRIBED}\s+)${NOT_A_CLASS}${SOMEONE_ELSE}`,
    'giu',
  );
  return (text) =>
    text.replace(wrong, (word) =>
      sameCase(female.has(word.toLowerCase()) ? ownFemale : own, word),
    );
}
