import assert from 'node:assert/strict';
import test from 'node:test';
import { computedSteps } from '../shared/computed-steps';
import { playstylesFor } from '../shared/playstyles';
import { spellCatalogFor } from '../shared/spell-catalog';
import { normalizeSpellSelections, suggestSpellSelections } from '../shared/spell-selections';
import { TRAINING_POLICIES } from '../shared/training-policies';
import { applyTrainingPriorities, coreTrainingTargets, trainingPrioritiesFor } from '../shared/training-priorities';
import type { Character, Goal } from '../shared/types';

export const holyCharacter: Character = {
  id: 1, slug: 'uzgar-ashhammer', name: 'Uzgar', surname: 'Ashhammer',
  region: 'us', level: 25, race: 'Dwarf', raceId: 3, class: 'Paladin', classId: 2,
  gender: 'MALE', faction: 'Alliance', ruleset: 'Normal', averageItemLevel: null,
  equipment: [], stats: [], professions: [], questsInProgress: [],
  specialization: {
    name: 'Holy', spentPoints: 16, totalPoints: 16, unspentPoints: 0,
    talents: [], branches: [{ name: 'Holy', spentPoints: 16, talents: [] }],
  },
  media: {}, appearance: {}, source: 'blizzard', fetchedAt: '', warnings: [],
};
const spells = spellCatalogFor('Paladin', 'Dwarf')!.spells;

test('Holy dungeon training prioritizes healing and group utility across spellbook tabs', () => {
  const plan = trainingPrioritiesFor(holyCharacter, 'dungeons', spells);
  const targets = coreTrainingTargets(plan);
  assert.equal(plan.available, true);
  assert.ok(targets.has('paladin-holy-light'));
  assert.ok(targets.has('paladin-flash-of-light'));
  assert.ok(targets.has('paladin-blessing-of-wisdom'));
  assert.ok(targets.has('paladin-blessing-of-kings'));
  assert.ok(!targets.has('paladin-righteous-fury'));
  assert.ok(!targets.has('paladin-seal-of-fury'));
  assert.ok(!targets.has('paladin-holy-strike'));
  assert.ok(!targets.has('paladin-consecration'));
  assert.equal(targets.get('paladin-redemption'), 1);
  const suggested = suggestSpellSelections([], spells, 25, targets);
  assert.ok(suggested.length < suggestSpellSelections([], spells, 25).length);
  assert.deepEqual(normalizeSpellSelections(suggested, spells, 25), suggested);
});

test('Holy solo leveling retains damage and PvP prioritizes control instead', () => {
  const leveling = coreTrainingTargets(trainingPrioritiesFor(holyCharacter, 'leveling', spells));
  assert.ok(leveling.has('paladin-holy-strike'));
  assert.ok(leveling.has('paladin-judgement'));
  assert.ok(leveling.has('paladin-seal-of-righteousness'));
  const pvp = coreTrainingTargets(trainingPrioritiesFor(holyCharacter, 'pvp', spells));
  assert.ok(pvp.has('paladin-hammer-of-justice'));
  assert.ok(pvp.has('paladin-blessing-of-freedom'));
  assert.ok(!pvp.has('paladin-holy-strike'));
});

test('priorities replace old bulk assumptions while preserving reported ranks in any branch', () => {
  const plan = trainingPrioritiesFor(holyCharacter, 'dungeons', spells);
  const all = suggestSpellSelections([], spells, 25);
  const reported = all.map((spell) => spell.key === 'paladin-righteous-fury'
    ? { ...spell, source: 'player-reported' as const } : spell);
  const filtered = applyTrainingPriorities(reported, plan);
  assert.equal(filtered.find((spell) => spell.key === 'paladin-righteous-fury')?.source, 'player-reported');
  assert.ok(!filtered.some((spell) => spell.key === 'paladin-holy-strike'));
  assert.equal(filtered.find((spell) => spell.key === 'paladin-redemption')?.rank, 1);
});

