import assert from 'node:assert/strict';
import test from 'node:test';
import { rate, type LootItem } from '../shared/dungeon-loot';
import { playstyleAt, playstylesFor } from '../shared/playstyles';
import { statCaps } from '../shared/stat-caps';
import type { Character, EquipmentItem } from '../shared/types';
import { mainGains } from '../src/components/GearStats';

const worn = (slot: string, stats: string[], details?: Partial<EquipmentItem['details']>) =>
  ({
    id: 1, slot, name: `${slot} item`, quality: 'RARE', stats, enchantments: [],
    ...(details
      ? { details: { lines: stats.map((text) => ({ text })), spells: [], ...details } }
      : {}),
  }) as unknown as EquipmentItem;
const hero = (
  characterClass: string, equipment: EquipmentItem[], talents: string[] = [], level = 60,
): Character =>
  ({
    class: characterClass, level, equipment,
    specialization: {
      branches: [{
        name: 'Branch', spentPoints: talents.length,
        talents: talents.map((description) => ({ name: 'Talent', rank: 1, maxRank: 1, description })),
      }],
    },
  }) as unknown as Character;
const style = (characterClass: string, id: string) =>
  playstylesFor(characterClass).find((entry) => entry.id === id)!;
const countedHit = (character: Character, id: string, hit = 20) =>
  statCaps(character, style(character.class, id))({ hit }, new Set()).stats.hit;
const helm = (stats: LootItem['stats']): LootItem => ({
  name: 'Helm', quality: 'RARE', itemLevel: 60, requiredLevel: 55, slot: 'Head', type: 'Cloth',
  icon: 'x.jpg', stats, details: {},
});

test('hit counts up to 8% for attacks and 17% for spells', () => {
  const at = (hit: number) => [worn('CHEST', [`+${hit} Hit`])];
  assert.equal(countedHit(hero('Hunter', at(60)), 'ranged'), 20);
  assert.equal(countedHit(hero('Hunter', at(70)), 'ranged'), 10);
  assert.equal(countedHit(hero('Hunter', at(80)), 'ranged'), 0);
  assert.equal(countedHit(hero('Mage', at(80)), 'frost'), 20);
  assert.equal(countedHit(hero('Mage', at(160)), 'frost'), 10);
  assert.equal(countedHit(hero('Paladin', at(80)), 'retribution'), 0);
});

test('with two weapons hit past the cap still helps the automatic attacks a little', () => {
  const offHand = (hit: number) => [
    worn('CHEST', [`+${hit} Hit`]), worn('OFF_HAND', [], { dps: '(40 damage per second)' }),
  ];
  assert.equal(countedHit(hero('Rogue', offHand(80)), 'damage'), 6);
  assert.equal(countedHit(hero('Rogue', offHand(270)), 'damage'), 0);
  assert.equal(countedHit(hero('Hunter', offHand(80)), 'ranged'), 0);
});

test('hit talents count before gear, and only for the spells they name', () => {
  const chest = (hit: number) => [worn('CHEST', [`+${hit} Hit`])];
  const surefooted = 'Increases your hit chance by 3% and reduces slowing effects by 30%.';
  assert.equal(countedHit(hero('Hunter', chest(50), [surefooted]), 'ranged'), 0);
  const allSpells = 'Improves your chance to hit with all spells by 6%.';
  assert.equal(countedHit(hero('Mage', chest(110), [allSpells]), 'fire'), 0);
  const shadow = 'Improves your chance to hit with Shadow spells by 5%.';
  assert.equal(countedHit(hero('Priest', chest(120), [shadow]), 'shadow'), 0);
  assert.equal(countedHit(hero('Mage', chest(120), [shadow]), 'fire'), 20);
  assert.equal(countedHit(hero('Shaman', chest(60), [allSpells]), 'enhancement'), 20);
  const offHand = 'Increases your chance to hit with off-hand attacks by 10%.';
  assert.equal(countedHit(hero('Warrior', chest(60), [offHand]), 'damage'), 20);
});

test('defense counts half once raid bosses cannot crit the tank', () => {
  const counted = (defense: number, talents: string[] = []) =>
    statCaps(
      hero('Warrior', [worn('CHEST', [`+${defense} Defense`])], talents), style('Warrior', 'tank'),
    )({ defense: 10 }, new Set()).stats.defense;
  assert.equal(counted(100), 10);
  assert.equal(counted(140), 5);
  assert.equal(counted(120, ['Increases your Defense Skill by 20.']), 5);
});

