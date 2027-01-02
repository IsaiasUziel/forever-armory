import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canUse,
  collectedDrops,
  collectionOf,
  dropSource,
  enemyLand,
  improvedSlots,
  LOOT_SLOTS,
  openSlots,
  rankDungeons,
  reviewDungeon,
  reviewLoot,
  slotSource,
  statsOf,
  wearCollected,
  type Dungeon,
  type LootCatalog,
  type LootItem,
} from '../shared/dungeon-loot';
import { STAT_KEYS, weaponSpeed, wornStats, type StatKey } from '../shared/item-stats';
import data from '../shared/loot-catalog.json';
import { BLIZZARD_ICONS, SPARE_ICONS } from '../shared/game-art';
import { lootEquipment } from '../shared/loot-equipment';
import { nextUpgrade } from '../shared/loot-outlook';
import type { ItemStats } from '../shared/item-stats';
import { likelyPlaystyle, plannedPlaystyle, playstylesFor, worth } from '../shared/playstyles';
import type { Character, EquipmentItem } from '../shared/types';
import { withWeaponPower } from '../shared/weapon-power';
import { renderToStaticMarkup } from 'react-dom/server';
import { ItemTooltipBody } from '../src/components/ItemTooltip';
import { readCollected, writeCollected } from '../src/lib/storage';
import { en } from '../src/locales/en';
import { es } from '../src/locales/es';

const catalog = data as unknown as LootCatalog;
const CLASSES = [
  'Warrior', 'Paladin', 'Hunter', 'Rogue', 'Priest', 'Shaman', 'Mage', 'Warlock', 'Druid',
];

const worn = (slot: string, stats: string[] = [], extra: Partial<EquipmentItem> = {}) =>
  ({ id: 1, slot, name: `${slot} item`, quality: 'UNCOMMON', stats, enchantments: [], ...extra }) as EquipmentItem;
const weapon = (slot: string, dps: number, twoHanded = false) =>
  worn(slot, [], {
    twoHanded,
    details: { lines: [], spells: [], dps: `(${dps} damage per second)` } as unknown as EquipmentItem['details'],
  });
const hero = (extra: Partial<Character> = {}) =>
  ({ class: 'Shaman', level: 20, equipment: [], specialization: null, ...extra }) as Character;
const piece = (extra: Partial<LootItem> = {}): LootItem => ({
  name: 'Piece', quality: 'RARE', itemLevel: 20, requiredLevel: 15, slot: 'Head', type: 'Cloth',
  icon: 'x.jpg', stats: { intellect: 5 }, details: {}, ...extra,
});
const style = (characterClass: string, id: string) =>
  playstylesFor(characterClass).find((entry) => entry.id === id)!;
const dungeon = (id: string, levels: [number, number], items: number[]): Dungeon => ({
  id, name: id, levels, drops: items.map((item) => ({ item, bosses: ['Boss'] })),
});
const review = (item: LootItem, character: Character, id: string) => {
  const { suited, others } = reviewDungeon(
    dungeon('test', [15, 25], [900]), { 900: item }, character, style(character.class, id),
  );
  return [...suited, ...others][0];
};

test('worn stats come from the lines of the game', () => {
  const item = worn('CHEST', [], {
    details: {
      lines: ['+2 Intellect', '+14 Spell Power', '+1,020 Bonus Armor', '+3 Mana Regeneration per 5 sec']
        .map((text) => ({ text })),
      spells: [],
      armor: '1,038 Armor',
    } as unknown as EquipmentItem['details'],
  });
  assert.deepEqual(wornStats(item), {
    intellect: 2, spellDamage: 14, healing: 14, armor: 2058, mana5: 3,
  });
});

test('an empty slot is filled and a worn piece is compared by playstyle', () => {
  assert.equal(review(piece(), hero(), 'elemental').verdict, 'empty');

  const strength = hero({ equipment: [worn('HEAD', ['+10 Strength'])] });
  assert.equal(review(piece(), strength, 'elemental').verdict, 'better');
  const enhancement = review(piece(), strength, 'enhancement');
  assert.equal(enhancement.verdict, 'worse');
  assert.deepEqual(enhancement.changes, [
    { key: 'intellect', value: 5 }, { key: 'strength', value: -10 },
  ]);
});

test('more stamina alone is not an upgrade unless the role is to tank', () => {
  const stamina = piece({ stats: { stamina: 20, armor: 50 } });
  const shaman = hero({ equipment: [worn('HEAD', ['+1 Stamina'])] });
  assert.equal(review(stamina, shaman, 'elemental').verdict, 'sturdier');
  const warrior = hero({ class: 'Warrior', equipment: shaman.equipment });
  assert.equal(review(stamina, warrior, 'tank').verdict, 'better');
});

test('a piece whose bonuses change with each drop is left for the player to compare', () => {
  const equipment = [worn('HEAD', ['+10 Intellect'])];
  const helm = piece({ stats: { armor: 30 } });
  assert.equal(review(helm, hero({ equipment }), 'elemental').verdict, 'check');
});

test('a worn piece with an effect is compared unless that effect may help', () => {
  const helm = piece({ stats: { intellect: 1 } });
  const wearing = (text: string) =>
    hero({
      equipment: [
        worn('HEAD', [], {
          details: { lines: [{ text: '+20 Intellect' }], requirements: [], spells: [text] },
        }),
      ],
    });
  const stealth = wearing('Equip: Increases your effective stealth level by 1.');
  assert.equal(review(helm, stealth, 'elemental').verdict, 'worse');
  const stun = wearing('Use: Summons a wolf to fight for you.');
  assert.equal(review(helm, stun, 'elemental').verdict, 'worse');
  const sturdy = piece({ stats: { intellect: 20, stamina: 20 } });
  assert.equal(review(sturdy, stealth, 'elemental').verdict, 'sturdier');
  assert.equal(review(sturdy, stun, 'elemental').verdict, 'check');
});

