const CATALOG_NAMES: Record<string, string> = {
  'Stormwind City': 'Stormwind',
  Undercity: 'The Undercity',
};
const BLIZZARD_NAMES = Object.fromEntries(
  Object.entries(CATALOG_NAMES).map(([blizzard, catalog]) => [catalog, blizzard]),
);

export const catalogPlaceName = (place: string): string => CATALOG_NAMES[place] ?? place;
export const blizzardPlaceName = (place: string): string => BLIZZARD_NAMES[place] ?? place;
