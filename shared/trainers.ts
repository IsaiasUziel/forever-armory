import type { Character } from './types';

type Faction = 'Alliance' | 'Horde';
type City =
  | 'Ironforge' | 'Stormwind' | 'Darnassus'
  | 'Orgrimmar' | 'Thunder Bluff' | 'Undercity'
  | 'Valanaar';

export const TRAINER_LIST = 'https://www.warcrafttavern.com/forever/guides/class-trainers/';

export const CITY_FACTION: Partial<Record<City, Faction>> = {
  Ironforge: 'Alliance', Stormwind: 'Alliance', Darnassus: 'Alliance',
  Orgrimmar: 'Horde', 'Thunder Bluff': 'Horde', Undercity: 'Horde',
};
const HOME_CITY: Record<string, City> = {
  Dwarf: 'Ironforge', Gnome: 'Ironforge', Human: 'Stormwind', 'Night Elf': 'Darnassus',
  Orc: 'Orgrimmar', Troll: 'Orgrimmar', Tauren: 'Thunder Bluff', Undead: 'Undercity',
  'High Order Skyborne': 'Valanaar', 'Windshaper Skyborne': 'Valanaar',
};

const TRAINERS: Record<string, [name: string, city: City][]> = {
  Warrior: [
    ['Kelv Sternhammer', 'Ironforge'], ['Ilsa Corbin', 'Stormwind'], ["Arias'ta Bladesinger", 'Darnassus'],
    ['Grezz Ragefist', 'Orgrimmar'], ['Torm Ragetotem', 'Thunder Bluff'], ['Christoph Walker', 'Undercity'], ['Seena Skybreaker', 'Valanaar'],
  ],
  Paladin: [['Brandur Ironhammer', 'Ironforge'], ['Lord Grayson Shadowbreaker', 'Stormwind'], ['Garen Largo', 'Undercity'], ['Alodan the Hopeful', 'Thunder Bluff']],
  Hunter: [
    ['Daera Brightspear', 'Ironforge'], ['Einris Brightspear', 'Stormwind'], ['Jocaste', 'Darnassus'],
    ['Ormak Grimshot', 'Orgrimmar'], ['Holt Thunderhorn', 'Thunder Bluff'], ["Quel'ana Quickgale", 'Valanaar'],
  ],
  Rogue: [
    ['Hulfdan Blackbeard', 'Ironforge'], ['Osborne the Night Man', 'Stormwind'], ['Syurna', 'Darnassus'],
    ['Gest', 'Orgrimmar'], ['Carolyn Ward', 'Undercity'], ['Boarton Shadetotem', 'Thunder Bluff'], ['Eltheen Nightbreeze', 'Valanaar'],
  ],
  Priest: [
    ['High Priest Rohan', 'Ironforge'], ['High Priestess Laurena', 'Stormwind'], ['Jandria', 'Darnassus'],
    ["Ur'kyo", 'Orgrimmar'], ['Miles Welsh', 'Thunder Bluff'], ['Aelthalyste', 'Undercity'],
  ],
  Shaman: [['Kardris Dreamseeker', 'Orgrimmar'], ['Siln Skychaser', 'Thunder Bluff'], ['Eldrun Stormbreaker', 'Ironforge'], ['Sessaria Skystride', 'Valanaar']],
  Mage: [
    ['Juli Stormkettle', 'Ironforge'], ['Jennea Cannon', 'Stormwind'],
    ['Pephredo', 'Orgrimmar'], ['Archmage Shymm', 'Thunder Bluff'], ['Kaelystia Hatebringer', 'Undercity'], ['Anathamaas Aetherwind', 'Valanaar'],
  ],
  Warlock: [
    ['Thistleheart', 'Ironforge'], ['Ursula Deline', 'Stormwind'],
    ["Grol'dar", 'Orgrimmar'], ['Kaal Soulreaper', 'Undercity'],
  ],
  Druid: [
    ['Mathrengyl Bearwalker', 'Darnassus'], ['Sheldras Moontree', 'Stormwind'],
    ['Turak Runetotem', 'Thunder Bluff'], ['Lotheluum Starbreeze', 'Valanaar'],
  ],
};

export interface TrainerReference {
  name: string;
  city: string;
}

export function trainersFor(
  character: Pick<Character, 'class' | 'race' | 'faction'>,
): TrainerReference[] {
  const home = HOME_CITY[character.race];
  return (TRAINERS[character.class] ?? [])
    .filter(([, city]) => CITY_FACTION[city] === character.faction || city === home)
    .sort((a, b) => Number(b[1] === home) - Number(a[1] === home))
    .map(([name, city]) => ({ name, city }));
}

export const TRAINER_CLASSES = Object.keys(TRAINERS);