test('stats written in the text of a worn piece count like any other', () => {
  const wearing = (text: string) =>
    hero({
      class: 'Rogue',
      equipment: [
        worn('HEAD', [], { details: { lines: [], requirements: [], spells: [text] } }),
      ],
    });
  const helm = piece({ stats: { attackPower: 20 } });
  const crit =
    'Equip: Improves your chance to get a Critical Strike with Melee and Ranged attacks by 1.0%.';
  const rated = review(helm, wearing(crit), 'damage');
  assert.equal(rated.verdict, 'worse');
  assert.deepEqual(rated.changes, [
    { key: 'attackPower', value: 20 }, { key: 'attackCrit', value: -14 },
  ]);
  assert.equal(review(helm, wearing('Use: Dig a grave.'), 'damage').verdict, 'better');
});

test('a piece the character already wears is not suggested', () => {
  const wearing = hero({ equipment: [worn('HEAD', [], { id: 900 })] });
  assert.equal(review(piece(), wearing, 'elemental').verdict, 'worn');
});

test('pieces above the character level are shown but do not count as an upgrade yet', () => {
  const result = reviewDungeon(
    dungeon('test', [15, 25], [900]), { 900: piece({ requiredLevel: 24 }) }, hero(),
    style('Shaman', 'elemental'),
  );
  assert.equal(result.suited[0].fromLevel, 24);
  assert.deepEqual(improvedSlots(result), []);
});

test('a two-hander is compared with both hands', () => {
  const equipment = [weapon('MAIN_HAND', 10), worn('OFF_HAND', ['+20 Strength'])];
  const staff = piece({ slot: 'Two-Hand', type: 'Two-Handed Axes', stats: { dps: 12, strength: 1 } });
  const rated = review(staff, hero({ class: 'Warrior', equipment }), 'damage');
  assert.deepEqual(rated.replaces.map(({ slot }) => slot), ['MAIN_HAND', 'OFF_HAND']);
  assert.equal(rated.verdict, 'worse');
});

test('a shield is not suggested over a two-hander', () => {
  const shield = piece({ slot: 'Shield', type: 'Shield', stats: { armor: 900, stamina: 30 } });
  const rated = review(
    shield, hero({ class: 'Warrior', equipment: [weapon('MAIN_HAND', 1, true)] }), 'tank',
  );
  assert.equal(rated.verdict, 'check');
});

test('a tank that uses a shield is not told to take a two-hander', () => {
  const axe = piece({ slot: 'Two-Hand', type: 'Two-Handed Axes', stats: { dps: 60, stamina: 30 } });
  for (const characterClass of ['Warrior', 'Paladin'])
    for (const equipment of [[], [weapon('MAIN_HAND', 5)], [weapon('MAIN_HAND', 5, true)]])
      assert.equal(review(axe, hero({ class: characterClass, equipment }), 'tank').verdict, 'check');
  const warrior = hero({ class: 'Warrior', equipment: [weapon('MAIN_HAND', 5)] });
  assert.equal(review(axe, warrior, 'damage').verdict, 'better');
  const mace = piece({ slot: 'Two-Hand', type: 'Two-Handed Maces', stats: { dps: 60 } });
  const bear = hero({ class: 'Druid', equipment: [weapon('MAIN_HAND', 5, true)] });
  assert.equal(review(mace, bear, 'bear').verdict, 'better');
});

test('healing power leads every healer and mana alone does not replace it', () => {
  const healers = [
    ['Paladin', 'holy'], ['Priest', 'healer'], ['Shaman', 'restoration'], ['Druid', 'restoration'],
  ];
  for (const [characterClass, id] of healers) {
    const { value } = style(characterClass, id);
    const rest = Object.entries(value).filter(([key]) => key !== 'healing');
    assert.ok(rest.every(([, points]) => points < value.healing!), characterClass);
    const wearing = hero({ class: characterClass, equipment: [worn('HEAD', ['+20 Spell Healing'])] });
    assert.equal(review(piece({ stats: { mana5: 8 } }), wearing, id).verdict, 'worse');
    assert.equal(review(piece({ stats: { healing: 26 } }), wearing, id).verdict, 'better');
  }
});

test('tanks prefer stamina to dodge and parry, and bears value armor more', () => {
  const tanks = [['Warrior', 'tank'], ['Paladin', 'tank'], ['Druid', 'bear']];
  for (const [characterClass, id] of tanks) {
    const wearing = hero({ class: characterClass, equipment: [worn('HEAD', ['+12 Stamina'])] });
    const avoidance = piece({ stats: { dodge: 12, parry: 15 } });
    assert.equal(review(avoidance, wearing, id).verdict, 'worse', characterClass);
  }
  assert.ok(style('Druid', 'bear').value.armor! > style('Warrior', 'tank').value.armor!);
});

test('one-handers go to the weaker hand of classes that use two weapons', () => {
  const equipment = [weapon('MAIN_HAND', 20), weapon('OFF_HAND', 5)];
  const sword = piece({ slot: 'One-Hand', type: 'One-Handed Swords', stats: { dps: 12 } });
  const rogue = review(sword, hero({ class: 'Rogue', equipment }), 'damage');
  assert.deepEqual([rogue.slot, rogue.verdict], ['OFF_HAND', 'better']);
  const mage = review(sword, hero({ class: 'Mage', equipment }), 'fire');
  assert.equal(mage.slot, 'MAIN_HAND');
});

