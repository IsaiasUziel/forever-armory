import type { Profession } from './types';

export interface Skill {
  level: number;
  max: number;
}

export function skillOf(profession: Profession): Skill {
  const tier = profession.tiers.reduce<Profession['tiers'][number] | undefined>(
    (best, current) => (!best || current.max > best.max ? current : best),
    undefined,
  );
  return { level: tier?.level ?? 0, max: tier?.max ?? 0 };
}

const SPANISH_NAMES: Record<string, string> = {
  Alchemy: 'alquimia',
  Blacksmithing: 'herrer[ií]a',
  Cooking: 'cocina',
  Enchanting: 'encantamiento',
  Engineering: 'ingenier[ií]a',
  'First Aid': 'primeros auxilios',
  Fishing: 'pesca',
  Herbalism: 'herborister[ií]a|bot[aá]nica',
  Leatherworking: 'peleter[ií]a',
  Mining: 'miner[ií]a',
  Skinning: 'desuello',
  Tailoring: 'sastrer[ií]a',
};

export const professionPattern = (name: string): string =>
  [name.replace(/[^\p{L}\p{N} ]/gu, ''), SPANISH_NAMES[name]].filter(Boolean).join('|');