test('unreviewed and ambiguous builds do not silently receive a Holy policy', () => {
  const noBuild = trainingPrioritiesFor({ ...holyCharacter, specialization: null }, 'leveling', spells);
  assert.equal(noBuild.available, false);
  const hybrid = trainingPrioritiesFor({ ...holyCharacter, specialization: {
    ...holyCharacter.specialization!,
    branches: [{ name: 'Holy', spentPoints: 8, talents: [] }, { name: 'Retribution', spentPoints: 8, talents: [] }],
  } }, 'leveling', spells);
  assert.equal(hybrid.available, false);
  const warrior = trainingPrioritiesFor({ ...holyCharacter, class: 'Warrior' }, 'dungeons', spells);
  assert.equal(warrior.available, false);
  assert.deepEqual(coreTrainingTargets(warrior), new Map());
});

test('future unlocks are not suggested and Cleanse avoids redundant Purify suggestions', () => {
  const low = coreTrainingTargets(trainingPrioritiesFor({ ...holyCharacter, level: 11 }, 'dungeons', spells));
  assert.ok(!low.has('paladin-flash-of-light'));
  assert.ok(!low.has('paladin-redemption'));
  const high = coreTrainingTargets(trainingPrioritiesFor({ ...holyCharacter, level: 60 }, 'dungeons', spells));
  assert.ok(high.has('paladin-cleanse'));
  assert.ok(!high.has('paladin-purify'));
});

const priorityOf = (
  characterClass: string, race: string, branch: string, key: string, talents: string[] = [], goal: 'leveling' | 'dungeons' = 'leveling',
) => {
  const learned = talents.map((name) => ({ id: null, name, rank: 1, maxRank: 1 }));
  const character = {
    ...holyCharacter, class: characterClass, race, level: 60,
    specialization: { ...holyCharacter.specialization!, name: branch, branches: [{ name: branch, spentPoints: 16, talents: learned }] },
  };
  const plan = trainingPrioritiesFor(character, goal, spellCatalogFor(characterClass, race)!.spells);
  return plan.spells.find((spell) => spell.key === key)?.priority;
};

test('core spells follow how each branch fights in Forever', () => {
  for (const [characterClass, race, branch, key] of [
    ['Warrior', 'Human', 'Arms', 'warrior-whirlwind'],
    ['Warrior', 'Human', 'Protection', 'warrior-rend'],
    ['Warrior', 'Human', 'Protection', 'warrior-thunder-clap'],
    ['Paladin', 'Dwarf', 'Protection', 'paladin-holy-strike'],
    ['Hunter', 'Dwarf', 'Beast Mastery', 'hunter-aimed-shot'],
    ['Hunter', 'Dwarf', 'Survival', 'hunter-arcane-shot'],
    ['Hunter', 'Dwarf', 'Survival', 'hunter-aspect-of-the-beast'],
    ['Rogue', 'Human', 'Assassination', 'rogue-shank'],
    ['Rogue', 'Human', 'Combat', 'rogue-shank'],
    ['Rogue', 'Human', 'Subtlety', 'rogue-rupture'],
    ['Rogue', 'Human', 'Subtlety', 'rogue-garrote'],
    ['Shaman', 'Dwarf', 'Enhancement', 'shaman-lightning-bolt'],
    ['Shaman', 'Dwarf', 'Enhancement', 'shaman-windfury-totem'],
    ['Shaman', 'Dwarf', 'Elemental Combat', 'shaman-searing-totem'],
    ['Shaman', 'Dwarf', 'Elemental Combat', 'shaman-magma-totem'],
    ['Mage', 'Gnome', 'Arcane', 'mage-fire-blast'],
    ['Druid', 'Night Elf', 'Feral Combat', 'druid-faerie-fire'],
  ])
    for (const goal of ['leveling', 'dungeons'] as const)
      assert.equal(priorityOf(characterClass, race, branch, key, [], goal), 'core', `${branch} ${key} ${goal}`);
});

test('a spell that depends on a talent is core only once the talent is learned', () => {
  const slam = (...talents: string[]) => priorityOf('Warrior', 'Human', 'Arms', 'warrior-slam', talents);
  assert.equal(slam(), 'situational');
  assert.equal(slam('Improved Slam'), 'core');
  const searingPain = (branch: string, ...talents: string[]) =>
    priorityOf('Warlock', 'Gnome', branch, 'warlock-searing-pain', talents);
  assert.equal(searingPain('Demonology'), 'situational');
  assert.equal(searingPain('Demonology', 'Demonic Brand'), 'core');
  assert.equal(searingPain('Destruction', 'Demonic Brand'), 'situational');
});