test('a one-hander stronger than both goes to the main hand', () => {
  const equipment = [weapon('MAIN_HAND', 20), weapon('OFF_HAND', 5)];
  const sword = piece({ slot: 'One-Hand', type: 'One-Handed Swords', stats: { dps: 30 } });
  for (const [characterClass, id] of [['Rogue', 'damage'], ['Hunter', 'melee']]) {
    const rated = review(sword, hero({ class: characterClass, equipment }), id);
    assert.deepEqual([rated.slot, rated.verdict], ['MAIN_HAND', 'better'], characterClass);
  }
});

test('the damage of the off hand counts for less than that of the main hand', () => {
  const equipment = [weapon('MAIN_HAND', 40), weapon('OFF_HAND', 40)];
  const axe = (dps: number) => piece({ slot: 'Two-Hand', type: 'Two-Handed Axes', stats: { dps, stamina: 1 } });
  for (const [characterClass, id] of [['Warrior', 'damage'], ['Hunter', 'melee']]) {
    const fighter = hero({ class: characterClass, equipment });
    assert.equal(review(axe(60), fighter, id).verdict, 'better', characterClass);
    assert.equal(review(axe(45), fighter, id).verdict, 'worse', characterClass);
  }
});

test('a slower weapon with the same damage per second suits classes that rely on strikes', () => {
  const equipment = [
    worn('MAIN_HAND', [], {
      twoHanded: true,
      details: {
        lines: [], spells: [], dps: '(40 damage per second)', speed: 'Speed 2.20', subclass: 'Sword',
      } as unknown as EquipmentItem['details'],
    }),
  ];
  const mace = (speed: string, dps = 40) =>
    piece({ slot: 'Two-Hand', type: 'Two-Handed Maces', stats: { dps }, details: { speed } });
  for (const [characterClass, id] of [
    ['Warrior', 'damage'], ['Paladin', 'shockadin'], ['Paladin', 'retribution'],
    ['Shaman', 'enhancement'],
  ]) {
    const fighter = hero({ class: characterClass, equipment });
    const slow = review(mace('Speed 3.60'), fighter, id);
    assert.equal(slow.verdict, 'better', characterClass);
    assert.deepEqual(slow.averageHit, { next: 144, current: 88 }, characterClass);
    assert.equal(review(mace('Speed 2.20', 39), fighter, id).averageHit, null, characterClass);
  }
  const bear = review(mace('Speed 3.60'), hero({ class: 'Druid', equipment }), 'bear');
  assert.deepEqual([bear.gain, bear.averageHit], [0, null]);
});

test('weapon speed does not push a dagger rogue toward swords', () => {
  const handed = (subclass: string, speed: string) =>
    hero({
      class: 'Rogue',
      equipment: [
        worn('MAIN_HAND', [], {
          details: {
            lines: [], spells: [], dps: '(40 damage per second)', speed, subclass,
          } as unknown as EquipmentItem['details'],
        }),
        weapon('OFF_HAND', 40),
      ],
    });
  const sword = piece({
    slot: 'Main Hand', type: 'One-Handed Swords', stats: { dps: 40 }, details: { speed: 'Speed 2.80' },
  });
  assert.equal(review(sword, handed('Dagger', 'Speed 1.60'), 'damage').gain, 0);
  assert.ok(review(sword, handed('Sword', 'Speed 1.60'), 'damage').gain > 0);
});

test('the reference gives every weapon a speed', () => {
  for (const { name, stats, details } of Object.values(catalog.items))
    if (stats.dps !== undefined) assert.ok(weaponSpeed(details), name);
});

test('a hunter compares melee weapons, bows or both depending on the playstyle', () => {
  const hunter = hero({ class: 'Hunter', equipment: [weapon('MAIN_HAND', 20, true), weapon('RANGED', 20)] });
  const axe = piece({ slot: 'Two-Hand', type: 'Two-Handed Axes', stats: { dps: 30 } });
  const bow = piece({ slot: 'Ranged', type: 'Bow', stats: { dps: 30 } });
  const verdicts = (id: string) => [axe, bow].map((item) => review(item, hunter, id).verdict === 'better');
  assert.deepEqual(verdicts('melee'), [true, false]);
  assert.deepEqual(verdicts('ranged'), [false, true]);
  assert.deepEqual(verdicts('weaving'), [true, true]);
});

test('the talents of a Survival hunter tell how they fight', () => {
  const planned = (branch: string, ...talents: string[]) => {
    const branches = [
      { name: branch, spentPoints: 20, talents: talents.map((name) => ({ name, rank: 1 })) },
    ];
    const hunter = { class: 'Hunter', specialization: { branches } } as unknown as Character;
    assert.equal(likelyPlaystyle(hunter)?.id, plannedPlaystyle(hunter)?.id);
    return plannedPlaystyle(hunter)?.id;
  };
  assert.equal(planned('Survival', "Predator's Edge"), 'weaving');
  for (const talent of ['Summon Hawk', 'Counterattack']) {
    assert.equal(planned('Survival', "Predator's Edge", talent), 'melee');
    assert.equal(planned('Survival', talent), 'ranged');
  }
  assert.equal(planned('Survival', 'Deterrence'), 'ranged');
  assert.equal(planned('Marksmanship'), 'ranged');
  assert.equal(plannedPlaystyle({ class: 'Hunter', specialization: null })?.id, 'ranged');
});

