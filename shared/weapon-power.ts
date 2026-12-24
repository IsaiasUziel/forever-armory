import { wornStats } from './item-stats';
import { statLines } from './loot-equipment';
import type { EquipmentItem } from './types';
import data from './weapon-power.json';

const weapons = data.weapons as unknown as Record<string, [number, number]>;

export function withWeaponPower(item: EquipmentItem): EquipmentItem {
  const power = weapons[item.id];
  if (!power || !item.details?.dps) return item;
  const [spellDamage, healing] = power;
  const listed = wornStats(item);
  const missing = statLines({
    spellDamage: Math.max(0, spellDamage - (listed.spellDamage ?? 0)),
    healing: Math.max(0, healing - (listed.healing ?? 0)),
  });
  if (!missing.length) return item;
  return {
    ...item,
    stats: [...item.stats, ...missing.map(({ text }) => text)],
    details: {
      ...item.details,
      lines: [...item.details.lines, ...missing],
      addedWeaponPower: true,
    },
  };
}
