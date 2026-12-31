import type { EquipmentItem } from './types';

export interface LostBonus {
  set: string;
  effects: string[];
}

export function piecesNeeded(effect: string): number | undefined {
  const [, count] = /^\((\d+)\)/.exec(effect) ?? [];
  return count ? Number(count) : undefined;
}

const withoutPrefix = (effect: string) => effect.replace(/^(?:\(\d+\)\s*)?Set:\s*/, '');

export const lossesBeyond = (lost: LostBonus[], known: LostBonus[]): LostBonus[] =>
  lost.filter(
    ({ set, effects }) =>
      !known.some((loss) => loss.set === set && loss.effects.length === effects.length),
  );

export function lostBonuses(removed: EquipmentItem[], added: string[]): LostBonus[] {
  const broken = removed.flatMap(({ details }) => details?.set ?? []);
  const sets = new Map(broken.map((set) => [set.name, set]));
  return [...sets.values()].flatMap(({ name, equipped, items, effects }) => {
    const taken = broken.filter((set) => set.name === name).length;
    const joined = items.filter((item) => !item.equipped && added.includes(item.name)).length;
    const left = equipped - taken + joined;
    const lost = effects.filter(
      ({ active, pieces }) => active && pieces !== undefined && pieces > left,
    );
    return lost.length ? [{ set: name, effects: lost.map(({ text }) => withoutPrefix(text)) }] : [];
  });
}
