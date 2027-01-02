import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { averageOf, type EffectRow } from '../scripts/effect-averages';
import { rate, type LootItem } from '../shared/dungeon-loot';
import averages from '../shared/effect-averages.json';
import { playstylesFor } from '../shared/playstyles';
import {
  effectGain, effectWorth, isTemporary, TRIGGERS, unratedEffects,
} from '../shared/temporary-effects';
import type { Character, EquipmentItem } from '../shared/types';
import { EffectNote } from '../src/components/EffectNote';
import { locales } from '../src/i18n';

const HEART_OF_WYRMTHALAK = 22321;
const RAGEHAMMER = 10626;
const MANUAL_CROWD_PUMMELER = 9449;
const SOULRIP_STAFF = 278229;
const VILE_PROTECTOR = 7747;

const row = (extra: Partial<EffectRow>): EffectRow => ({
  trigger: 'weapon', text: '', isWeapon: true, ...extra,
});
const use = (text: string, cooldownMs: number, durationMs?: number) =>
  averageOf(row({ trigger: 'use', text, cooldownMs, durationMs }));
const onHit = (text: string, perMinute = 2, durationMs?: number) =>
  averageOf(row({ text, perMinute, durationMs }));
const worn = (text: string, extra: Partial<EffectRow> = {}) =>
  averageOf(row({ trigger: 'equip', isWeapon: false, text, ...extra }));
const style = (characterClass: string, id: string) =>
  playstylesFor(characterClass).find((entry) => entry.id === id)!;

test('an effect used on a cooldown counts for the share of time it lasts', () => {
  assert.deepEqual(use('Increases Strength by 60 for 20 sec.', 120_000), {
    when: 'use', stats: { strength: 10 },
  });
  assert.deepEqual(use('Restores 400 to 600 mana.', 300_000), { when: 'use', stats: { mana5: 8.3 } });
  assert.deepEqual(use('Deal 600 Fire damage.', 120_000), { when: 'use', damage: 5 });
  assert.equal(use('Increases Strength by 60 for 20 sec.', 0), null);
});

test('damage on hit counts by how often it happens', () => {
  assert.deepEqual(onHit('Blasts a target for 100 to 140 Fire damage.'), { when: 'weapon', damage: 4 });
  const bleed = onHit('Wounds the target causing them to bleed for 300 damage over 15 sec.')!;
  assert.ok(bleed.damage! > 7 && bleed.damage! < 10);
  const poison = onHit('Poisons target for 20 Nature damage every 2 sec for 10 sec.')!;
  assert.ok(poison.damage! > 2 && poison.damage! < 3.4);
  assert.deepEqual(averageOf(row({ text: 'Grants an extra attack on your next swing.', perMinute: 2, averageHit: 90 })), {
    when: 'weapon', damage: 3,
  });
  assert.equal(averageOf(row({ text: 'Blasts a target for 100 Fire damage.' })), null);
});

test('a rest between two procs lowers the average', () => {
  const text = 'Has a 10% chance when landing a harmful spell or attack to Smite for 100 Holy damage.';
  assert.deepEqual(worn(text), { when: 'hit', damage: 5 });
  assert.deepEqual(worn(text, { restMs: 20_000 }), { when: 'hit', damage: 2.5 });
});

test('the words of an effect say what sets it off', () => {
  const when = (text: string) => worn(text, { perMinute: 2 })?.when;
  assert.equal(when('When struck in combat has a 5% chance of inflicting 50 Fire damage to the attacker.'), 'struck');
  assert.equal(when('Harmful spell casts have a chance to deal 50 Fire damage.'), 'spell');
  assert.equal(when('Melee and Ranged attacks have a chance to deal 50 Fire damage.'), 'attack');
  assert.equal(worn('Chance on hit to deal 50 Fire damage.', { perMinute: 2, isWeapon: true })?.when, 'weapon');
  assert.equal(use('Increases your attack speed by 50% for 30 sec.', 180_000)?.when, 'attack');
});

test('effects without a safe measure stay out', () => {
  for (const text of [
    'Stuns target for 3 sec.',
    'Shields the wielder from physical damage, absorbing 83 to 128 damage. Lasts 20 sec.',
    'Increases run speed by 60% for 10 sec, but deals 100 damage and drains 100 mana every 2 seconds.',
    'Your Frostbolt spells have a 6% chance to restore 50 mana when cast.',
    'Melee attacks against Demons have a chance to deal 368 Shadow damage.',
    'Slows the target, reducing attack speed by 20% for 12 sec.',
    'Blasts a target for ? Fire damage.',
  ])
    assert.equal(onHit(text), null, text);
  assert.deepEqual(
    onHit('Blasts a target for 60 Frost damage. In Snowy areas, also deals 500 Fire damage.'),
    { when: 'weapon', damage: 2 },
  );
});

