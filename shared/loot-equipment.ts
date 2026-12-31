import type { LootSet, RatedDrop } from './dungeon-loot';
import { GAME_NAMES, SCHOOLS, STAT_KEYS, type ItemStats, type StatKey } from './item-stats';
import { piecesNeeded } from './set-bonuses';
import type { Character, EquipmentItem, ItemSetInfo, ItemStatLine } from './types';

const ICONS = 'https://render.worldofwarcraft.com/classic-us/icons/56';

const BASE_STATS = new Set<StatKey>([
  'strength', 'agility', 'stamina', 'intellect',
  ...SCHOOLS.map((school) => `${school}Resistance` as const),
]);

const signed = (value: number) => (value < 0 ? `${value}` : `+${value}`);

export function statLines(stats: ItemStats): ItemStatLine[] {
  const spellPower = stats.spellDamage !== undefined && stats.spellDamage === stats.healing;
  return STAT_KEYS.flatMap((key) => {
    const value = stats[key];
    if (!value || key === 'armor' || key === 'dps' || (spellPower && key === 'healing')) return [];
    const name = spellPower && key === 'spellDamage' ? 'Spell Power' : GAME_NAMES[key];
    return [{ text: `${signed(value)} ${name}`, ...(BASE_STATS.has(key) ? {} : { bonus: true }) }];
  });
}

function setInfo(
  { name, pieces, effects }: LootSet,
  { equipment }: Pick<Character, 'equipment'>,
): ItemSetInfo {
  const worn = new Set(equipment.map(({ id }) => id));
  const items = pieces.map((piece) => ({ name: piece.name, equipped: worn.has(piece.id) }));
  const equipped = items.filter((piece) => piece.equipped).length;
  return {
    name,
    equipped,
    items,
    effects: effects.map((text) => {
      const needed = piecesNeeded(text);
      return {
        text,
        active: equipped >= (needed ?? Infinity),
        ...(needed === undefined ? {} : { pieces: needed }),
      };
    }),
  };
}

export function lootEquipment(
  { item, piece, slot }: Pick<RatedDrop, 'item' | 'piece' | 'slot'>,
  sets: Record<string, LootSet>,
  character: Pick<Character, 'equipment'>,
): EquipmentItem {
  const { armor, dps } = piece.stats;
  const { requirements = [], ...details } = piece.details;
  const set = piece.set === undefined ? undefined : sets[piece.set];
  return {
    id: item,
    slot,
    slotName: piece.slot,
    name: piece.name,
    quality: piece.quality,
    itemLevel: piece.itemLevel,
    ...(piece.icon ? { icon: `${ICONS}/${piece.icon}` } : {}),
    stats: [],
    enchantments: [],
    details: {
      ...details,
      slotType: piece.slot === 'Shield' ? 'Off Hand' : piece.slot,
      ...(armor ? { armor: `${armor.toLocaleString('en')} Armor` } : {}),
      ...(dps ? { dps: `(${dps.toFixed(1)} damage per second)` } : {}),
      lines: statLines(piece.stats),
      spells: piece.effects ?? [],
      requirements: [
        ...(piece.requiredLevel > 1 ? [`Requires Level ${piece.requiredLevel}`] : []),
        ...requirements,
      ],
      ...(set ? { set: setInfo(set, character) } : {}),
    },
  };
}
