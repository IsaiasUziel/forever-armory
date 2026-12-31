import data from './enchant-catalog.json';
import { bestEnchant, reviewEnchants, type Enchant, type EnchantCatalog } from './enchants';
import type { Playstyle } from './playstyles';
import type { Character } from './types';

const catalog = data as unknown as EnchantCatalog;

export function enchantFor(
  character: Character,
  style: Playstyle,
  slot: string,
): Enchant | undefined {
  const item = character.equipment.find((worn) => worn.slot === slot);
  return item && bestEnchant(reviewEnchants(catalog, character, style, item), character.level)?.enchant;
}
