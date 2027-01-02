import assert from 'node:assert/strict';
import test from 'node:test';
import { effectStats, isOnlyStats } from '../shared/item-stats';
import { playstylesFor, worth } from '../shared/playstyles';

const read = (text: string) => effectStats(`Equip: ${text}`);
const always = (text: string) => {
  const { steady, extra } = read(text);
  assert.deepEqual(extra, {}, text);
  return steady;
};

test('reads stats that always count, in the words of the game and of the catalog', () => {
  const byText: [string, object][] = [
    ['+11 Attack Power.', { attackPower: 11 }],
    ['+19 ranged attack strength.', { rangedAttackPower: 19 }],
    [
      'Improves your chance to get a Critical Strike with Melee and Ranged attacks by 1.0%.',
      { attackCrit: 14 },
    ],
    [
      'Increases the critical strike chance of your melee and ranged attacks by 1.0%.',
      { attackCrit: 14 },
    ],
    ['Improves your chance to get a Critical Strike with Spells by 1.0%.', { spellCrit: 14 }],
    ['Improves your chance to hit with ranged weapons by 1.0%.', { rangedHit: 10 }],
    ['Increases your chance of hitting a target by 1.2%.', { hit: 12 }],
    [
      'Increases the damage done by Frost spells and effects to a maximum of 56.',
      { frostDamage: 56 },
    ],
    [
      'Increases healing done by spells and magical effects by up to 27 and damage by up to 8.',
      { healing: 27, spellDamage: 8 },
    ],
    ['Increases the chance of you blocking attacks with your shield by 1%.', { block: 5 }],
    ['Increases the Block value of your shield by 12 points.', { blockValue: 12 }],
    ['Increases your haste by 1.5%.', { haste: 15 }],
    ['Reduces the chance of your attacks being dodged or parried by 1.1%.', { expertise: 11 }],
    ['Reduces the chance for your attacks to be dodged or parried by 2%.', { expertise: 20 }],
  ];
  for (const [text, stats] of byText) assert.deepEqual(always(text), stats, text);
});

test('splits a stat that grows in some places into its steady part and its extra', () => {
  assert.deepEqual(read('+14 Attack Power. This effect is tripled in Forest and Grassland areas.'), {
    steady: { attackPower: 14 }, extra: { attackPower: 28 },
  });
  assert.deepEqual(
    read('Attack power increased by 12. When the target is undead, this bonus is doubled.'),
    { steady: { attackPower: 12 }, extra: { attackPower: 12 } },
  );
  assert.deepEqual(
    read('Increases spell damage and healing by up to 18. Grants an additional 9 spell damage against Demons.'),
    { steady: { spellDamage: 18, healing: 18 }, extra: { spellDamage: 9 } },
  );
});

test('a stat that counts only sometimes is never steady', () => {
  const byText: [string, object][] = [
    ['Attack power against undead increased by 15.', { attackPower: 15 }],
    [
      '+78 Attack Power against Undead.  Allows the acquisition of Scourgestones on behalf of the Argent Dawn.',
      { attackPower: 78 },
    ],
    ['Increases the damage dealt to undead by all spells and effects by up to 21.', { spellDamage: 21 }],
    ['Restores 9 mana every 5 seconds while in haunted territory.', { mana5: 9 }],
    ['Strength increased by 10 while your bags are full.', { strength: 10 }],
  ];
  for (const [text, extra] of byText) assert.deepEqual(read(text), { steady: {}, extra }, text);
});

test('leaves alone every text it does not fully understand', () => {
  for (const effect of [
    'Equip: Strength increased by 50 for 10 seconds.',
    'Equip: Spirit increased by 5%.',
    'Use: Increases your attack speed by 50% for 30 seconds.(3 minute cooldown)',
    'Equip: Restores 9 mana per 5 sec to your Imp.',
    'Equip: Increases healing done by Flash of Light by up to 53.',
    'Equip: Increases damage and healing done by magical spells and effects of all party members within 30 yards by up to 33.',
    'Equip: Your attacks have a chance to increase attack power by 40.',
    'Use: Increases Attack Power by 55 for 15 seconds.',
    'Chance on hit: +11 Attack Power.',
  ])
    assert.deepEqual(effectStats(effect), { steady: {}, extra: null }, effect);
});

test('critical strikes of attacks are worth nothing to casters', () => {
  const value = (characterClass: string, id: string) =>
    worth(
      { attackCrit: 14 },
      playstylesFor(characterClass).find((style) => style.id === id)!,
      'TRINKET_1',
    );
  assert.ok(value('Rogue', 'damage') > 0);
  assert.ok(value('Hunter', 'ranged') > 0);
  assert.equal(value('Mage', 'arcane'), 0);
  assert.equal(value('Priest', 'healer'), 0);
});

test('expertise helps only those who strike in melee', () => {
  const value = (characterClass: string, id: string) =>
    worth(
      { expertise: 10 },
      playstylesFor(characterClass).find((style) => style.id === id)!,
      'HANDS',
    );
  for (const [characterClass, id] of [
    ['Rogue', 'damage'], ['Warrior', 'tank'], ['Druid', 'bear'], ['Hunter', 'melee'],
  ])
    assert.ok(value(characterClass, id) > 0, `${characterClass} ${id}`);
  for (const [characterClass, id] of [
    ['Mage', 'fire'], ['Priest', 'healer'], ['Paladin', 'holy'], ['Hunter', 'ranged'],
  ])
    assert.equal(value(characterClass, id), 0, `${characterClass} ${id}`);
});

test('tells a text that is only stats from one that says something more', () => {
  assert.equal(isOnlyStats('Equip: +11 Attack Power.'), true);
  assert.equal(isOnlyStats('Equip: Attack power against undead increased by 15.'), false);
  assert.equal(isOnlyStats('Use: Dig a grave.'), false);
});
