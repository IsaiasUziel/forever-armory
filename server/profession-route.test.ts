import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LEATHERWORKING_MAX_SKILL,
  planLeatherworking,
  type PlannedReagent,
} from '../shared/profession-route';
import { PROFESSION_RANKS, rankLesson } from '../shared/profession-ranks';

function reagent(
  plan: ReturnType<typeof planLeatherworking>,
  name: string,
): PlannedReagent {
  const found = plan.reagents.find((entry) => entry.name === name);
  assert.ok(found, `Missing reagent: ${name}`);
  return found;
}

test('full Leatherworking route matches the reference craft counts', () => {
  const plan = planLeatherworking(1);

  assert.deepEqual(
    plan.steps.map((step) => step.recipe),
    [
      'Light Armor Kit',
      'Cured Light Hide',
      'Embossed Leather Gloves',
      'Fine Leather Belt',
      'Light Leather Pants',
      'Nimble Leather Gloves',
      'Dark Leather Belt',
      'Cured Heavy Hide',
      'Heavy Armor Kit',
    ],
  );
  assert.deepEqual(
    plan.steps.map((step) => step.expectedCrafts),
    [56, 8, 33, 28, 29, 5, 12, 29, 6],
  );
  assert.deepEqual(
    plan.steps.map((step) => step.minCrafts),
    [50, 7, 30, 22, 22, 5, 10, 14, 5],
  );
  assert.deepEqual(
    plan.steps.map((step) => step.maxCrafts),
    [61, 9, 37, 33, 36, 7, 15, 44, 7],
  );
  assert.equal(plan.steps[0].startSkill, 1);
  assert.equal(plan.steps[plan.steps.length - 1].endSkill, 150);

  assert.equal(reagent(plan, 'Light Leather').quantity, 685);
  assert.equal(reagent(plan, 'Light Hide').quantity, 37);
  assert.equal(reagent(plan, 'Salt').quantity, 136);
  assert.equal(reagent(plan, 'Coarse Thread').quantity, 146);
  assert.equal(reagent(plan, 'Fine Thread').quantity, 64);
  assert.equal(reagent(plan, 'Medium Leather').quantity, 30);
  assert.equal(reagent(plan, 'Medium Hide').quantity, 12);
  assert.equal(reagent(plan, 'Heavy Hide').quantity, 29);
  assert.equal(reagent(plan, 'Heavy Leather').quantity, 30);
  assert.equal(reagent(plan, 'Gray Dye').quantity, 12);
  assert.equal(reagent(plan, 'Elixir of Minor Agility').quantity, 5);

  assert.equal(plan.vendorCopper, 18860);
  assert.equal(plan.marketCopper, 2500);
  assert.equal(plan.totalCopper, 21360);
});

test('partial route from 23 clips the first band and reports fewer crafts', () => {
  const full = planLeatherworking(1);
  const plan = planLeatherworking(23);

  assert.equal(plan.steps.length, full.steps.length);
  assert.deepEqual(
    {
      startSkill: plan.steps[0].startSkill,
      endSkill: plan.steps[0].endSkill,
      recipe: plan.steps[0].recipe,
      minCrafts: plan.steps[0].minCrafts,
      expectedCrafts: plan.steps[0].expectedCrafts,
      maxCrafts: plan.steps[0].maxCrafts,
    },
    {
      startSkill: 23,
      endSkill: 48,
      recipe: 'Light Armor Kit',
      minCrafts: 27,
      expectedCrafts: 30,
      maxCrafts: 32,
    },
  );
  assert.ok(plan.steps.every((step) => step.startSkill >= 23));

  const fullCrafts = full.steps.reduce(
    (sum, step) => sum + step.expectedCrafts,
    0,
  );
  const remainingCrafts = plan.steps.reduce(
    (sum, step) => sum + step.expectedCrafts,
    0,
  );
  assert.ok(remainingCrafts < fullCrafts);
  assert.equal(reagent(plan, 'Light Leather').quantity, 659);
  assert.equal(plan.vendorCopper, 18860);
  assert.equal(plan.totalCopper, 21360);
});

