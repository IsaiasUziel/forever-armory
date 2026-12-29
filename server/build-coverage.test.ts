import assert from 'node:assert/strict';
import test from 'node:test';
import { heaviestArmor } from '../shared/armor';
import { POLICY_ES, policyReasonEs } from '../shared/training-policies.es';
import catalog from '../shared/spell-catalog.json';
import { spellCatalogFor } from '../shared/spell-catalog';
import { playstylesFor } from '../shared/playstyles';
import { guideSourcesFor } from '../shared/sources';
import { TRAINING_POLICIES } from '../shared/training-policies';
import { coreTrainingTargets, trainingPrioritiesFor } from '../shared/training-priorities';
import { trainersFor } from '../shared/trainers';
import type { CatalogSpell, Character, Goal } from '../shared/types';
import { buildGuideContext, guideSystemPrompt, normalizeGuide } from './guide';
import { holyCharacter } from './training-priorities.test';

const goals: Goal[] = ['leveling', 'raids', 'dungeons', 'pvp'];

// Blizzard's Forever playable races (2026-12-03).
const RACES: [race: string, faction: string, classes: string][] = [
  ['High Order Skyborne', 'Alliance', 'Warrior,Druid,Rogue,Hunter,Mage'],
  ['Windshaper Skyborne', 'Horde', 'Warrior,Druid,Rogue,Shaman,Hunter'],
  ['Human', 'Alliance', 'Warrior,Rogue,Priest,Warlock,Hunter,Paladin,Mage'],
  ['Orc', 'Horde', 'Warrior,Rogue,Shaman,Warlock,Hunter,Mage'],
  ['Dwarf', 'Alliance', 'Warrior,Shaman,Priest,Rogue,Hunter,Paladin'],
  ['Night Elf', 'Alliance', 'Warrior,Druid,Rogue,Priest,Hunter'],
  ['Undead', 'Horde', 'Warrior,Rogue,Priest,Warlock,Paladin,Mage'],
  ['Tauren', 'Horde', 'Warrior,Druid,Shaman,Hunter'],
  ['Gnome', 'Alliance', 'Warrior,Priest,Rogue,Warlock,Mage'],
  ['Troll', 'Horde', 'Warrior,Warlock,Rogue,Priest,Shaman,Hunter,Mage'],
];

// Blizzard's Forever talent trees (2026-12-03), named exactly as profiles return them.
const BUILDS: Record<string, string[]> = {
  Druid: ['Balance', 'Feral Combat', 'Restoration'],
  Hunter: ['Beast Mastery', 'Marksmanship', 'Survival'],
  Mage: ['Arcane', 'Fire', 'Frost'],
  Paladin: ['Holy', 'Protection', 'Retribution'],
  Priest: ['Discipline', 'Holy', 'Shadow Magic'],
  Rogue: ['Assassination', 'Combat', 'Subtlety'],
  Shaman: ['Elemental Combat', 'Enhancement', 'Restoration'],
  Warlock: ['Affliction', 'Demonology', 'Destruction'],
  Warrior: ['Arms', 'Fury', 'Protection'],
};

function make(className: string, race: string, faction: string, branch: string, level: number): Character {
  return {
    ...holyCharacter, class: className, race, faction, level,
    specialization: {
      name: branch, spentPoints: 5, totalPoints: 5, unspentPoints: 0, talents: [],
      branches: [{ name: branch, spentPoints: 5, talents: [] }],
    },
  };
}

test('every Forever talent tree has a policy and every policy key is a real spell', () => {
  for (const [className, branches] of Object.entries(BUILDS)) {
    const policy = TRAINING_POLICIES[className];
    const roles = playstylesFor(className).flatMap(({ trainsAs = [] }) => trainsAs);
    assert.deepEqual(
      Object.keys(policy.builds).sort(), [...new Set([...branches, ...roles])].sort(),
    );
    const entry = (catalog.classes as Record<string, { spells: { key: string }[] }>)[className.toLowerCase()];
    const known = new Set(entry.spells.map((spell) => spell.key.replace(`${className.toLowerCase()}-`, '')));
    const keys = [
      ...Object.keys(policy.core ?? {}), ...Object.keys(policy.situational ?? {}),
      ...(policy.firstRankOnly ?? []), ...Object.entries(policy.replacedBy ?? {}).flat(),
      ...Object.values(policy.builds).flatMap((build) => [
        ...Object.keys(build.core), ...Object.keys(build.defer ?? {}),
        ...goals.flatMap((goal) => Object.keys(build.goals[goal === 'raids' ? 'dungeons' : goal])),
      ]),
    ];
    assert.deepEqual([...new Set(keys)].filter((key) => !known.has(key)), [], className);
    for (const [name, build] of Object.entries(policy.builds))
      assert.deepEqual(
        Object.keys({ ...policy.core, ...build.core }).filter((key) => build.defer?.[key]), [],
        `${className} ${name} both prioritizes and defers a spell`,
      );
  }
});

