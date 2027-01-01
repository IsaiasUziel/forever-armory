import { effectStats, total, type StatKey } from './item-stats';
import { survivalIsCore, worth, type Playstyle } from './playstyles';

interface EffectRule {
  says: RegExp;
  unless?: RegExp;
  helps: (StatKey | 'survival')[];
}

const COMBAT_GAIN =
  /damage|attack|strength|agility|stamina|intellect|spirit\b|all stats|critical|haste|heal|health|\bHP\b|mana|rage|energy|armor|dodge|block|absorb/i;
const OFFENSIVE_GAIN =
  /deal|attack|strength|agility|intellect|spirit\b|all stats|critical|haste|mana|rage|energy/i;
const MORE_THAN_MANA =
  /damage|attack|strength|agility|stamina|all stats|critical|haste|heal|health|\bHP\b|rage|energy|armor/i;

const RULES: EffectRule[] = [
  { says: /^Chance on hit:/i, helps: ['dps'] },
  {
    says: /(?:movement|run|running|swimming|mount|riding|moving) .*speed|speed .*(?:riding|running)|stealth|breathing underwater|(?:mining|herbalism|herbology|skinning|cooking|unlock) .*(?:skill|speed|\+)|unlock \+|\block\b|pick pocket|smelting/i,
    unless: new RegExp(`${COMBAT_GAIN.source}|enem|remove`, 'i'),
    helps: [],
  },
  { says: /^Equip: .*(?:from falls|falling from a height)/i, helps: [] },
  {
    says: /^Equip: (?:reduces|increases) your chance (?:of being|to be) (?:hit|resisted) by/i,
    unless: COMBAT_GAIN,
    helps: [],
  },
  {
    says: /^Equip: .*(?:when hit (?:in|by)|hit in combat|when struck|when attacked|to (?:the )?attackers?\b|who attack you|(?:per|each) block)/i,
    unless: /all stats|mana/i,
    helps: ['survival'],
  },
  {
    says: /^Use: (?:absorbs|armor increased|increases your chance to (?:dodge|block))/i,
    unless: OFFENSIVE_GAIN,
    helps: ['survival'],
  },
  {
    says: /^Use: (?:restores [\d to]+(?:HP|health)|heals? )/i,
    unless: new RegExp(`${OFFENSIVE_GAIN.source}|\\bpet\\b`, 'i'),
    helps: ['survival', 'healing'],
  },
  {
    says: /^Equip: .*(?:you blocking attacks|block value of your shield|your shield block)/i,
    helps: ['survival', 'block', 'blockValue'],
  },
  {
    says: /^Equip: .*(?:melee (?:weapon )?attacks?\b|off-hand attacks|attacks being dodged or parried)/i,
    unless: /spell|ranged|all stats/i,
    helps: ['dps'],
  },
  {
    says: /^Equip: .*(?:harmful|damage) spells?\b/i,
    unless: /attacks?\b/i,
    helps: ['spellDamage'],
  },
  { says: /^Equip: .*healing spells\b/i, helps: ['healing'] },
  {
    says: /^Equip: increases (?:spell damage|(?:the )?damage (?:and healing|dealt to|done to))[^.]*(?:spells|by up to)/i,
    helps: ['spellDamage', 'healing'],
  },
  {
    says: /^Equip: .*attack power/i,
    unless: /spell|strength|agility/i,
    helps: ['attackPower', 'rangedAttackPower'],
  },
  {
    says: /\bmana\b/i,
    unless: new RegExp(`${MORE_THAN_MANA.source}|\\bpet\\b`, 'i'),
    helps: ['mana5', 'intellect'],
  },
];

const helps = (effect: string, style: Playstyle, slot: string): boolean => {
  const { steady, extra } = effectStats(effect);
  if (extra) return worth(total([steady, extra]), style, slot) > 0;
  const rule = RULES.find(({ says, unless }) => says.test(effect) && !unless?.test(effect));
  return (
    !rule ||
    rule.helps.some((gain) =>
      gain === 'survival' ? survivalIsCore(style) : worth({ [gain]: 1 }, style, slot) > 0,
    )
  );
};

export const mayHelp = (
  effects: string[] | undefined,
  style: Playstyle,
  slot: string,
): boolean => effects?.some((effect) => helps(effect, style, slot)) ?? false;

export function mostExtra(
  effects: string[] | undefined,
  style: Playstyle,
  slot: string,
): number | null {
  const useful = (effects ?? []).filter((effect) => helps(effect, style, slot));
  const extras = useful.flatMap((effect) => effectStats(effect).extra ?? []);
  return extras.length === useful.length ? worth(total(extras), style, slot) : null;
}
