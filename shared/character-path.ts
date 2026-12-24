import type { Region } from './types';

export const REGIONS: Region[] = ['us', 'eu', 'kr', 'tw'];
export const TABS = ['character', 'talents', 'guide', 'dungeons', 'professions', 'quests'] as const;
export type Tab = (typeof TABS)[number];

export interface CharacterPath {
  region: Region;
  name: string;
  surname: string;
  tab: Tab;
}

// Names hold letters and apostrophes only, so one hyphen splits them safely.
const SLUG = /^([\p{L}\p{M}'’]{1,40})-([\p{L}\p{M}'’]{1,40})$/u;

/** Reads `/us/name-surname` and `/us/name-surname/guide`; null otherwise. */
export function parseCharacterPath(path: string): CharacterPath | null {
  const [region, rawSlug, tab, ...rest] = path.split('/').filter(Boolean);
  if (rest.length || !rawSlug || !REGIONS.includes(region as Region)) return null;
  let slug: RegExpExecArray | null;
  try {
    slug = SLUG.exec(decodeURIComponent(rawSlug).normalize('NFC'));
  } catch {
    return null;
  }
  if (!slug || (tab && !TABS.includes(tab as Tab))) return null;
  return {
    region: region as Region,
    name: slug[1],
    surname: slug[2],
    tab: (tab as Tab) ?? 'character',
  };
}

export function characterPath(
  character: { region: Region; name: string; surname: string },
  tab: Tab = 'character',
): string {
  const slug = `${character.name}-${character.surname}`.normalize('NFC').toLowerCase();
  return `/${character.region}/${encodeURIComponent(slug)}${tab === 'character' ? '' : `/${tab}`}`;
}

/** One character's identity, the same however its name was typed. */
export function characterKey(character: {
  region: Region;
  name: string;
  surname: string;
}): string {
  return `${character.region}/${character.name}-${character.surname}`
    .normalize('NFC')
    .toLowerCase();
}