test('a fromSkill inside a band clips it instead of dropping or duplicating it', () => {
  const plan = planLeatherworking(90, 103);

  assert.equal(plan.steps.length, 1);
  assert.deepEqual(
    {
      startSkill: plan.steps[0].startSkill,
      endSkill: plan.steps[0].endSkill,
      recipe: plan.steps[0].recipe,
      minCrafts: plan.steps[0].minCrafts,
      expectedCrafts: plan.steps[0].expectedCrafts,
      maxCrafts: plan.steps[0].maxCrafts,
    },
    {
      startSkill: 90,
      endSkill: 103,
      recipe: 'Fine Leather Belt',
      minCrafts: 15,
      expectedCrafts: 19,
      maxCrafts: 23,
    },
  );
  assert.equal(reagent(plan, 'Light Leather').quantity, 114);
  assert.equal(reagent(plan, 'Coarse Thread').quantity, 38);
  assert.equal(plan.vendorCopper, 380);
  assert.equal(plan.totalCopper, 380);
});

test('derived reagents are expanded into base materials', () => {
  const plan = planLeatherworking(1);
  const names = plan.reagents.map((entry) => entry.name);

  assert.ok(!names.includes('Cured Light Hide'));
  assert.ok(!names.includes('Cured Medium Hide'));
  assert.ok(!names.includes('Fine Leather Belt'));
  assert.ok(names.includes('Light Hide'));
  assert.ok(names.includes('Medium Hide'));
  assert.ok(names.includes('Salt'));
  assert.ok(names.includes('Light Leather'));
  assert.ok(names.includes('Coarse Thread'));
});

test('vendor and market totals only count priced reagents', () => {
  const plan = planLeatherworking(48, 55);

  assert.equal(plan.steps.length, 1);
  assert.equal(plan.steps[0].recipe, 'Cured Light Hide');
  assert.equal(plan.steps[0].startSkill, 48);
  assert.equal(plan.steps[0].endSkill, 55);
  assert.equal(plan.steps[0].expectedCrafts, 8);

  const hide = reagent(plan, 'Light Hide');
  assert.equal(hide.quantity, 8);
  assert.equal(hide.source, 'farm');
  assert.equal(hide.unitPriceCopper, null);
  assert.equal(hide.costCopper, null);

  const salt = reagent(plan, 'Salt');
  assert.equal(salt.quantity, 8);
  assert.equal(salt.source, 'vendor');
  assert.equal(salt.unitPriceCopper, 50);
  assert.equal(salt.costCopper, 400);

  assert.equal(plan.vendorCopper, 400);
  assert.equal(plan.marketCopper, 0);
  assert.equal(plan.totalCopper, 400);
});

test('an empty or inverted range returns no steps without throwing', () => {
  for (const plan of [
    planLeatherworking(80, 80),
    planLeatherworking(120, 40),
    planLeatherworking(150),
  ]) {
    assert.deepEqual(plan.steps, []);
    assert.deepEqual(plan.reagents, []);
    assert.equal(plan.vendorCopper, 0);
    assert.equal(plan.marketCopper, 0);
    assert.equal(plan.totalCopper, 0);
  }
});

test('gates report only tiers still ahead of the current skill', () => {
  const early = planLeatherworking(23);
  assert.deepEqual(
    early.gates.map((gate) => gate.tier),
    ['Journeyman', 'Expert', 'Artisan'],
  );
  assert.ok(early.gates.every((gate) => gate.requiredSkill > 23));

  const expert = early.gates.find((gate) => gate.tier === 'Expert');
  assert.ok(expert);
  assert.equal(expert.requiredLevel, 20);
  assert.equal(rankLesson('Leatherworking', 'Expert', 'Alliance').teacher?.name, 'Telonis');

  const late = planLeatherworking(150);
  assert.deepEqual(
    late.gates.map((gate) => gate.tier),
    ['Artisan'],
  );
  assert.ok(
    PROFESSION_RANKS.every((gate) => gate.cap >= gate.requiredSkill),
  );
});

test('a capped character still sees the trainer they need next', () => {
  const capped = planLeatherworking(75, LEATHERWORKING_MAX_SKILL, 75);
  assert.deepEqual(
    capped.gates.map((gate) => gate.tier),
    ['Journeyman', 'Expert', 'Artisan'],
  );

  const expertCap = planLeatherworking(150, LEATHERWORKING_MAX_SKILL, 150);
  assert.deepEqual(
    expertCap.gates.map((gate) => gate.tier),
    ['Expert', 'Artisan'],
  );

  const maxed = planLeatherworking(150, LEATHERWORKING_MAX_SKILL, 300);
  assert.deepEqual(maxed.gates, []);
});
