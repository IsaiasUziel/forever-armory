import type { ClientRow } from './table-text';

const LEARN_SPELL = '36';
const TEACHES = '6';
const LEFTOVER_QUALITY = 1;

export function spellBooks(
  items: ClientRow[],
  itemEffects: ClientRow[],
  links: ClientRow[],
  spellEffects: ClientRow[],
): Map<number, string> {
  const itemById = new Map(items.map((row) => [row.ID, row]));
  const effectById = new Map(itemEffects.map((row) => [row.ID, row]));
  const taughtBy = new Map<string, string[]>();
  for (const { Effect, SpellID, EffectTriggerSpell } of spellEffects)
    if (Effect === LEARN_SPELL)
      taughtBy.set(SpellID, [...(taughtBy.get(SpellID) ?? []), EffectTriggerSpell]);
  const books = new Map<number, string>();
  for (const { ItemID, ItemEffectID } of links) {
    const item = itemById.get(ItemID);
    const effect = effectById.get(ItemEffectID);
    if (!item || !effect || Number(item.OverallQualityID) <= LEFTOVER_QUALITY) continue;
    const taught = [
      ...(effect.TriggerType === TEACHES ? [effect.SpellID] : []),
      ...(taughtBy.get(effect.SpellID) ?? []),
    ];
    for (const spell of taught) books.set(Number(spell), item.Display_lang);
  }
  return books;
}
