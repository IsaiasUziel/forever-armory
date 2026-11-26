import { highestEligibleRank } from './spell-selections';
import type { CatalogSpell, Character, Goal, SelectedSpell, SpellTrainingPlan, SpellTrainingPriority } from './types';

/** Conservative training heuristics, not a price-aware optimizer or a spellbook. */
export function trainingPrioritiesFor(
  character: Character,
  goal: Goal,
  spells: CatalogSpell[],
): SpellTrainingPlan {
  const build = character.specialization;
  const holy = build?.branches.find((branch) => branch.name === 'Holy');
  const supported = character.class === 'Paladin' && holy && holy.spentPoints > 0 &&
    build?.branches.every((branch) => branch === holy || branch.spentPoints < holy.spentPoints);
  if (!supported) return {
    available: false,
    build: build?.name ?? null,
    goal,
    note: 'Training priorities are currently reviewed for Holy Paladins only. Other builds keep manual ranks; level eligibility alone is not a purchase recommendation.',
    spells: [],
  };

  const core: Record<string, string> = {
    'holy-light': 'Main larger heal for keeping yourself or allies alive. Keep a current rank available; lower ranks may still be useful.',
    'flash-of-light': 'Fast heal for smaller damage or an urgent cast; complements Holy Light rather than replacing it.',
    'blessing-of-wisdom': 'Mana regeneration supports your healing and reduces downtime.',
    'lay-on-hands': 'Emergency healing; learn the ability before buying niche damage upgrades.',
    'divine-protection': 'An emergency window to survive and heal. You cannot keep attacking while protected.',
    'purify': 'Removes poisons and diseases from yourself or allies.',
    'cleanse': 'Adds magic removal to your cleansing toolkit once eligible.',
  };
  if (spells.some((spell) => spell.key === 'paladin-cleanse' && highestEligibleRank(spell, character.level)))
    delete core.purify;
  if (goal === 'leveling') Object.assign(core, {
    'seal-of-righteousness': 'Holy still needs damage while questing alone; this seal supports your melee attacks.',
    'holy-strike': 'Your direct melee attack remains useful when leveling with Holy talents.',
    judgement: 'Use your active seal offensively while questing; this ability is useful across talent branches.',
  });
  if (goal === 'dungeons') Object.assign(core, {
    redemption: 'Unlock resurrection for your group. Rank 1 provides the ability; higher resurrection ranks can wait on a tight budget. Check its class quest.',
    'blessing-of-kings': 'A useful group buff, even though it is listed in the Protection spell tab.',
  });
  if (goal === 'pvp') Object.assign(core, {
    'hammer-of-justice': 'Stunning an opponent creates a window to heal or protect an ally.',
    'blessing-of-freedom': 'Movement utility helps you or an ally escape roots and slows.',
    'blessing-of-protection': 'Physical protection can save an ally; its restrictions matter when choosing a target.',
  });

  const defer: Record<string, string> = {
    'righteous-fury': 'A threat tool for tanking, not a healing upgrade. Avoid using it as the group healer.',
    'seal-of-fury': 'Primarily supports tanking with a shield; defer its ranks for this Holy plan.',
    'hammer-of-the-righteous': 'A tanking attack is not a priority for a Holy healing plan.',
    'seal-of-the-crusader': 'Specialized offensive setup; defer extra ranks before your core healing and mana tools.',
  };
  const situational: Record<string, string> = {
    purify: 'Useful until Cleanse replaces it. Check your learned spells before buying redundant cleansing training.',
    'consecration': 'Useful against groups, but mana intensive; not a required single-target purchase.',
    'exorcism': 'Useful against undead and demons; train according to the enemies you actually fight.',
    'turn-undead': 'Control for undead encounters rather than an everyday healing upgrade.',
    'devotion-aura': 'Armor support is useful across builds; aura ranks depend on what your group needs.',
    'concentration-aura': 'Useful when incoming hits disrupt your healing casts.',
    'blessing-of-might': 'Useful for melee allies or your own weapon attacks; choose according to your playstyle and available blessings.',
    redemption: 'Resurrection matters in groups, but later ranks are less urgent than your combat heals. Check the class quest.',
    'holy-strike': 'Useful when dealing damage, but lower priority if your current goal is healing a group.',
    'seal-of-righteousness': 'Useful for personal damage; lower priority when focusing on group healing.',
    judgement: 'Useful seal utility, but not every Holy healing situation requires offensive training first.',
  };
  const priorities: SpellTrainingPriority[] = spells.map((spell) => {
    const key = spell.key.replace(/^paladin-/, '');
    const priority = core[key] ? 'core' : defer[key] ? 'defer' : 'situational';
    const maxRank = highestEligibleRank(spell, character.level);
    return {
      key: spell.key,
      priority,
      reason: core[key] ?? defer[key] ?? situational[key] ?? 'Encounter-dependent utility. Check whether you need this ability before paying for another rank.',
      suggestedRank: maxRank ? (key === 'redemption' ? 1 : maxRank.rank) : null,
    };
  });
  return {
    available: true,
    build: 'Holy',
    goal,
    note: 'Holy training priorities are reference heuristics, not a shopping list. Learned ranks, trainer prices, quest prerequisites, and exact savings are unknown. Spellbook tabs do not restrict what a Holy Paladin should learn.',
    spells: priorities,
  };
}

export function coreTrainingTargets(plan: SpellTrainingPlan): Map<string, number> {
  return new Map(plan.spells.flatMap((spell) =>
    spell.priority === 'core' && spell.suggestedRank !== null ? [[spell.key, spell.suggestedRank] as const] : [],
  ));
}

/** Refresh assumptions for the current goal without discarding reported ranks. */
export function applyTrainingPriorities(selections: SelectedSpell[], plan: SpellTrainingPlan): SelectedSpell[] {
  if (!plan.available) return selections.filter((spell) => spell.source === 'player-reported');
  const targets = coreTrainingTargets(plan);
  return selections.flatMap((spell) => {
    if (spell.source === 'player-reported') return [spell];
    const rank = targets.get(spell.key);
    return rank ? [{ ...spell, rank }] : [];
  });
}
