import { isMaxLevel, permanentEnchantments } from './endgame';
import { waysTo, type GearCatalog, type GearItem, type GearSource, type Way } from './gear-upgrades';
import { weaponSpeed, type ItemStats } from './item-stats';
import { coreWorth, playstyleAt, usefulDps, worth, type Playstyle } from './playstyles';
import { statCaps } from './stat-caps';
import type { Character, EquipmentItem } from './types';

export type Holding = 'weapon' | 'two-hand' | 'shield' | 'off-hand';

export interface Enchant {
  id: number;
  name: string;
  text: string;
  icon: string;
  slots: string[];
  stats: ItemStats;
  holding?: Holding;
  damage?: number;
  item?: number;
  trained?: boolean;
  requiredLevel?: number;
  pieceLevel?: number;
  classes?: string[];
  sources: GearSource[];
}

export interface EnchantCatalog {
  build: string;
  generatedAt: string;
  enchants: Enchant[];
  quests: GearCatalog['quests'];
}

export const ENCHANT_GROUPS = ['easy', 'effort'] as const;
export type EnchantGroup = (typeof ENCHANT_GROUPS)[number];

export interface EnchantChoice {
  enchant: Enchant;
  gain: number;
  group: EnchantGroup;
  known: boolean;
  ways: Way[];
}

export interface EnchantReview {
  worn: string | null;
  compared: boolean;
  choices: EnchantChoice[];
  unrated: EnchantChoice[];
}

const LEAST_GAIN = 1;
const ENCHANTING = 'Enchanting';
const GATHERING = /^(Mining|Herbalism|Skinning|Fishing) \+/;
const RANGED_WEAPONS = new Set(['Bow', 'Gun', 'Crossbow']);
const NO_DUNGEONS: GearCatalog['dungeons'] = {};

const plainText = (line: string) => line.replace(/^Enchanted: /, '');

const holdingOf = ({ slot, twoHanded, details }: EquipmentItem): Holding[] => {
  if (details?.dps) return slot === 'MAIN_HAND' && twoHanded ? ['weapon', 'two-hand'] : ['weapon'];
  if (slot !== 'OFF_HAND') return [];
  return [details?.subclass === 'Shield' ? 'shield' : 'off-hand'];
};

function fits({ slots, holding }: Enchant, item: EquipmentItem): boolean {
  if (!slots.includes(item.slot)) return false;
  if (item.slot === 'RANGED') return RANGED_WEAPONS.has(item.details?.subclass ?? '');
  return !holding || holdingOf(item).includes(holding);
}

function pieceFor({ name, requiredLevel = 0, stats, sources }: Enchant): GearItem {
  return {
    name, requiredLevel, stats, sources,
    quality: 'RARE', itemLevel: 0, slot: '', type: '', icon: '', details: {},
  };
}

function choiceOf(
  enchant: Enchant,
  gain: number,
  { quests }: EnchantCatalog,
  character: Character,
): EnchantChoice | null {
  if ((enchant.requiredLevel ?? 0) > character.level) return null;
  if (enchant.classes && !enchant.classes.includes(character.class)) return null;
  const [, gathering] = GATHERING.exec(enchant.text) ?? [];
  const trades = character.professions;
  if (gathering && !trades.some(({ name }) => name === gathering)) return null;
  const known = trades.some(
    ({ name, tiers }) =>
      name === ENCHANTING &&
      tiers.some(({ recipes }) => recipes.some((recipe) => recipe.name === enchant.name)),
  );
  const ways = waysTo(
    pieceFor(enchant),
    { quests, dungeons: NO_DUNGEONS },
    { ...character, completedQuests: undefined },
    0,
  );
  const crafted = ways.some(({ source }) => source.kind === 'crafted');
  if (!known && !enchant.trained && !ways.length) return null;
  return {
    enchant, gain, known, ways,
    group: known || enchant.trained || (enchant.item && crafted) ? 'easy' : 'effort',
  };
}

const biggestGainFirst = (a: EnchantChoice, b: EnchantChoice) =>
  b.gain - a.gain || a.enchant.name.localeCompare(b.enchant.name);

export function reviewEnchants(
  catalog: EnchantCatalog,
  character: Character,
  playstyle: Playstyle,
  item: EquipmentItem,
  pieceLevel = item.itemLevel ?? Infinity,
): EnchantReview {
  const style = playstyleAt(playstyle, character.level);
  const caps = statCaps(character, style);
  const speed = weaponSpeed(item.details);
  const fitting = catalog.enchants.filter((enchant) => fits(enchant, item));
  const lines = permanentEnchantments(item).map(plainText);
  const current = fitting.find(({ text }) => lines.includes(text));
  const given = ({ stats, damage }: Enchant): ItemStats => ({
    ...caps(stats, new Set()).stats,
    ...(damage && speed ? { dps: usefulDps(damage / speed, speed, style, item.slot) } : {}),
  });
  const isRated = (enchant: Enchant) => worth(given(enchant), style, item.slot) > 0;
  const hasStats = ({ stats, damage }: Enchant) => Object.keys(stats).length > 0 || Boolean(damage);
  const before = current ? given(current) : {};
  const compared = !lines.length || (current !== undefined && hasStats(current));
  const open = fitting.flatMap((enchant) => {
    if (enchant.text === current?.text || (enchant.pieceLevel ?? 0) > pieceLevel) return [];
    const gain = worth(given(enchant), style, item.slot) - worth(before, style, item.slot);
    const choice = choiceOf(enchant, gain, catalog, character);
    return choice ? [choice] : [];
  });
  const better = open.filter(({ enchant, gain }) => isRated(enchant) && gain >= LEAST_GAIN);
  const forRole = better.filter(
    ({ enchant }) =>
      coreWorth(given(enchant), style, item.slot) > coreWorth(before, style, item.slot),
  );
  const useful = (forRole.length || lines.length ? forRole : better).sort(biggestGainFirst);
  const easiest = useful.find(({ group }) => group === 'easy');
  return {
    worn: lines[0] ?? null,
    compared,
    choices: useful.filter(({ group, gain }) => group === 'easy' || gain > (easiest?.gain ?? 0)),
    unrated: open.filter(({ enchant }) => !hasStats(enchant)).sort(biggestGainFirst),
  };
}

export function bestEnchant({ choices }: EnchantReview, level: number): EnchantChoice | undefined {
  return (isMaxLevel(level) ? undefined : choices.find(({ group }) => group === 'easy')) ?? choices[0];
}
