import type { Character } from './types';

type Faction = 'Alliance' | 'Horde';
type City = 'Ironforge' | 'Stormwind' | 'Darnassus' | 'Orgrimmar' | 'Thunder Bluff' | 'Undercity';

const CITY_FACTION: Record<City, Faction> = {
  Ironforge: 'Alliance', Stormwind: 'Alliance', Darnassus: 'Alliance',
  Orgrimmar: 'Horde', 'Thunder Bluff': 'Horde', Undercity: 'Horde',
};
/** Only orders the list. Races without a known capital keep the default order. */
const HOME_CITY: Record<string, City> = {
  Dwarf: 'Ironforge', Gnome: 'Ironforge', Human: 'Stormwind', 'Night Elf': 'Darnassus',
  Orc: 'Orgrimmar', Troll: 'Orgrimmar', Tauren: 'Thunder Bluff', Undead: 'Undercity',
};

/**
 * Classic class trainers: name, class, and city checked against Wowhead Classic
 * NPC data. Forever adds class and race pairs Classic never had (Alliance
 * shamans, Horde paladins); those get no entry rather than a wrong-faction NPC.
 */
const TRAINERS: Record<string, [npc: number, name: string, city: City][]> = {
  Warrior: [
    [5113, 'Kelv Sternhammer', 'Ironforge'], [5480, 'Ilsa Corbin', 'Stormwind'], [4087, "Arias'ta Bladesinger", 'Darnassus'],
    [3353, 'Grezz Ragefist', 'Orgrimmar'], [3041, 'Torm Ragetotem', 'Thunder Bluff'], [4593, 'Christoph Walker', 'Undercity'],
  ],
  Paladin: [[5149, 'Brandur Ironhammer', 'Ironforge'], [928, 'Lord Grayson Shadowbreaker', 'Stormwind']],
  Hunter: [
    [5115, 'Daera Brightspear', 'Ironforge'], [5515, 'Einris Brightspear', 'Stormwind'], [4146, 'Jocaste', 'Darnassus'],
    [3352, 'Ormak Grimshot', 'Orgrimmar'], [3039, 'Holt Thunderhorn', 'Thunder Bluff'],
  ],
  Rogue: [
    [5165, 'Hulfdan Blackbeard', 'Ironforge'], [918, 'Osborne the Night Man', 'Stormwind'], [4163, 'Syurna', 'Darnassus'],
    [3327, 'Gest', 'Orgrimmar'], [4582, 'Carolyn Ward', 'Undercity'],
  ],
  Priest: [
    [11406, 'High Priest Rohan', 'Ironforge'], [376, 'High Priestess Laurena', 'Stormwind'], [4091, 'Jandria', 'Darnassus'],
    [6018, "Ur'kyo", 'Orgrimmar'], [3044, 'Miles Welsh', 'Thunder Bluff'], [4606, 'Aelthalyste', 'Undercity'],
  ],
  Shaman: [[3344, 'Kardris Dreamseeker', 'Orgrimmar'], [3030, 'Siln Skychaser', 'Thunder Bluff']],
  Mage: [
    [5145, 'Juli Stormkettle', 'Ironforge'], [5497, 'Jennea Cannon', 'Stormwind'],
    [5882, 'Pephredo', 'Orgrimmar'], [3047, 'Archmage Shymm', 'Thunder Bluff'], [4566, 'Kaelystia Hatebringer', 'Undercity'],
  ],
  Warlock: [
    [5171, 'Thistleheart', 'Ironforge'], [5495, 'Ursula Deline', 'Stormwind'],
    [3324, "Grol'dar", 'Orgrimmar'], [4563, 'Kaal Soulreaper', 'Undercity'],
  ],
  Druid: [
    [4217, 'Mathrengyl Bearwalker', 'Darnassus'], [5504, 'Sheldras Moontree', 'Stormwind'],
    [3033, 'Turak Runetotem', 'Thunder Bluff'],
  ],
};

export interface TrainerReference {
  id: string;
  name: string;
  city: string;
  url: string;
}

export function trainersFor(
  character: Pick<Character, 'class' | 'race' | 'faction'>,
): TrainerReference[] {
  const home = HOME_CITY[character.race];
  return (TRAINERS[character.class] ?? [])
    .filter(([, , city]) => CITY_FACTION[city] === character.faction)
    .sort((a, b) => Number(b[2] === home) - Number(a[2] === home))
    .map(([npc, name, city]) => ({
      id: `trainer-${npc}`,
      name,
      city,
      url: `https://www.wowhead.com/classic/npc=${npc}`,
    }));
}

export const TRAINER_CLASSES = Object.keys(TRAINERS);