test('every race, class, branch, goal, and level yields usable, level-legal suggestions', () => {
  for (const [race, faction, classes] of RACES)
    for (const className of classes.split(',')) {
      const spells = spellCatalogFor(className, race)!.spells;
      for (const branch of BUILDS[className])
        for (const level of [10, 20, 32, 45, 60]) {
          const character = make(className, race, faction, branch, level);
          for (const goal of goals) {
            const plan = trainingPrioritiesFor(character, goal, spells);
            const targets = coreTrainingTargets(plan);
            const label = `${race} ${branch} ${className} ${level} ${goal}`;
            assert.equal(plan.available, true, label);
            assert.equal(plan.build, branch);
            assert.ok(targets.size >= 2 && targets.size <= 60, `${label}: ${targets.size}`);
            for (const [key, rank] of targets)
              assert.ok(spells.find((s) => s.key === key)!.ranks.some((r) => r.rank === rank && r.level <= level), `${label} ${key}`);
          }
        }
    }
});

test('a character without one leading branch gets no build guidance at all', () => {
  const tie = make('Mage', 'Gnome', 'Alliance', 'Frost', 20);
  tie.specialization!.branches.push({ name: 'Fire', spentPoints: 5, talents: [] });
  const none = make('Mage', 'Gnome', 'Alliance', 'Frost', 20);
  none.specialization!.branches[0].spentPoints = 0;
  for (const character of [tie, none, { ...tie, specialization: null }, make('Mage', 'Gnome', 'Alliance', 'Chronomancy', 20), make('Bard', 'Gnome', 'Alliance', 'Frost', 20)]) {
    const plan = trainingPrioritiesFor(character, 'leveling', spellCatalogFor('Mage', 'Gnome')!.spells);
    assert.equal(plan.available, false);
    assert.deepEqual(plan.spells, []);
  }
});

test('racial tools follow the race, not the class', () => {
  const targets = (race: string, faction: string) => coreTrainingTargets(trainingPrioritiesFor(
    make('Priest', race, faction, 'Shadow Magic', 40), 'leveling', spellCatalogFor('Priest', race)!.spells));
  assert.ok(targets('Undead', 'Horde').has('priest-devouring-plague'));
  assert.ok(!targets('Dwarf', 'Alliance').has('priest-devouring-plague'));
  assert.ok(targets('Dwarf', 'Alliance').has('priest-desperate-prayer'));
});

test('trainers match faction, start at home, and cover the class and race pairs of Forever', () => {
  assert.equal(trainersFor({ class: 'Paladin', race: 'Dwarf', faction: 'Alliance' })[0].name, 'Brandur Ironhammer');
  assert.equal(trainersFor({ class: 'Paladin', race: 'Human', faction: 'Alliance' })[0].city, 'Stormwind');
  assert.equal(trainersFor({ class: 'Warrior', race: 'Undead', faction: 'Horde' })[0].city, 'Undercity');
  const cities = (characterClass: string, race: string, faction: string) =>
    trainersFor({ class: characterClass, race, faction }).map(({ city }) => city);
  assert.deepEqual(cities('Paladin', 'Undead', 'Horde'), ['Undercity', 'Thunder Bluff']);
  assert.deepEqual(cities('Shaman', 'Dwarf', 'Alliance'), ['Ironforge']);
  assert.deepEqual(cities('Druid', 'Windshaper Skyborne', 'Horde'), ['Valanaar', 'Thunder Bluff']);
  assert.ok(!cities('Druid', 'Tauren', 'Horde').includes('Valanaar'));
});

test('guide context and sources never leak another class', () => {
  const troll = make('Shaman', 'Troll', 'Horde', 'Enhancement', 30);
  const context = buildGuideContext({
    character: { region: 'us', name: 'A', surname: 'B' }, goal: 'leveling', spellRanks: [], location: '', budgetGold: null, question: '', language: 'en',
  }, troll);
  assert.ok(!/paladin|brandur|ironforge/i.test(JSON.stringify({ ...context, character: null })));
  assert.equal(context.referenceTrainers[0].city, 'Orgrimmar');
  assert.ok(!/paladin|holy|brandur|ironforge/i.test(guideSystemPrompt));
  assert.ok(guideSourcesFor(troll).some((source) => source.id === 'forever-shaman'));
});