test('the playstyle the player chose decides the branch, except for PvP', () => {
  const planned = (
    playstyle: string | null, goal: Goal = 'dungeons', extra: Partial<Character> = {},
  ) => {
    const character = { ...holyCharacter, ...extra };
    const { spells: known } = spellCatalogFor(character.class, character.race)!;
    return trainingPrioritiesFor(character, goal, known, playstyle);
  };
  const tank = planned('tank');
  assert.equal(tank.build, 'Protection');
  assert.ok(coreTrainingTargets(tank).has('paladin-righteous-fury'));
  assert.ok(!coreTrainingTargets(tank).has('paladin-flash-of-light'));
  assert.equal(planned('tank', 'leveling').build, 'Protection');
  assert.equal(planned('shockadin').build, 'Shockadin');
  for (const plan of [planned('tank', 'pvp'), planned(null), planned('unknown')])
    assert.equal(plan.build, 'Holy');
  assert.equal(planned('tank', 'dungeons', { specialization: null }).build, 'Protection');

  const points = (...spent: [string, number][]) => ({
    class: 'Warrior', race: 'Human',
    specialization: {
      ...holyCharacter.specialization!,
      branches: spent.map(([name, spentPoints]) => ({ name, spentPoints, talents: [] })),
    },
  });
  const damage = (...spent: [string, number][]) => planned('damage', 'dungeons', points(...spent)).build;
  assert.equal(damage(['Arms', 5], ['Fury', 20]), 'Fury');
  assert.equal(damage(['Arms', 3], ['Fury', 5], ['Protection', 20]), 'Fury');
  assert.equal(damage(['Protection', 20]), 'Arms');
});

test('a Survival hunter gets the spells of the playstyle the player chose', () => {
  const hunter = {
    ...holyCharacter, class: 'Hunter', level: 60,
    specialization: {
      ...holyCharacter.specialization!,
      branches: [{ name: 'Survival', spentPoints: 30, talents: [] }],
    },
  };
  const { spells: known } = spellCatalogFor('Hunter', 'Dwarf')!;
  const core = (playstyle: string | null) => {
    const plan = trainingPrioritiesFor(hunter, 'dungeons', known, playstyle);
    const targets = coreTrainingTargets(plan);
    return [plan.build, targets.has('hunter-raptor-strike'), targets.has('hunter-rapid-fire')];
  };
  assert.deepEqual(core('melee'), ['Survival', true, false]);
  assert.deepEqual(core('weaving'), ['Survival', true, false]);
  assert.deepEqual(core('ranged'), ['Marksmanship', false, true]);
});

test('a paladin whose talents deal Holy damage trains as a Shockadin for every goal', () => {
  const [holy] = holyCharacter.specialization!.branches;
  const talents = [{ id: null, name: 'Improved Seals', rank: 3, maxRank: 5 }];
  const shockadin = {
    ...holyCharacter,
    specialization: { ...holyCharacter.specialization!, branches: [{ ...holy, talents }] },
  };
  for (const goal of ['leveling', 'dungeons', 'pvp'] as const) {
    const plan = trainingPrioritiesFor(shockadin, goal, spells);
    assert.equal(plan.build, 'Shockadin');
    assert.ok(coreTrainingTargets(plan).has('paladin-holy-strike'));
    assert.ok(!coreTrainingTargets(plan).has('paladin-flash-of-light'));
  }
  assert.equal(trainingPrioritiesFor(shockadin, 'dungeons', spells, 'holy').build, 'Holy');
});