test('the talents tell the role a branch hides', () => {
  type Points = [branch: string, spentPoints: number, talents: Record<string, number>];
  const planned = (characterClass: string, ...spent: Points[]) => {
    const branches = spent.map(([name, spentPoints, talents]) => ({
      name, spentPoints, talents: Object.entries(talents).map(([talent, rank]) => ({ name: talent, rank })),
    }));
    return plannedPlaystyle({ class: characterClass, specialization: { branches } } as unknown as Character)?.id;
  };
  const seals = { Benediction: 5, 'Improved Judgement': 2, 'Sanctified Judgement': 3 };
  assert.equal(planned('Paladin', ['Holy', 18, { 'Improved Seals': 3, Illumination: 5 }], ['Retribution', 13, seals]), 'shockadin');
  assert.equal(planned('Paladin', ['Holy', 32, { Illumination: 5, 'Holy Power': 5, 'Holy Shock': 1 }], ['Retribution', 12, seals]), 'holy');
  assert.equal(planned('Paladin', ['Holy', 5, { 'Divine Strength': 5 }]), 'holy');
  const both = { 'Improved Seals': 3, Illumination: 5, 'Oath of Light': 1 };
  assert.equal(planned('Paladin', ['Holy', 18, both], ['Retribution', 13, seals]), 'hybrid');
  const heals = { ...both, 'Improved Seals': 5, 'Holy Conduit': 1, 'Healing Light': 3, 'Infusion of Light': 2, 'Boundless Light': 2 };
  const strikes = { ...seals, 'Seal of Command': 1, 'Sacred Arbiter': 1 };
  assert.equal(planned('Paladin', ['Holy', 28, heals], ['Retribution', 23, { ...strikes, Vengeance: 3 }]), 'hybrid');
  assert.equal(planned('Paladin', ['Holy', 31, { ...heals, "Light's Vigil": 1 }], ['Retribution', 20, strikes]), 'hybrid');
  assert.equal(planned('Paladin', ['Holy', 31, { ...both, 'Holy Power': 5, 'Healing Light': 3, 'Boundless Light': 2, "Light's Vigil": 1 }], ['Retribution', 5, {}]), 'holy');
  assert.equal(planned('Paladin', ['Holy', 23, { 'Improved Seals': 5, 'Infusion of Light': 1, 'Oath of Light': 1 }], ['Retribution', 22, seals]), 'shockadin');
  assert.equal(planned('Paladin', ['Holy', 24, { ...both, 'Holy Shock': 1 }], ['Retribution', 27, seals]), 'hybrid');
  assert.equal(planned('Paladin', ['Holy', 12, both], ['Retribution', 27, seals]), 'retribution');
  assert.equal(planned('Paladin', ['Holy', 21, { 'Holy Shock': 1 }], ['Retribution', 30, seals]), 'shockadin');
  assert.equal(planned('Paladin', ['Holy', 12, { 'Improved Seals': 5 }], ['Retribution', 34, seals]), 'retribution');
  assert.equal(planned('Druid', ['Feral Combat', 30, { 'Shredding Attacks': 3 }]), 'cat');
  assert.equal(planned('Druid', ['Feral Combat', 30, { Lacerate: 1 }]), 'bear');
  const light = { 'Power in Light': 5, 'Holy Precision': 3 };
  assert.equal(planned('Priest', ['Discipline', 20, light], ['Holy', 11, { 'Searing Light': 2 }]), 'smite');
  assert.equal(planned('Priest', ['Holy', 25, { 'Searing Light': 2, 'Divine Fury': 5 }]), 'smite');
  assert.equal(planned('Priest', ['Discipline', 31, { 'Divine Aegis': 3, 'Renewed Hope': 2 }], ['Holy', 20, { Inspiration: 3 }]), 'healer');
  assert.equal(planned('Priest', ['Discipline', 5, { 'Wand Specialization': 5 }]), 'healer');
  assert.equal(planned('Priest', ['Shadow Magic', 31, {}], ['Discipline', 5, light]), 'shadow');
  const brand = { 'Demonic Brand': 3, 'Unholy Power': 5 };
  assert.equal(planned('Warlock', ['Demonology', 31, { ...brand, 'Improved Imp': 3 }], ['Destruction', 18, { Aftermath: 5 }]), 'fire');
  assert.equal(planned('Warlock', ['Demonology', 31, { ...brand, 'Improved Sayaad': 3 }], ['Destruction', 18, { 'Improved Shadow Bolt': 5 }]), 'shadow');
  assert.equal(planned('Warlock', ['Demonology', 10, { 'Improved Imp': 3 }]), 'shadow');
  assert.equal(planned('Warlock', ['Destruction', 33, { Conflagrate: 1, Incinerate: 1 }]), 'fire');
  assert.equal(planned('Warlock', ['Destruction', 20, { Conflagrate: 1 }]), 'destruction');
});

test('rings are compared with the weaker of the two', () => {
  const equipment = [worn('FINGER_1', ['+9 Intellect']), worn('FINGER_2', ['+1 Intellect'])];
  const rated = review(
    piece({ slot: 'Finger', type: 'Miscellaneous' }), hero({ equipment }), 'elemental',
  );
  assert.deepEqual([rated.slot, rated.verdict], ['FINGER_2', 'better']);
});

test('only pieces the class can use are listed', () => {
  const mail = piece({ type: 'Mail' });
  assert.equal(canUse(mail, { class: 'Shaman', level: 20 }), false);
  assert.equal(canUse(mail, { class: 'Shaman', level: 40 }), true);
  assert.equal(canUse(mail, { class: 'Mage', level: 60 }), false);
  assert.equal(canUse(piece({ classes: ['Mage'] }), { class: 'Shaman', level: 60 }), false);
  assert.equal(
    canUse(piece({ slot: 'One-Hand', type: 'One-Handed Swords' }), { class: 'Shaman', level: 60 }),
    false,
  );
});

test('dungeons at the character level with more upgrades go first', () => {
  const items = { 1: piece(), 2: piece({ slot: 'Legs' }) };
  const reviews = [
    dungeon('far', [50, 60], [1, 2]), dungeon('one', [15, 25], [1]), dungeon('two', [18, 25], [1, 2]),
  ].map((entry) => reviewDungeon(entry, items, hero(), style('Shaman', 'elemental')));
  assert.deepEqual(rankDungeons(reviews, 20).map((entry) => entry.dungeon.id), ['two', 'one', 'far']);
});

