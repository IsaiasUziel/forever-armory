import assert from 'node:assert/strict';
import test from 'node:test';
import { mayHelp } from '../shared/item-effects';
import { playstylesFor } from '../shared/playstyles';

const helps = (effect: string, characterClass: string, id: string, slot = 'FINGER_1') =>
  mayHelp([effect], playstylesFor(characterClass).find((style) => style.id === id)!, slot);

const ROLES = [
  ['Warrior', 'damage'],
  ['Warrior', 'tank'],
  ['Hunter', 'ranged'],
  ['Shaman', 'elemental'],
  ['Paladin', 'holy'],
] as const;

test('effects that change no fight help no one', () => {
  for (const effect of [
    'Equip: Increases movement speed slightly.',
    'Equip: Run speed increased slightly.',
    'Equip: Increases your effective stealth level by 1.',
    'Equip: Mining skill +2 points.',
    'Equip: Breathing underwater 50% longer.',
    'Equip: Reduce damage from falls.',
    'Equip: Reduces your chance of being hit by Fear effects by 2%.',
    'Use: Open a difficult lock.',
  ])
    for (const [characterClass, id] of ROLES)
      assert.equal(helps(effect, characterClass, id), false, `${effect} ${characterClass}`);
});

test('control, freedom from control, travel and threat reductions help no one', () => {
  for (const effect of [
    'Use: Stuns the target for 5 sec.',
    'Chance on hit: Stuns target for 3 seconds.',
    'Chance on Hit: Reduces movement speed of target by 50% for 10 seconds.',
    'Use: Transforms all enemies within 10 yards into beetles, reducing their movement speed by 40%.',
    'Use: Remove 1 bleed effect and breathe underwater for 30 sec.',
    'Use: Dispels all fear effects.',
    'Use: Negates the next knockback effect received within 10 seconds.',
    'Use: Teleport you safely to Gadgetzan.',
    'Use: Find the closest treasure chest nearby.',
    'Use: EXP gained from killing Undead increased by 10%.',
    'Equip: Decreases your threat by 2%.',
    'Equip: All threats generated are reduced by 4%.',
  ])
    for (const [characterClass, id] of ROLES)
      assert.equal(helps(effect, characterClass, id, 'MAIN_HAND'), false, `${effect} ${characterClass}`);
});

test('control that comes with a gain in a fight still counts', () => {
  for (const effect of [
    'Chance on Hit: Shoots an ice arrow at the target, dealing 40 to 60 frost damage and reducing movement speed by 50% for 5 seconds.',
    'Chance on hit: Stuns the target and increases your attack speed by 20%.',
    'Chance on Hit: Decreases armor by 300 for 20 seconds.',
  ])
    assert.equal(helps(effect, 'Warrior', 'damage', 'MAIN_HAND'), true, effect);
});

test('effects that nobody has read may help everyone', () => {
  for (const effect of [
    'Use: Summons a tracker dog to fight for you. Lasts 3 minutes.',
    'Use: Attacks enemies with the power of wind, fire, lightning, and everything else!',
  ])
    for (const [characterClass, id] of ROLES)
      assert.equal(helps(effect, characterClass, id), true, `${effect} ${characterClass}`);
});

test('a strike on hit helps only with a weapon the character attacks with', () => {
  const effect = 'Chance on hit: Blasts a target for 42 Fire damage.';
  assert.equal(helps(effect, 'Rogue', 'damage', 'MAIN_HAND'), true);
  assert.equal(helps(effect, 'Mage', 'arcane', 'MAIN_HAND'), false);
  assert.equal(helps(effect, 'Hunter', 'ranged', 'MAIN_HAND'), false);
  assert.equal(helps(effect, 'Hunter', 'melee', 'MAIN_HAND'), true);
  assert.equal(helps(effect, 'Hunter', 'ranged', 'RANGED'), true);
});

test('effects that only protect count for tanks', () => {
  for (const effect of [
    'Use: Absorbs 500 physical damage. Lasts 15 sec.',
    'Equip: Deals 5 damage to attackers.',
    'Equip: When struck in combat has a 1% chance of raising a shield.',
    'Use: Increases max health by 620 for 15 seconds.',
    'Use: Increases your chance to dodge by 20% for 20 seconds.',
    'Use: Increases the target\'s attack interval by 20% for 15 seconds.',
    'Equip: Decreases the Attack Power of the target enemy by 60 for 30 seconds.',
    'Equip: All threat generated is increased by 2%.',
  ]) {
    assert.equal(helps(effect, 'Warrior', 'tank'), true, effect);
    assert.equal(helps(effect, 'Warrior', 'damage'), false, effect);
    assert.equal(helps(effect, 'Shaman', 'elemental'), false, effect);
  }
});

test('mana, healing, spell and attack effects count for the roles that use them', () => {
  const mana = 'Use: Restores 200 mana.';
  assert.equal(helps(mana, 'Rogue', 'damage'), false);
  assert.equal(helps(mana, 'Paladin', 'holy'), true);

  const trade = 'Use: Convert 59 to 99 HP to mana every 1 second for 10 seconds.';
  assert.equal(helps(trade, 'Rogue', 'damage'), false);
  assert.equal(helps(trade, 'Shaman', 'elemental'), true);

  const mend = 'Use: Restores 500 health to your nearest ally.';
  assert.equal(helps(mend, 'Paladin', 'holy'), true);
  assert.equal(helps(mend, 'Hunter', 'ranged'), false);

  const healing = 'Equip: Your healing spells have a chance to heal for 20 more.';
  assert.equal(helps(healing, 'Paladin', 'holy'), true);
  assert.equal(helps(healing, 'Shaman', 'elemental'), false);

  const spells = 'Equip: Your harmful spells have a chance to deal 30 Shadow damage.';
  assert.equal(helps(spells, 'Shaman', 'elemental'), true);
  assert.equal(helps(spells, 'Warrior', 'damage'), false);

  const attacks = 'Equip: +78 Attack Power against Undead.';
  assert.equal(helps(attacks, 'Warrior', 'damage'), true);
  assert.equal(helps(attacks, 'Hunter', 'ranged'), true);
  assert.equal(helps(attacks, 'Shaman', 'elemental'), false);

  const skill = 'Equip: Dagger skill increased by 1.';
  assert.equal(helps(skill, 'Rogue', 'damage'), true);
  assert.equal(helps(skill, 'Shaman', 'elemental'), false);
});

test('one effect that may help is enough, and no effects help nothing', () => {
  const [elemental] = playstylesFor('Shaman').filter(({ id }) => id === 'elemental');
  const speed = 'Equip: Increases movement speed slightly.';
  assert.equal(mayHelp([speed, 'Use: Summons a wolf to fight for you.'], elemental, 'FEET'), true);
  assert.equal(mayHelp([speed], elemental, 'FEET'), false);
  assert.equal(mayHelp(undefined, elemental, 'FEET'), false);
});
