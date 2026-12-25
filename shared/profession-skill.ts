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