test('invented or wrong-faction trainers are removed from a plan', () => {
  const raw = (trainer: string) => ({
    summary: 's', missingInformation: [],
    actions: [{ title: 't', category: 'training', priority: 'high', reason: 'r', nextStep: 'n', trainer, location: 'Ironforge', evidence: 'needs-verification', sourceIds: [] }],
  });
  const undead = { class: 'Paladin', race: 'Undead', faction: 'Horde' };
  const dwarf = { class: 'Paladin', race: 'Dwarf', faction: 'Alliance' };
  assert.equal(normalizeGuide(raw('Brandur Ironhammer'), 'm', undead).actions[0].trainer, null);
  assert.equal(normalizeGuide(raw('Brandur Ironhammer'), 'm', undead).actions[0].location, null);
  assert.equal(normalizeGuide(raw('Brandur Ironhammer (Ironforge)'), 'm', dwarf).actions[0].trainer, 'Brandur Ironhammer (Ironforge)');
  assert.equal(normalizeGuide(raw('Lady Nobody'), 'm', dwarf).actions[0].trainer, null);
  assert.equal(normalizeGuide(raw('Lady Nobody'), 'm', undead, 'I train with Lady Nobody').actions[0].trainer, 'Lady Nobody');
});

test('the AI only sees level-eligible spells as trainable and locked ranks as future unlocks', () => {
  const context = buildGuideContext({
    character: { region: 'us', name: 'Uzgar', surname: 'Ashhammer' }, goal: 'dungeons', spellRanks: [], location: '', budgetGold: null, question: '', language: 'en',
  }, make('Paladin', 'Dwarf', 'Alliance', 'Holy', 32));
  const { trainingPriorities, upcomingCoreRanks } = context.referenceEstimates;
  assert.equal(context.referenceEstimates.heaviestArmor, 'mail');
  assert.equal(heaviestArmor('Paladin', 40), 'plate');
  assert.equal(heaviestArmor('Bard', 40), null);
  assert.ok(!trainingPriorities.spells.some((spell) => spell.name === 'Cleanse'));
  assert.ok(trainingPriorities.spells.some((spell) => spell.name === 'Purify' && spell.priority === 'core'));
  assert.deepEqual(upcomingCoreRanks.find((rank) => rank.name === 'Flash of Light')?.unlocksAtLevel, 34);
  assert.ok(upcomingCoreRanks.every((rank) => rank.unlocksAtLevel > 32 && rank.unlocksAtLevel <= 38));
});

test('every spell says what it does, in both languages, for every branch, goal, and level', () => {
  for (const [className, branches] of Object.entries(BUILDS)) {
    const spells = catalog.classes[className.toLowerCase() as keyof typeof catalog.classes]
      .spells as unknown as CatalogSpell[];
    for (const branch of branches)
      for (const goal of goals)
        for (const level of [1, 10, 20, 30, 40, 50, 60])
          for (const { key, reason } of trainingPrioritiesFor(
            make(className, 'Human', 'Alliance', branch, level), goal, spells,
          ).spells) {
            assert.ok(reason, `${key} in ${branch}`);
            assert.notEqual(policyReasonEs(reason), reason, reason);
          }
  }
});

test('every training reason has a Spanish text', () => {
  for (const policy of Object.values(TRAINING_POLICIES)) {
    const tools = [
      policy.core, policy.situational,
      ...Object.values(policy.builds).flatMap((build) => [build.core, build.defer, ...Object.values(build.goals)]),
    ];
    for (const reason of tools.flatMap((entry) => Object.values(entry ?? {})))
      assert.ok(POLICY_ES[reason], reason);
  }
  const used = new Set(
    Object.values(TRAINING_POLICIES).flatMap((policy) => [
      policy.core, policy.situational,
      ...Object.values(policy.builds).flatMap((build) => [build.core, build.defer, ...Object.values(build.goals)]),
    ]).flatMap((entry) => Object.values(entry ?? {})),
  );
  for (const { builds } of Object.values(TRAINING_POLICIES))
    for (const { talentSpells = {} } of Object.values(builds))
      for (const { reason } of Object.values(talentSpells)) {
        assert.ok(POLICY_ES[reason], reason);
        used.add(reason);
      }
  assert.deepEqual(Object.keys(POLICY_ES).filter((reason) => !used.has(reason)), []);
  assert.match(policyReasonEs('Cleanse already does this at your level. Stop.'), /^Cleanse ya hace esto/);
  assert.equal(policyReasonEs('New line'), 'New line');
});