test('loot without a named enemy is shown but does not recommend a dungeon', () => {
  const items = { 1: piece(), 2: piece({ slot: 'Legs' }) };
  const common = { ...dungeon('common', [15, 25], []), drops: [1, 2].map((item) => ({ item, bosses: [] })) };
  const reviews = [common, dungeon('boss', [16, 25], [1])].map((entry) =>
    reviewDungeon(entry, items, hero(), style('Shaman', 'elemental')));
  assert.equal(reviews[0].suited.length, 2);
  assert.deepEqual(improvedSlots(reviews[0]), []);
  assert.deepEqual(rankDungeons(reviews, 20).map((entry) => entry.dungeon.id), ['boss', 'common']);
  assert.equal(slotSource(reviews, 'HEAD')?.dungeon.id, 'boss');
  assert.equal(slotSource(reviews, 'LEGS')?.dungeon.id, 'common');
});

test('an empty slot points to the dungeon that can fill it soonest', () => {
  const items = {
    1: piece({ requiredLevel: 40 }), 2: piece({ requiredLevel: 28 }), 3: piece({ slot: 'Legs' }),
  };
  const reviews = [dungeon('late', [38, 45], [1]), dungeon('next', [26, 32], [2]), dungeon('now', [15, 25], [3])]
    .map((entry) => reviewDungeon(entry, items, hero(), style('Shaman', 'elemental')));
  const head = slotSource(reviews, 'HEAD');
  assert.deepEqual([head?.dungeon.id, head?.fromLevel], ['next', 28]);
  assert.equal(slotSource(reviews, 'LEGS')?.fromLevel, null);
  assert.equal(slotSource(reviews, 'NECK'), null);

  const ring = { 1: piece({ slot: 'Finger', type: 'Miscellaneous' }) };
  const rings = [reviewDungeon(dungeon('rings', [15, 25], [1]), ring, hero(), style('Shaman', 'elemental'))];
  assert.equal(slotSource(rings, 'FINGER_2')?.dungeon.id, 'rings');
});

const collecting = (
  items: Record<number, LootItem>, collected: number[], character: Character, id: string,
) => {
  const played = style(character.class, id);
  const { suited, others } = reviewDungeon(
    dungeon('test', [15, 25], Object.keys(items).map(Number)), items, character, played,
    collectionOf(character, items, played, new Set(collected)),
  );
  return new Map([...suited, ...others].map((drop) => [drop.item, drop]));
};

const outlook = (
  items: Record<number, LootItem>, dungeons: Dungeon[], character = hero(), id = 'elemental',
) => {
  const played = style(character.class, id);
  const drop = reviewDungeon(dungeons[0], items, character, played).suited
    .find(({ item }) => item === 1)!;
  const next = nextUpgrade(drop, { build: '', generatedAt: '', sets: {}, items, dungeons }, character, played);
  return next && [next.piece.name, next.dungeon.id, next.level, next.immediate];
};
const stronger = (intellect: number, extra: Partial<LootItem> = {}) =>
  piece({ name: `+${intellect}`, stats: { intellect }, ...extra });

test('a drop lasts until the first level with a clearly better one', () => {
  const items = {
    1: stronger(10), 2: stronger(20, { requiredLevel: 40 }), 3: stronger(15, { requiredLevel: 24 }),
    4: stronger(10.5), 5: stronger(30, { slot: 'Legs' }), 6: stronger(12, { type: 'Plate' }),
  };
  const here = dungeon('here', [15, 25], [1, 4, 5, 6]);
  assert.deepEqual(
    outlook(items, [here, dungeon('late', [38, 45], [2]), dungeon('next', [26, 32], [3])]),
    ['+15', 'next', 26, false],
  );
  assert.equal(outlook({ 1: items[1], 5: items[5] }, [here]), null);
});

test('something better at the same level is said right away', () => {
  const near = (level: number) => ({ 1: stronger(10, { requiredLevel: level }), 2: stronger(20) });
  const dungeons = [dungeon('here', [15, 25], [1]), dungeon('near', [18, 25], [2])];
  assert.deepEqual(outlook(near(15), dungeons), ['+20', 'near', 20, true]);
  assert.deepEqual(outlook(near(24), dungeons), ['+20', 'near', 24, true]);
});

test('heavier armor counts from the level that allows it', () => {
  const items = { 1: stronger(10), 2: stronger(20, { type: 'Mail' }) };
  assert.deepEqual(
    outlook(items, [dungeon('here', [15, 25], [1]), dungeon('mail', [26, 32], [2])]),
    ['+20', 'mail', 40, false],
  );
  assert.deepEqual(
    outlook(items, [dungeon('here', [15, 25], [1]), dungeon('mail', [41, 45], [2])]),
    ['+20', 'mail', 41, false],
  );
});

test('a ring is compared with other rings whatever finger it goes on', () => {
  const ring = { slot: 'Finger', type: 'Miscellaneous' };
  const items = { 1: stronger(10, ring), 2: stronger(20, { ...ring, requiredLevel: 30 }) };
  const character = hero({ equipment: [worn('FINGER_1', ['+3 Intellect'], { id: 90 }), worn('FINGER_2', ['+4 Intellect'], { id: 91 })] });
  assert.deepEqual(
    outlook(items, [dungeon('here', [15, 25], [1]), dungeon('later', [28, 35], [2])], character),
    ['+20', 'later', 30, false],
  );
});

test('dungeons inside an enemy city are not offered as the next upgrade', () => {
  const items = { 1: stronger(10), 2: stronger(20) };
  const dungeons = [dungeon('here', [15, 25], [1]), dungeon('the-stockade', [24, 32], [2])];
  assert.equal(outlook(items, dungeons, hero({ faction: 'Horde' })), null);
  assert.equal(outlook(items, dungeons, hero({ faction: 'Alliance' }))?.[1], 'the-stockade');
});

