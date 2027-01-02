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

const MORE_THAN_CONTROL =
  /\bdeal(?:s|ing)?\b|weapon damage|attack (?:power|speed)|attacks? (?:interval|speed)|critical|haste|heal\b|\bHP\b|restor|\d+ (?:rage|energy|armor)|armor by|absorb|resistances?\b|strength|agility|stamina|endurance|intell|spirit\b/i;
const MORE_THAN_PROTECTION =
  /\bdeal(?:s|ing)?\b|healing spells|your attack|critical|haste|spell (?:power|damage)|mana\b|\brage\b|\benergy\b|\bpet\b|summon|fight/i;

const anyOf = (...wordings: RegExp[]) =>
  new RegExp(wordings.map(({ source }) => source).join('|'), 'i');

const OUTSIDE_A_FIGHT = anyOf(
  /\bEXP\b|experience gained/,
  /treasure|dig a grave|find the angolo|see further|untraceable/,
  /skin a humanoid|search and disruption|lodes of|deconstruction|disenchant/,
  /resurrect|soul shard|teleports? you|distance between enemies/,
  /\blava\b|shadow flames?\b|in the arena/,
  /bec[ao]mes? the|to reforge/,
  /^\w+: \w+ damage (?:received|taken) increased/,
  /increasing the cast time of all spells|mana from the attacker/,
);
const WEAKENS_ATTACKERS = anyOf(
  /(?:target|enemy|enemies)[^.]*(?:attack interval|attack speed|attack power|us(?:e|ing) (?:their )?weapons?)/,
  /(?:decreases|reduces) (?:the )?attack power|disarming/,
);
const CONTROL = anyOf(
  /\bstun|\broot(?:ed|s)?\b|immobiliz|freeze|slow|knockback|silence|disarm|\bfear\b/,
  /\bcharm|mind control|control (?:a|the) |polymorph|transforms|transformation (?:and|effects)|chicken|decoy/,
  /dispel|\bremov(?:e|es|ed|ing) |duration of all/,
  /run(?:ning)? speed|movement (?:speed|restriction|impair)|speed for \d+ sec/,
  /cooldown of your vanish|duration of your sprint/,
);
const PROTECTS = anyOf(
  /absorbs? \d+|max(?:imum)? health|healing received|dodge|divine shield|reflects/,
  /resistances? (?:increased )?by \d+|increases armor by|\d+ armor for|armor by \d+/,
  /damage (?:you (?:receive|take)|received|taken)[^.]* by \d+|next physical damage/,
);

const RULES: EffectRule[] = [
  {
    says: /^Chance on hit: .*(?:(?:decreases|reduces|reducing) (?:the target's )?(?:armor|magic resistance)|increasing (?:the )?physical damage)/i,
    helps: ['dps'],
  },
  {
    says: /^Chance on hit: heals|(?:any|every) enemy that hits you/i,
    unless: /strength|agility|critical|haste/i,
    helps: ['survival'],
  },
  {
    says: /^Equip: your (?:melee and ranged )?attacks\b/i,
    unless: /spell/i,
    helps: ['attackPower', 'rangedAttackPower'],
  },
  {
    says: /^Use: increases (?:strength|agility)\b/i,
    unless: /stamina|intellect|spirit|spell|all stats/i,
    helps: ['strength', 'agility'],
  },
  {
    says: OUTSIDE_A_FIGHT,
    unless: /agility|strength|attack speed/i,
    helps: [],
  },
  { says: /^Equip: .*threats? generated (?:is|are) increased|increases? (?:your )?threat/i, helps: ['survival'] },
  { says: /\bthreat\b|threats? generated/i, unless: MORE_THAN_CONTROL, helps: [] },
  {
    says: WEAKENS_ATTACKERS,
    unless: /\bdeal(?:s|ing)?\b|your attack/i,
    helps: ['survival'],
  },
  {
    says: CONTROL,
    unless: MORE_THAN_CONTROL,
    helps: [],
  },
  {
    says: PROTECTS,
    unless: MORE_THAN_PROTECTION,
    helps: ['survival'],
  },
  {
    says: /(?:restor(?:es?|ing)|heals|regenerates) [^.]*\d+[^.]*(?:health|\bHP\b|damage over)/i,
    unless: /\bdeal(?:s|ing)?\b|strength|agility|critical|\bmana\b|\brage\b|\benergy\b|\bpet\b|summon|fight/i,
    helps: ['survival', 'healing'],
  },
  {
    says: /(?:HP|health) to mana|(?:health|HP)[^.]* and [^.]*mana|healing and mana potions|mana regeneration/i,
    unless: /\bdeal(?:s|ing)?\b|attack|strength|agility|critical|haste|\brage\b|\benergy\b|\bpet\b/i,
    helps: ['mana5', 'intellect'],
  },
  { says: /^Use: rage increased/i, helps: ['attackPower'] },
  { says: /^Equip: spirit increased/i, helps: ['spirit'] },
  {
    says: /^Equip: .*(?:\bskills? increased|weapon damage increased|weapon \+\d|to your weapon attacks)/i,
    helps: ['attackPower', 'rangedAttackPower'],
  },
  {
    says: /spell hit chance|^Use: increases the damage dealt by [^.]*spells/i,
    unless: /attacks?\b/i,
    helps: ['spellDamage'],
  },
  {
    says: /^Use: increases the healing and damage of spells/i,
    helps: ['spellDamage', 'healing'],
  },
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
    says: /^Equip: .*(?:melee (?:weapon )?attacks?\b|off-hand attacks)/i,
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
