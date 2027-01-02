import { chosenPlaystyle, distinctPlaystyle } from './playstyles';
import { highestEligibleRank } from './spell-selections';
import { TRAINING_POLICIES, type Tools } from './training-policies';
import type { CatalogSpell, Character, Goal, SelectedSpell, SpellTrainingPlan, SpellTrainingPriority, UpcomingRank } from './types';

export function dominantBranch(character: Character): string | null {
  const [first, second] = [...(character.specialization?.branches ?? [])]
    .filter((branch) => branch.spentPoints > 0)
    .sort((a, b) => b.spentPoints - a.spentPoints);
  if (!first || first.spentPoints === second?.spentPoints) return null;
  return first.name;
}

function trainedBranch(
  character: Character,
  goal: Goal,
  playstyle?: string | null,
): string | null {
  const lead = dominantBranch(character);
  const builds = TRAINING_POLICIES[character.class]?.builds ?? {};
  const style = chosenPlaystyle(character, goal, playstyle) ?? distinctPlaystyle(character);
  const suited = (style?.trainsAs ?? style?.branches ?? []).filter((name) => name in builds);
  if (!suited.length || (lead && suited.includes(lead))) return lead;
  const spent = (branch: string) =>
    character.specialization?.branches.find(({ name }) => name === branch)?.spentPoints ?? 0;
  return suited.reduce((best, name) => (spent(name) > spent(best) ? name : best));
}

export function trainingPrioritiesFor(
  character: Character,
  goal: Goal,
  spells: CatalogSpell[],
  playstyle?: string | null,
): SpellTrainingPlan {
  const branch = trainedBranch(character, goal, playstyle);
  const policy = TRAINING_POLICIES[character.class];
  const build = branch ? policy?.builds[branch] : undefined;
  if (!policy || !build || !branch) return {
    available: false,
    build: branch ?? character.specialization?.name ?? null,
    goal,
    note: 'No training priorities apply: the character has no single leading talent branch with a reference policy.',
    talentSpells: [],
    spells: [],
  };

  const prefix = `${character.class.toLowerCase()}-`;
  const learned = new Set(
    character.specialization?.branches.flatMap(({ talents }) => talents.map(({ name }) => name)),
  );
  const fromTalents = Object.entries(build.talentSpells ?? {}).filter(
    ([talent, { unless }]) => learned.has(talent) && !learned.has(unless),
  );
  const replaced = new Map(fromTalents.map(([, { replaces, reason }]) => [replaces, reason]));
  const core: Tools = Object.fromEntries(
    Object.entries({ ...policy.core, ...build.core, ...build.goals[goal === 'raids' ? 'dungeons' : goal] })
      .filter(([key]) =>
        !replaced.has(key) && (!build.needsTalent?.[key] || learned.has(build.needsTalent[key]))),
  );
  const byKey = new Map(spells.map((spell) => [spell.key, spell]));
  const priorities: SpellTrainingPriority[] = spells.map((spell) => {
    const key = spell.key.startsWith(prefix) ? spell.key.slice(prefix.length) : spell.key;
    const replacementKey = policy.replacedBy?.[key];
    const replacement = replacementKey ? byKey.get(prefix + replacementKey) : undefined;
    const superseded = replacement && highestEligibleRank(replacement, character.level)
      ? replacement.name : null;
    const priority = superseded ? 'situational' : core[key] ? 'core' : build.defer?.[key] ? 'defer' : 'situational';
    const maxRank = highestEligibleRank(spell, character.level);
    return {
      key: spell.key,
      priority,
      reason: superseded
        ? `${superseded} already does this at your level. You do not need more ranks of this spell.`
        : core[key] ?? replaced.get(key) ?? build.defer?.[key] ?? policy.situational?.[key] ?? '',
      suggestedRank: maxRank ? (policy.firstRankOnly?.includes(key) ? spell.ranks[0].rank : maxRank.rank) : null,
    };
  });
  return {
    available: true,
    build: branch,
    goal,
    note: `${branch} ${character.class} priorities are heuristics from Forever class guides, simulator rotations, and the Forever spell list, not a shopping list. Learned ranks, trainer prices, quest prerequisites, and exact savings are unknown. Spellbook tabs do not restrict what you should learn.`,
    talentSpells: fromTalents.map(([name, { replaces }]) => ({
      name, replaces: byKey.get(prefix + replaces)?.name ?? replaces,
    })),
    spells: priorities,
  };
}

export function upcomingCoreRanks(
  plan: SpellTrainingPlan,
  spells: CatalogSpell[],
  level: number,
  within = 6,
): UpcomingRank[] {
  return plan.spells
    .filter((spell) => spell.priority === 'core')
    .flatMap((spell) => {
      const entry = spells.find((item) => item.key === spell.key);
      const next = entry?.ranks.find((rank) => rank.level > level && !rank.book);
      return entry && next && next.level <= level + within
        ? [{ key: entry.key, name: entry.name, rank: next.rank, unlocksAtLevel: next.level }]
        : [];
    })
    .sort((a, b) => a.unlocksAtLevel - b.unlocksAtLevel || a.name.localeCompare(b.name));
}

export function coreTrainingTargets(plan: SpellTrainingPlan): Map<string, number> {
  return new Map(plan.spells.flatMap((spell) =>
    spell.priority === 'core' && spell.suggestedRank !== null ? [[spell.key, spell.suggestedRank] as const] : [],
  ));
}

export function applyTrainingPriorities(selections: SelectedSpell[], plan: SpellTrainingPlan): SelectedSpell[] {
  if (!plan.available) return selections.filter((spell) => spell.source === 'player-reported');
  const targets = coreTrainingTargets(plan);
  return selections.flatMap((spell) => {
    if (spell.source === 'player-reported') return [spell];
    const rank = targets.get(spell.key);
    return rank ? [{ ...spell, rank }] : [];
  });
}
