import type { SheetQuest } from '../shared/dungeon-sheet';

const FACTIONS: Record<string, string | undefined> = {
  Alliance: 'Alliance', Horde: 'Horde', 'Both factions': undefined,
};
const RACES: Record<string, string> = {
  orc: 'Orc', orcs: 'Orc', tauren: 'Tauren', troll: 'Troll', trolls: 'Troll', undead: 'Undead',
  human: 'Human', dwarf: 'Dwarf', dwarfs: 'Dwarf', dwarves: 'Dwarf', 'night elves': 'Night Elf',
};

export interface SiteQuest {
  n: string;
  l: number | null;
  m: number | null;
  x: number | null;
  y: string;
  c: string;
  money: number | null;
  cat: { n: string; g: string };
  side: string;
  class: string | null;
  start?: { n?: string; z?: string } | null;
  choose: { i: number }[];
  get: { i: number }[];
  chain?: { steps: { i: number; n: string }[][]; here: number } | null;
}

function readSide(side: string): Pick<SheetQuest, 'faction' | 'races'> {
  if (side in FACTIONS) return FACTIONS[side] ? { faction: FACTIONS[side] } : {};
  const races = [
    ...new Set(side.toLowerCase().replace(/\.$/, '').split(', ').map((race) => RACES[race])),
  ];
  if (races.some((race) => !race)) throw new Error(`Unknown quest side: ${side}`);
  return { races };
}

function readChain({ chain }: SiteQuest): Pick<SheetQuest, 'after'> {
  const here = chain?.steps.findIndex((step) => step.some(({ i }) => i === chain.here)) ?? -1;
  const earlier = here > 0 ? chain!.steps[here - 1] : [];
  return earlier.length
    ? { after: { ids: earlier.map(({ i }) => i), name: earlier[0].n } }
    : {};
}

export const readQuest = (quest: SiteQuest, level: number): Omit<SheetQuest, 'rewards' | 'unknownReward'> => ({
  name: quest.n,
  level,
  minLevel: quest.m ?? level,
  ...(quest.x ? { experience: quest.x } : {}),
  ...readSide(quest.side),
  ...(quest.class ? { classes: quest.class.split(', ') } : {}),
  ...(quest.start?.n ? { giver: quest.start.n } : {}),
  ...(quest.start?.z ? { zone: quest.start.z } : {}),
  ...readChain(quest),
});
