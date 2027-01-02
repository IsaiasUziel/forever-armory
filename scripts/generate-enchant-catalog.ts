import { join } from 'node:path';
import { readTable } from './client-tables';
import { CLASSES, openSourceReader, SIM_STATS, type SimPlaces, type SimSource } from './gear-sources';
import { need, readEach, SITE } from './item-reader';
import { openRecipeSkills } from './recipe-skills';
import { readSimDatabase } from './sim-database';
import type { Enchant, EnchantCatalog, Holding } from '../shared/enchants';
import { addStat, RATING_PER_PERCENT, type ItemStats, type StatKey } from '../shared/item-stats';
import loot from '../shared/loot-catalog.json';

const RELEASED_PHASE = 1;
const EQUIP_SPELL = '3';
const WEAPON = 13;
const FISHING_LINE = /fishing line/i;
const SLOTS: Record<number, string[]> = {
  1: ['HEAD'], 2: ['NECK'], 3: ['SHOULDER'], 4: ['BACK'], 5: ['CHEST'], 6: ['WRIST'],
  7: ['HANDS'], 9: ['LEGS'], 10: ['FEET'], [WEAPON]: ['MAIN_HAND', 'OFF_HAND'], 14: ['RANGED'],
};
const HOLDINGS: Record<number, Holding> = { 1: 'two-hand', 2: 'shield', 5: 'off-hand' };
const PERCENT_AURAS: Record<string, keyof typeof RATING_PER_PERCENT> = {
  49: 'dodge', 51: 'block', 52: 'crit', 54: 'hit', 290: 'crit', 342: 'haste',
};

interface SimEnchant {
  effectId: number;
  itemId?: number;
  spellId: number;
  name: string;
  icon: string;
  type: number;
  extraTypes?: number[];
  enchantType?: number;
  phase: number;
  sources?: SimSource[];
  unitStats?: { stats: number[] };
  weaponDamage?: number;
  classAllowlist?: number[];
}

const { build } = loot;
const { release } = await need<{ release: string }>(`${SITE}/site-version.json`);
const [main, rest, effects, spellEffects, items] = await Promise.all([
  readSimDatabase<SimPlaces & { enchants: SimEnchant[] }>('db'),
  readSimDatabase<SimPlaces>('leftover_db'),
  readTable('SpellItemEnchantment', build),
  readTable('SpellEffect', build),
  readTable('ItemSparse', build),
]);
const { quests, skippedQuests, readSources } = openSourceReader(release, main, rest);
const skillFor = await openRecipeSkills(items);
const effectById = new Map(effects.map((row) => [row.ID, row]));
const effectsOfSpell = Map.groupBy(spellEffects, (row) => row.SpellID);
const itemById = new Map(items.map((row) => [row.ID, row]));

const pointsOf = (spell: string, index: string) =>
  effectsOfSpell.get(spell)?.find((row) => row.EffectIndex === index)?.EffectBasePointsF ?? '';

function shownText(effect: number): string {
  const row = effectById.get(String(effect))!;
  const shown = row.Name_lang
    .replace(/\$k(\d)/g, (_, index) => row[`EffectPointsMin_${Number(index) - 1}`])
    .replace(/\$(\d+)[Mms](\d)/g, (_, spell, index) => pointsOf(spell, String(Number(index) - 1)));
  if (shown.includes('$')) throw new Error(`Unread enchant text: ${shown}`);
  return shown;
}

function statsOf({ effectId, unitStats }: SimEnchant): ItemStats {
  const stats: ItemStats = {};
  const values = unitStats?.stats ?? [];
  const attackPower = values[14];
  values.forEach((value, index) => {
    const key: StatKey | undefined = SIM_STATS[index];
    if (!key || (key === 'rangedAttackPower' && value === attackPower)) return;
    addStat(stats, key, value);
  });
  if (values.some(Boolean)) return stats;
  const row = effectById.get(String(effectId))!;
  for (const index of [0, 1, 2]) {
    if (row[`Effect_${index}`] !== EQUIP_SPELL) continue;
    for (const { EffectAura, EffectBasePointsF } of effectsOfSpell.get(row[`EffectArg_${index}`]) ?? []) {
      const key = PERCENT_AURAS[EffectAura];
      if (key) addStat(stats, key, Number(EffectBasePointsF) * RATING_PER_PERCENT[key]);
    }
  }
  return stats;
}

const enchants: Enchant[] = [];
await readEach(main.enchants, async (entry) => {
  const { effectId, itemId, spellId, name, icon, type, extraTypes = [], enchantType } = entry;
  if (entry.phase > RELEASED_PHASE || FISHING_LINE.test(name)) return;
  const trained = entry.sources?.some(({ trainer }) => trainer) ?? false;
  const sources = trained ? [] : await readSources(itemId ?? 0, entry.sources);
  if (!trained && !sources.length) return;
  const skill = skillFor(name, itemId);
  if (!skill && (!itemId || entry.sources?.some(({ crafted }) => crafted)))
    throw new Error(`No skill for ${name}`);
  const row = effectById.get(String(effectId))!;
  const holding = type === WEAPON ? (HOLDINGS[enchantType ?? 0] ?? 'weapon') : undefined;
  const pieceLevel = Number(row.ItemLevelMin);
  const requiredLevel = Number(itemById.get(String(itemId))?.RequiredLevel ?? 0);
  enchants.push({
    id: spellId,
    name,
    text: shownText(effectId),
    icon,
    slots: [type, ...extraTypes].flatMap((kind) => SLOTS[kind] ?? []),
    stats: statsOf(entry),
    ...(holding ? { holding } : {}),
    ...(entry.weaponDamage ? { damage: entry.weaponDamage } : {}),
    ...(itemId ? { item: itemId } : {}),
    ...(trained ? { trained } : {}),
    ...(skill ? { skill } : {}),
    ...(requiredLevel > 1 ? { requiredLevel } : {}),
    ...(pieceLevel ? { pieceLevel } : {}),
    ...(entry.classAllowlist?.length
      ? { classes: entry.classAllowlist.flatMap((id) => CLASSES[id] ?? []) }
      : {}),
    sources,
  });
});

const catalog: EnchantCatalog = {
  build,
  generatedAt: new Date().toISOString(),
  enchants: enchants.sort((a, b) => a.id - b.id || a.name.localeCompare(b.name)),
  quests,
};
await Bun.write(
  join(import.meta.dir, '..', 'shared', 'enchant-catalog.json'),
  `${JSON.stringify(catalog)}\n`,
);
console.log(`${enchants.length} enchants, ${Object.keys(quests).length} quests`);
if (skippedQuests.size) console.warn(`${skippedQuests.size} quests left out`);