test('a collected piece is one to equip and stops counting as a reason to go', () => {
  const items = { 1: piece(), 2: piece({ slot: 'Legs' }) };
  const elemental = style('Shaman', 'elemental');
  const result = reviewDungeon(
    dungeon('test', [15, 25], [1, 2]), items, hero(), elemental,
    collectionOf(hero(), items, elemental, new Set([1])),
  );
  assert.deepEqual(result.suited.map(({ item, collected, advice }) => [item, collected, advice]), [
    [1, true, 'equip'], [2, false, null],
  ]);
  assert.deepEqual(improvedSlots(result), ['LEGS']);
  assert.equal(slotSource([result], 'HEAD'), null);
  assert.equal(slotSource([result], 'LEGS')?.dungeon.id, 'test');
  assert.ok(!openSlots(wearCollected(hero(), items, elemental, new Set([1]))).includes('HEAD'));
});

test('the biggest upgrade opens the list and covered or locked drops close it', () => {
  const items = {
    1: piece({ stats: { intellect: 5 } }),
    2: piece({ slot: 'Legs', stats: { intellect: 10 } }),
    3: piece({ slot: 'Feet', stats: { intellect: 30 }, requiredLevel: 24 }),
    4: piece({ slot: 'Waist', stats: { intellect: 20 } }),
    5: piece({ slot: 'Waist', stats: { intellect: 15 } }),
  };
  const elemental = style('Shaman', 'elemental');
  const order = (collected: number[]) =>
    reviewDungeon(
      dungeon('test', [15, 25], [1, 2, 3, 4, 5]), items, hero(), elemental,
      collectionOf(hero(), items, elemental, new Set(collected)),
    ).suited.map(({ item }) => item);
  assert.deepEqual(order([]), [4, 5, 2, 1, 3]);
  assert.deepEqual(order([4]), [4, 2, 1, 3, 5]);
});

test('only drops that beat the collected piece are still worth the trip', () => {
  const items = {
    1: piece({ stats: { intellect: 10 } }), 2: piece({ stats: { intellect: 5 } }),
    3: piece({ stats: { intellect: 20 } }),
  };
  const one = collecting(items, [1], hero(), 'elemental');
  assert.deepEqual([1, 2, 3].map((id) => one.get(id)!.advice), ['equip', 'covered', null]);
  const both = collecting(items, [1, 3], hero(), 'elemental');
  assert.deepEqual([1, 2, 3].map((id) => both.get(id)!.advice), ['covered', 'covered', 'equip']);
});

test('one collected ring leaves room for a second one', () => {
  const ring = (intellect: number) =>
    piece({ slot: 'Finger', type: 'Miscellaneous', stats: { intellect } });
  const items = { 1: ring(10), 2: ring(5), 3: ring(4) };
  assert.equal(collecting(items, [1], hero(), 'elemental').get(2)!.advice, null);
  const two = collecting(items, [1, 2], hero(), 'elemental');
  assert.deepEqual([1, 2, 3].map((id) => two.get(id)!.advice), ['equip', 'equip', 'covered']);
});

test('a collected two-hander takes both hands', () => {
  const axe = (slot: string, type: string, dps: number) => piece({ slot, type, stats: { dps } });
  const items = { 11: axe('Two-Hand', 'Two-Handed Axes', 40), 12: axe('One-Hand', 'One-Handed Axes', 12) };
  const warrior = hero({
    class: 'Warrior', equipment: [weapon('MAIN_HAND', 10), weapon('OFF_HAND', 8)],
  });
  const drops = collecting(items, [11], warrior, 'damage');
  assert.deepEqual([drops.get(11)!.advice, drops.get(12)!.advice], ['equip', 'covered']);
  const { equipment } = wearCollected(warrior, items, style('Warrior', 'damage'), new Set([11]));
  assert.deepEqual(equipment.map(({ slot, twoHanded }) => [slot, twoHanded]), [['MAIN_HAND', true]]);
});

test('a collected piece for a later level does not cover the ones usable now', () => {
  const later = piece({ requiredLevel: 24, stats: { intellect: 20 } });
  const drops = collecting({ 1: later, 2: piece(), 3: { ...later, stats: { intellect: 6 } } }, [1], hero(), 'elemental');
  assert.deepEqual([1, 2, 3].map((id) => drops.get(id)!.advice), [null, null, 'covered']);
});

test('collected pieces are listed once, and unknown or unusable ones are ignored', () => {
  const items = { 1: piece({ name: 'Hood' }), 2: piece({ type: 'Plate' }) };
  const reviews = reviewLoot(
    { build: '', generatedAt: '', sets: {}, items, dungeons: [dungeon('a', [15, 25], [1, 2]), dungeon('b', [15, 25], [1])] },
    hero(), style('Shaman', 'elemental'), new Set([1, 2, 999]),
  );
  assert.deepEqual(collectedDrops(reviews).map(({ drop }) => drop.piece.name), ['Hood']);
});