test('the catalog keeps only effects with a gain', () => {
  const all = Object.values(averages.items).flat() as { when: string; stats?: object; damage?: number }[];
  assert.ok(all.length > 200);
  for (const { when, stats, damage = 0 } of all) {
    assert.ok((TRIGGERS as readonly string[]).includes(when));
    assert.ok(damage > 0 || Object.values(stats ?? {}).some((value) => value > 0));
  }
});

test('an effect counts only for who can set it off', () => {
  const worth = (item: number, characterClass: string, id: string, slot = 'MAIN_HAND') => {
    const played = style(characterClass, id);
    return effectWorth(effectGain(item, played, slot), played, slot);
  };
  assert.ok(worth(HEART_OF_WYRMTHALAK, 'Rogue', 'damage', 'TRINKET_1') > 10);
  assert.equal(worth(HEART_OF_WYRMTHALAK, 'Mage', 'fire', 'TRINKET_1'), 0);
  assert.ok(worth(SOULRIP_STAFF, 'Mage', 'fire') > 5);
  assert.equal(worth(SOULRIP_STAFF, 'Warrior', 'damage'), 0);
  assert.ok(worth(RAGEHAMMER, 'Paladin', 'retribution') > 10);
  assert.equal(worth(RAGEHAMMER, 'Hunter', 'ranged'), 0);
  assert.equal(worth(MANUAL_CROWD_PUMMELER, 'Shaman', 'elemental'), 0);
  assert.ok(worth(MANUAL_CROWD_PUMMELER, 'Druid', 'cat') > 10);
  assert.ok(worth(VILE_PROTECTOR, 'Warrior', 'tank', 'OFF_HAND') > 0);
  assert.equal(worth(VILE_PROTECTOR, 'Warrior', 'damage', 'OFF_HAND'), 0);
});

test('a rated item leaves no temporary effect to check', () => {
  const effects = ['Equip: Increases your haste by 1%.', 'Use: Deals 50 Fire damage.'];
  assert.deepEqual(unratedEffects(HEART_OF_WYRMTHALAK, effects), effects.slice(0, 1));
  assert.deepEqual(unratedEffects(1, effects), effects);
  assert.equal(isTemporary('Equip: +20 Attack Power.'), false);
  assert.equal(isTemporary('Equip: Improves your chance to get a critical strike by 1%.'), false);
});

const trinket = (name: string, effects?: string[]): LootItem => ({
  name, quality: 'RARE', itemLevel: 60, requiredLevel: 55, slot: 'Trinket', type: 'Miscellaneous',
  icon: '', stats: effects ? {} : { attackPower: 20 }, details: {}, ...(effects ? { effects } : {}),
});
const rogue = (equipment: Partial<EquipmentItem>[] = []) =>
  ({
    level: 60, class: 'Rogue', race: 'Troll', faction: 'Horde', stats: [], professions: [],
    questsInProgress: [], specialization: null,
    equipment: equipment.map((item) => ({ stats: [], enchantments: [], quality: 'RARE', ...item })),
  }) as unknown as Character;
const HEART = ['Equip: Melee and Ranged attacks have a chance to deal 112 to 168 Fire damage.'];
const rateTrinket = (item: number, piece: LootItem, character: Character) =>
  rate({ item, bosses: [] }, piece, character, style('Rogue', 'damage'), 'TRINKET_1');

test('the comparison counts the effects of both pieces', () => {
  const offered = rateTrinket(HEART_OF_WYRMTHALAK, trinket('Heart of Wyrmthalak', HEART), rogue());
  assert.equal(offered.verdict, 'empty');
  assert.ok(offered.gain > 10);
  assert.equal(offered.effect?.damage, 4.6);
  assert.equal(rateTrinket(1, trinket('Unknown', HEART), rogue()).verdict, 'check');

  const wearing = rogue([{ id: HEART_OF_WYRMTHALAK, slot: 'TRINKET_1', name: 'Heart of Wyrmthalak' }]);
  const plain = rateTrinket(1, trinket('Plain'), wearing);
  assert.equal(plain.verdict, 'worse');
  assert.equal(plain.effect, null);
  assert.deepEqual(plain.wornEffects, [{ name: 'Heart of Wyrmthalak', stats: {}, damage: 4.6 }]);
  assert.equal(rateTrinket(1, trinket('Plain'), rogue()).verdict, 'empty');
});

test('the details say what an effect counts for', () => {
  const html = renderToStaticMarkup(
    <EffectNote
      effect={{ stats: { attackPower: 40, rangedAttackPower: 40 }, damage: 4.6 }}
      wornEffects={[{ name: 'Plain', stats: { strength: 5 }, damage: 0 }]}
    />,
  );
  assert.equal(html.match(/<p/g)?.length, 2);
  assert.match(html, /4\.6 damage per second/);
  assert.match(html, /effect of Plain/);
  assert.equal(html.match(/\+40/g)?.length, 1);
  assert.equal(
    locales.es.dungeons.effect(['+40 de fuerza', locales.es.dungeons.effectDamage(4.6)]),
    'Su efecto cuenta, de media, como +40 de fuerza y 4,6 de daño por segundo.',
  );
});
