import catalogData from './spell-catalog.json';
import type { CatalogSpell, SpellTab } from './types';

/**
 * Static Forever spell reference generated from WCLBox's spellbook.
 * Regenerate with `bun run catalog:spells`; do not edit the JSON by hand.
 */

type RawSpell = CatalogSpell & { races?: string[] };
type RawClass = {
  name: string;
  tabs: SpellTab[];
  spells: RawSpell[];
};
type RawCatalog = {
  source: string;
  sourceUrl: string;
  build: string;
  generatedAt: string;
  classes: Record<string, RawClass>;
};

const data = catalogData as unknown as RawCatalog;

export const spellCatalogBuild = data.build;
export const spellCatalogSource = data.source;

const RACE_ALIASES: Record<string, string> = {
  'night elf': 'night elf',
  'night elves': 'night elf',
  gnome: 'gnome',
  gnomes: 'gnome',
  dwarf: 'dwarf',
  dwarves: 'dwarf',
  human: 'human',
  orc: 'orc',
  undead: 'undead',
  troll: 'troll',
  tauren: 'tauren',
  skyborne: 'skyborne',
  'skyborne (high order)': 'skyborne (high order)',
  'high order skyborne': 'skyborne (high order)',
  'skyborne high order': 'skyborne (high order)',
};

function normalizeRace(race: string): string {
  const key = race.trim().toLowerCase().replace(/\s+/g, ' ');
  return RACE_ALIASES[key] ?? key;
}

export interface ClassSpellCatalog {
  name: string;
  tabs: SpellTab[];
  spells: CatalogSpell[];
  note: string;
}

/**
 * Returns the class spell reference. When a race is supplied, racial variants
 * that do not list that race are removed. Unknown classes return null.
 */
export function spellCatalogFor(
  characterClass: string,
  race?: string,
): ClassSpellCatalog | null {
  const entry = data.classes[characterClass.trim().toLowerCase()];
  if (!entry) return null;

  const normalizedRace = race?.trim() ? normalizeRace(race) : '';
  const spells = entry.spells
    .filter((spell) => {
      if (!normalizedRace || !spell.races?.length) return true;
      return spell.races.some(
        (allowed) => normalizeRace(allowed) === normalizedRace,
      );
    })
    .map(({ races: _races, ...spell }) => spell);

  const usedTabs = new Set(spells.map((spell) => spell.category));
  return {
    name: entry.name,
    tabs: entry.tabs.filter((tab) => usedTabs.has(tab.id)),
    spells,
    note: `Forever ${data.build} spellbook via WCLBox. Community reference, not a profile import. Rank effects, mana cost, range, cast time and cooldown are reference values, not a simulation with your gear or talents. Class abilities and racial variants only; talent abilities are not included. Confirm how each spell is learned in game.`,
  };
}
