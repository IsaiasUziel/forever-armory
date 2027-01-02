import type { Language } from './types';

const SHORT_NAMES: Record<string, [name: string, shortName: string]> = {
  Priest: ['Shadow Magic', 'Shadow'],
  Shaman: ['Elemental Combat', 'Elemental'],
  Druid: ['Feral Combat', 'Feral'],
};
const SHORT_NAME_OF = new Map(Object.values(SHORT_NAMES));
const SPANISH_NAMES: Record<string, string> = { Hybrid: 'Híbrido' };

export const withShortBuildName = (characterClass: string) => (text: string): string => {
  const names = SHORT_NAMES[characterClass];
  return names ? text.replaceAll(...names) : text;
};

export const buildName = (build: string, language: Language): string =>
  (language === 'es' ? SPANISH_NAMES[build] : undefined) ?? SHORT_NAME_OF.get(build) ?? build;