test('collected pieces are remembered for each character', () => {
  const saved = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    },
  });
  try {
    const first = { region: 'us', slug: 'one' } as Character;
    const second = { region: 'us', slug: 'two' } as Character;
    writeCollected(first, [7, 3]);
    writeCollected(second, [5]);
    assert.deepEqual([readCollected(first), readCollected(second)], [[3, 7], [5]]);
    saved.set('forever-armory.collected.v1', '{"us|one":["x",2.5,4,-1],"us|two":"no"}');
    assert.deepEqual([readCollected(first), readCollected(second)], [[4], []]);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('dungeons in the land of the other faction are known', () => {
  const place = (id: string, faction: string) => enemyLand({ id }, { faction } as Character);
  assert.equal(place('the-stockade', 'Horde'), 'city');
  assert.equal(place('the-stockade', 'Alliance'), null);
  assert.equal(place('the-deadmines', 'Horde'), 'zone');
  assert.equal(place('uldaman', 'Horde'), null);
  for (const id of ['the-stockade', 'the-deadmines', 'ragefire-chasm', 'wailing-caverns', 'shadowfang-keep'])
    assert.ok(catalog.dungeons.some((entry) => entry.id === id), id);
});

test('the plan uses the chosen playstyle, or a clear talent lead', () => {
  const build = (...points: number[]) =>
    ({ branches: ['Holy', 'Protection'].map((name, i) => ({ name, spentPoints: points[i], talents: [] })) }) as unknown as Character['specialization'];
  const planned = (specialization: Character['specialization'], picked?: string) =>
    plannedPlaystyle({ class: 'Paladin', specialization }, picked)?.id;
  assert.equal(planned(build(1, 9)), 'tank');
  assert.equal(planned(build(1, 9), 'shockadin'), 'shockadin');
  assert.equal(planned(build(1, 9), 'elemental'), 'tank');
  assert.equal(planned(build(5, 5)), undefined);
  const tied = ['Arms', 'Fury'].map((name) => ({ name, spentPoints: 5, talents: [] }));
  const warrior = { class: 'Warrior', specialization: { branches: tied } } as unknown as Character;
  assert.equal(plannedPlaystyle(warrior)?.id, 'damage');
  assert.equal(planned(null), undefined);
  assert.equal(plannedPlaystyle({ class: 'Rogue', specialization: null })?.id, 'damage');
});

test('weapon damage counts for a druid in cat and bear form', () => {
  const equipment = [weapon('MAIN_HAND', 20, true)];
  const druid = hero({ class: 'Druid', level: 30, equipment });
  const strong = piece({ slot: 'Two-Hand', type: 'Two-Handed Maces', stats: { dps: 29, strength: 5 } });
  for (const id of ['cat', 'bear']) assert.equal(review(strong, druid, id).verdict, 'better', id);
});

test('druids can use polearms and rogues one-handed axes', () => {
  const usable = (type: string, characterClass: string) =>
    canUse(piece({ slot: 'One-Hand', type }), { class: characterClass, level: 60 });
  assert.ok(usable('Polearm', 'Druid'));
  assert.ok(usable('One-Handed Axes', 'Rogue'));
  assert.ok(!usable('Polearm', 'Rogue'));
  assert.ok(!usable('One-Handed Axes', 'Druid'));
});

test('Enhancement and Retribution gain from intellect and spell damage', () => {
  const caster = { intellect: 10, spellDamage: 10 };
  for (const [characterClass, id] of [['Shaman', 'enhancement'], ['Paladin', 'retribution']])
    assert.ok(worth(caster, style(characterClass, id), 'CHEST') > worth({ strength: 10 }, style(characterClass, id), 'CHEST'), id);
  assert.ok(worth(caster, style('Warrior', 'damage'), 'CHEST') === 0);
});

test('a hybrid paladin values healing and weapon stats, each less than a specialist', () => {
  const value = (id: string, stats: ItemStats) => worth(stats, style('Paladin', id), 'CHEST');
  for (const [stats, specialist, other] of [
    [{ healing: 20 }, 'holy', 'shockadin'], [{ strength: 20 }, 'shockadin', 'holy'],
  ] as const) {
    assert.equal(value(other, stats), 0);
    assert.equal(value('hybrid', stats), value(specialist, stats) / 2);
  }
  const spellPower = { spellDamage: 20, healing: 20 };
  assert.equal(value('hybrid', spellPower), value('holy', spellPower));
});

test('the playstyle starts from the leading talent branch', () => {
  const branches = [
    { name: 'Holy', spentPoints: 2, talents: [] }, { name: 'Retribution', spentPoints: 9, talents: [] },
  ];
  const specialization = { branches } as unknown as Character['specialization'];
  assert.equal(likelyPlaystyle({ class: 'Paladin', specialization })?.id, 'retribution');
  assert.equal(likelyPlaystyle({ class: 'Paladin', specialization: null })?.id, 'holy');
  assert.ok(style('Paladin', 'shockadin'));
  for (const name of CLASSES) assert.ok(playstylesFor(name).length, name);
});

test('a drop names up to three bosses and counts the rest', () => {
  const source = (...bosses: string[]) => dropSource(bosses, en.dungeons.sources);
  assert.equal(source(), 'Several enemies');
  assert.equal(source('Herod'), 'Herod');
  assert.equal(source('Hazzas', 'Morphaz', 'Weaver'), 'Hazzas, Morphaz, Weaver');
  assert.equal(source('Hazzas', 'Morphaz', 'Weaver', 'Dreamscythe'), 'Hazzas and 3 more');
});

test('the loot reference is complete enough to show', () => {
  assert.ok(catalog.dungeons.length >= 30);
  for (const { name, levels, drops } of catalog.dungeons) {
    assert.ok(name && levels[0] > 0 && levels[0] <= levels[1], name);
    assert.ok(drops.length >= 5, name);
    assert.equal(new Set(drops.map(({ item }) => item)).size, drops.length, name);
    for (const { item } of drops) assert.ok(catalog.items[item], `${name}: ${item}`);
  }
  for (const [id, item] of Object.entries(catalog.items)) {
    assert.ok(LOOT_SLOTS.has(item.slot), `${id}: ${item.slot}`);
    assert.ok(item.name && item.icon, id);
    for (const key of Object.keys(item.stats)) assert.ok(STAT_KEYS.includes(key as StatKey), key);
    assert.ok(
      CLASSES.some((name) => canUse(item, { class: name, level: 60 })),
      `${id} ${item.name}: nobody can use ${item.type}`,
    );
  }
});

const card = (name: string, equipment: EquipmentItem[] = []) => {
  const [id, item] = Object.entries(catalog.items).find(([, entry]) => entry.name === name)!;
  return lootEquipment(
    { item: Number(id), piece: item, slot: 'HEAD' }, catalog.sets, { equipment },
  );
};

test('every wing lists the drops of its common enemies', () => {
  const winged = /^Scarlet Monastery|^Dire Maul (East|West)|^Stratholme|Blackrock Spire$/;
  const wings = catalog.dungeons.filter(({ name }) => winged.test(name));
  assert.equal(wings.length, 10);
  for (const { name, drops } of wings) assert.ok(drops.some(({ bosses }) => !bosses.length), name);
});

test('a drop has the same tooltip as a worn piece', () => {
  const html = renderToStaticMarkup(<ItemTooltipBody item={card("Rhahk'Zor's Hammer")} />)
    .replace(/<\/(p|strong)>/g, '|').replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ');
  assert.match(html, /Item level 21 ?\|/);
  for (const line of [
    'Binds when picked up', 'Two-Hand Mace', 'Damage Speed', '\\(18.4 damage per second\\)',
    '\\+8 Stamina', '\\+8 Spell Power', 'Requires Level 16',
  ])
    assert.match(html, new RegExp(line), html);
});

test('an icon that Blizzard does not publish comes through the game art route', () => {
  const iconOf = (icon: string) =>
    lootEquipment(
      { item: 1, piece: { ...Object.values(catalog.items)[0], icon }, slot: 'HEAD' },
      catalog.sets, { equipment: [] },
    ).icon;
  const [missing] = SPARE_ICONS;
  assert.equal(iconOf(missing), `/api/game-art/icons/${missing}`);
  assert.equal(iconOf('inv_misc_orb_01.jpg'), `${BLIZZARD_ICONS}/inv_misc_orb_01.jpg`);
});

test('the card names the weapon or armor type as the game does', () => {
  assert.equal(card('Amplifying Cloak').details?.subclass, undefined);
  assert.equal(card("Smite's Mighty Hammer").details?.subclass, 'Mace');
});

test('the set of a drop counts the pieces already worn', () => {
  const none = card('Dreadmist Mask').details!.set!;
  assert.deepEqual([none.name, none.equipped, none.items.length], ['Dreadmist Raiment', 0, 8]);
  assert.ok(none.effects.every(({ active }) => !active));
  const pieces = catalog.sets[183].pieces.slice(0, 3).map(({ id }) => worn('BACK', [], { id }));
  const three = card('Dreadmist Mask', pieces).details!.set!;
  assert.equal(three.equipped, 3);
  assert.deepEqual(three.effects.map(({ active }) => active), [true, true, false, false, false]);
});

test('the tooltip of every drop reads back as the stats it is compared by', () => {
  for (const [id, item] of Object.entries(catalog.items)) {
    const shown = lootEquipment(
      { item: Number(id), piece: item, slot: 'HEAD' }, catalog.sets, { equipment: [] },
    );
    assert.deepEqual(wornStats(shown), statsOf(item), item.name);
    assert.ok(item.set === undefined || shown.details?.set, item.name);
  }
});

const TASKMASTER_AXE = 5194;
const ARBITERS_BLADE = 11784;
const listing = (id: number, ...lines: string[]) =>
  worn('MAIN_HAND', lines, {
    id,
    details: {
      lines: lines.map((text) => ({ text })), spells: [], requirements: [],
      dps: '(14.6 damage per second)',
    },
  });

test('a caster weapon gets the spell power the API leaves out', () => {
  const axe = withWeaponPower(listing(TASKMASTER_AXE, '+8 Stamina', '+8 Spirit'));
  assert.deepEqual(axe.details!.lines.map(({ text }) => text), [
    '+8 Stamina', '+8 Spirit', '+15 Spell Damage', '+45 Spell Healing',
  ]);
  assert.deepEqual(axe.stats.slice(-2), ['+15 Spell Damage', '+45 Spell Healing']);
  assert.match(renderToStaticMarkup(<ItemTooltipBody item={axe} />), /API leaves out/);
  const blade = withWeaponPower(listing(ARBITERS_BLADE, '+5 Intellect'));
  assert.equal(blade.details!.lines.at(-1)!.text, '+60 Spell Power');
});

test('spell power the API already lists is not added twice', () => {
  const complete = listing(ARBITERS_BLADE, '+60 Spell Power');
  assert.equal(withWeaponPower(complete), complete);
  const partial = withWeaponPower(listing(ARBITERS_BLADE, '+10 Spell Power'));
  assert.equal(wornStats(partial).spellDamage, 60);
  const other = listing(1, '+8 Stamina');
  assert.equal(withWeaponPower(other), other);
});

test('a caster weapon has the same power worn and in the loot catalog', () => {
  const { stats, details } = catalog.items[TASKMASTER_AXE];
  assert.deepEqual(stats, { dps: 14.6, spirit: 8, stamina: 8, spellDamage: 15, healing: 45 });
  assert.equal(details.damage, '31 - 48 Damage');
  for (const [id, item] of Object.entries(catalog.items)) {
    if (item.stats.dps === undefined) continue;
    const { spellDamage, healing } = wornStats(withWeaponPower(listing(Number(id))));
    if (spellDamage || healing)
      assert.deepEqual([item.stats.spellDamage, item.stats.healing], [spellDamage, healing], item.name);
  }
});

test('every stat has a name in both languages', () => {
  for (const key of [...STAT_KEYS, 'spellPower', 'allResistances'])
    for (const { dungeons } of [en, es]) assert.ok(dungeons.stats[key], key);
});