test('expertise counts until a boss stops dodging, and half against its parries for tanks', () => {
  const counted = (id: string, expertise: number, talents: string[] = []) =>
    statCaps(
      hero('Warrior', [worn('CHEST', [`+${expertise} Expertise`])], talents), style('Warrior', id),
    )({ expertise: 10 }, new Set()).stats.expertise;
  assert.equal(counted('damage', 55), 10);
  assert.equal(counted('damage', 60), 5);
  assert.equal(counted('damage', 65), 0);
  const talent = 'Reduces the chance for your attacks to be Dodged or Parried by 2%.';
  assert.equal(counted('damage', 45, [talent]), 0);
  assert.equal(counted('tank', 65), 5);
  assert.equal(counted('tank', 165), 0);
});

test('a hit piece stops being an upgrade once the rest of the gear reaches the cap', () => {
  const rating = (hit: number) =>
    rate(
      { item: 9, bosses: [] }, helm({ hit: 20, agility: 5 }),
      hero('Hunter', [worn('HEAD', ['+15 Agility']), worn('CHEST', [`+${hit} Hit`])]),
      style('Hunter', 'ranged'),
    );
  assert.equal(rating(10).verdict, 'better');
  assert.deepEqual(rating(10).capped, []);
  assert.equal(rating(80).verdict, 'worse');
  assert.deepEqual(rating(80).capped, ['hit']);
  assert.deepEqual(rating(80).changes, [{ key: 'hit', value: 20 }, { key: 'agility', value: -10 }]);
});

test('hit on the piece being replaced does not count against the new one', () => {
  const { gain, capped } = rate(
    { item: 9, bosses: [] }, helm({ hit: 20 }),
    hero('Hunter', [worn('HEAD', ['+10 Hit']), worn('CHEST', ['+60 Hit'])]),
    style('Hunter', 'ranged'),
  );
  assert.deepEqual(capped, []);
  assert.ok(Math.abs(gain - 13) < 1e-9);
});

test('hit is worth more from level 40 up to level 60', () => {
  const hitAt = (characterClass: string, id: string, level: number) =>
    Math.round(playstyleAt(style(characterClass, id), level).value.hit! * 100) / 100;
  assert.deepEqual(
    [26, 40, 50, 60].map((level) => hitAt('Shaman', 'enhancement', level)), [1.1, 1.1, 2.3, 3.5],
  );
  assert.equal(hitAt('Rogue', 'damage', 60), 2.5);
  assert.equal(hitAt('Mage', 'frost', 60), 1.2);
  for (const [characterClass, id] of [['Druid', 'cat'], ['Druid', 'bear'], ['Priest', 'smite']])
    assert.equal(hitAt(characterClass, id, 60), style(characterClass, id).value.hit);
});

test('ranged hit grows with hit, and healers still ignore both', () => {
  const { hit, rangedHit } = playstyleAt(style('Hunter', 'weaving'), 60).value;
  assert.ok(Math.abs(hit! - 1.4) < 1e-9);
  assert.ok(Math.abs(rangedHit! - 0.7) < 1e-9);
  assert.equal(playstyleAt(style('Priest', 'healer'), 60).value.hit, undefined);
});

test('expertise and haste grow at the pace of hit', () => {
  const shareOfMax = (stat: 'hit' | 'expertise' | 'haste') =>
    playstyleAt(style('Rogue', 'damage'), 40).value[stat]! /
    playstyleAt(style('Rogue', 'damage'), 60).value[stat]!;
  assert.ok(Math.abs(shareOfMax('expertise') - shareOfMax('hit')) < 1e-9);
  assert.ok(Math.abs(shareOfMax('haste') - shareOfMax('hit')) < 1e-9);
});

test('the same hit piece beats strength at level 60 but not at level 40', () => {
  const verdict = (level: number) =>
    rate(
      { item: 9, bosses: [] }, helm({ hit: 10 }),
      hero('Shaman', [worn('HEAD', ['+20 Strength'])], [], level), style('Shaman', 'enhancement'),
    ).verdict;
  assert.equal(verdict(40), 'worse');
  assert.equal(verdict(60), 'better');
});

test('the short line shows hit while it still helps and hides it once it does nothing', () => {
  const shown = (hit: number, twoWeapons: boolean) => {
    const rogue = hero('Rogue', [
      worn('WRIST', []),
      worn('CHEST', [`+${hit} Hit`]),
      ...(twoWeapons ? [worn('OFF_HAND', [], { dps: '(40 damage per second)' })] : []),
    ]);
    const damage = style('Rogue', 'damage');
    const bracers = { ...helm({ hit: 15, agility: 4, armor: 15 }), slot: 'Wrist' };
    const rating = rate({ item: 9, bosses: [] }, bracers, rogue, damage);
    return mainGains(rating, playstyleAt(damage, 60)).map(({ key, value }) => `${value} ${key}`);
  };
  assert.deepEqual(shown(0, true), ['15 hit', '4 agility']);
  assert.deepEqual(shown(100, true), ['15 hit', '4 agility']);
  assert.deepEqual(shown(100, false), ['4 agility', '15 armor']);
  assert.deepEqual(shown(270, true), ['4 agility', '15 armor']);
});