test('a hybrid paladin trains heals and attacks for every goal', () => {
  for (const goal of ['leveling', 'dungeons', 'raids'] as const) {
    const plan = trainingPrioritiesFor(holyCharacter, goal, spells, 'hybrid');
    const targets = coreTrainingTargets(plan);
    assert.equal(plan.build, 'Hybrid');
    for (const key of ['holy-light', 'flash-of-light', 'holy-strike', 'judgement', 'consecration'])
      assert.ok(targets.has(`paladin-${key}`), `${goal} ${key}`);
    assert.equal(targets.has('paladin-redemption'), goal !== 'leveling');
    assert.equal(targets.has('paladin-retribution-aura'), goal === 'leveling');
  }
  const [step] = computedSteps(holyCharacter, 'leveling', 'es', [], 'hybrid')
    .filter(({ id }) => id === 'training');
  assert.match(step.action.reason, /de Híbrido para tu nivel/);
});

test('damage paladins with Seal of Command use it instead of Seal of Righteousness', () => {
  const plan = (branch: string, ...names: string[]) => {
    const talents = names.map((name) => ({ id: null, name, rank: 1, maxRank: 1 }));
    const character = {
      ...holyCharacter,
      specialization: {
        ...holyCharacter.specialization!, branches: [{ name: branch, spentPoints: 31, talents }],
      },
    };
    const read = trainingPrioritiesFor(character, 'leveling', spells);
    return {
      build: read.build, talentSpells: read.talentSpells,
      righteousness: coreTrainingTargets(read).has('paladin-seal-of-righteousness'),
      step: computedSteps(character, 'leveling', 'es').find(({ id }) => id === 'training')!.action,
    };
  };
  const check = (read: ReturnType<typeof plan>, build: string, command: boolean) => {
    const advice = 'Usa Seal of Command en lugar de Seal of Righteousness.';
    assert.equal(read.build, build);
    assert.deepEqual(
      read.talentSpells,
      command ? [{ name: 'Seal of Command', replaces: 'Seal of Righteousness' }] : [],
    );
    assert.equal(read.righteousness, !command);
    assert.equal(read.step.nextStep.includes(advice), command);
    assert.equal(read.step.groups![0].entries[0].name === 'Seal of Command', command);
  };
  check(plan('Holy', 'Improved Seals', 'Seal of Command'), 'Shockadin', true);
  check(plan('Holy', 'Improved Seals'), 'Shockadin', false);
  check(plan('Holy', 'Seal of Command', 'Oath of Light'), 'Hybrid', true);
  check(plan('Retribution', 'Seal of Command'), 'Retribution', true);
  check(plan('Retribution', 'Seal of Command', 'Unsealed Wrath'), 'Retribution', false);
});

test('smite priests and fire warlocks train their own damage spells', () => {
  const plan = (className: string, race: string, branch: string, names: string[], level = 60) => {
    const talents = names.map((name) => ({ id: null, name, rank: 1, maxRank: 5 }));
    const character = {
      ...holyCharacter, class: className, race, level,
      specialization: {
        ...holyCharacter.specialization!, branches: [{ name: branch, spentPoints: 30, talents }],
      },
    };
    const read = trainingPrioritiesFor(character, 'leveling', spellCatalogFor(className, race)!.spells);
    return { build: read.build, core: [...coreTrainingTargets(read).keys()] };
  };
  const smite = plan('Priest', 'Human', 'Discipline', ['Power in Light']);
  assert.equal(smite.build, 'Smite');
  assert.ok(smite.core.includes('priest-smite') && smite.core.includes('priest-holy-fire'));
  assert.ok(!smite.core.includes('priest-greater-heal'));
  const demonology = plan('Warlock', 'Gnome', 'Demonology', ['Demonic Brand', 'Improved Imp']);
  assert.equal(demonology.build, 'Fire');
  assert.ok(demonology.core.includes('warlock-searing-pain'));
  assert.ok(!demonology.core.includes('warlock-shadow-bolt'));
  const destruction = plan('Warlock', 'Gnome', 'Destruction', ['Incinerate']);
  assert.equal(destruction.build, 'Fire');
  assert.ok(!destruction.core.includes('warlock-searing-pain'));
  assert.ok(plan('Warlock', 'Gnome', 'Affliction', []).core.includes('warlock-shadow-bolt'));
});

test('every playstyle leads to reference spells', () => {
  for (const [name, { builds }] of Object.entries(TRAINING_POLICIES))
    for (const { id, branches, trainsAs = branches } of playstylesFor(name))
      assert.ok(trainsAs.some((branch) => branch in builds), `${name} ${id}`);
});
