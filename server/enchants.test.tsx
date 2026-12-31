import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { formulaSkills, recipesIn } from '../scripts/recipe-page';
import { parseTable } from '../scripts/table-text';
import data from '../shared/enchant-catalog.json';
import {
  bestEnchant,
  reviewEnchants,
  type Enchant,
  type EnchantCatalog,
} from '../shared/enchants';
import type { GearSource } from '../shared/gear-upgrades';
import { STAT_KEYS } from '../shared/item-stats';
import { playstylesFor } from '../shared/playstyles';
import { levelForSkill } from '../shared/profession-ranks';
import type { Character, EquipmentItem, Profession } from '../shared/types';
import { EnchantPicks } from '../src/components/EnchantPicks';
import { en } from '../src/locales/en';

const real = data as unknown as EnchantCatalog;
const style = playstylesFor('Rogue')[0];

const hero = (extra: Partial<Character> = {}): Character => ({
  id: 1, slug: 'test-hero', name: 'Test', surname: 'Hero', region: 'us', level: 60,
  race: 'Dwarf', raceId: 3, class: 'Rogue', classId: 4, gender: 'MALE', faction: 'Alliance',
  ruleset: 'Normal', averageItemLevel: null, stats: [], professions: [], equipment: [],
  specialization: null, questsInProgress: [], media: {}, appearance: {}, source: 'blizzard',
  fetchedAt: '', warnings: [], ...extra,
});
const worn = (
  slot: string,
  enchantments: string[] = [],
  extra: Partial<EquipmentItem> = {},
): EquipmentItem => ({
  id: 1, slot, slotName: slot, name: 'Worn Piece', quality: 'RARE', itemLevel: null, stats: [],
  enchantments, details: { lines: [], requirements: [], spells: [] }, ...extra,
});
const weapon = (subclass: string, extra: Partial<EquipmentItem> = {}) =>
  worn('MAIN_HAND', [], {
    details: {
      lines: [], requirements: [], spells: [], subclass, speed: 'Speed 2.00',
      dps: '(40.0 damage per second)',
    },
    ...extra,
  });
const profession = (name: string, recipes: string[] = []) =>
  [{ name, tiers: [{ recipes: recipes.map((recipe) => ({ name: recipe })) }] }] as unknown as Profession[];

const CRAFTED: GearSource = { kind: 'crafted', profession: 'Leatherworking' };
const WORLD: GearSource = { kind: 'world' };
let nextId = 1;
const enchant = (name: string, extra: Partial<Enchant> = {}): Enchant => ({
  id: nextId++, name, text: name, icon: 'icon', slots: ['HANDS'], stats: { agility: 5 },
  trained: true, sources: [], ...extra,
});
const formula = (name: string, extra: Partial<Enchant> = {}) =>
  enchant(name, { trained: undefined, sources: [WORLD], ...extra });
const catalogOf = (...enchants: Enchant[]): EnchantCatalog => ({
  build: '1', generatedAt: '2026-12-30T00:00:00.000Z', quests: {}, enchants,
});
const review = (enchants: Enchant[], item = worn('HANDS'), character = hero(), level?: number) =>
  reviewEnchants(catalogOf(...enchants), character, style, item, level);
const names = (choices: { enchant: Enchant }[]) => choices.map(({ enchant: { name } }) => name);

test('compares with the enchantment the piece has', () => {
  const small = enchant('Agility +5');
  const big = enchant('Agility +7', { stats: { agility: 7 } });
  const result = review([small, big], worn('HANDS', ['Enchanted: Agility +5']));
  assert.deepEqual([result.worn, result.compared], ['Agility +5', true]);
  assert.deepEqual(result.choices.map(({ gain }) => gain), [2]);
  assert.deepEqual(review([small, big], worn('HANDS', ['Enchanted: Agility +7'])).choices, []);
});

test('does not claim a gain over an effect without stats or an unknown enchantment', () => {
  const crusader = enchant('Crusader', { stats: {} });
  for (const line of ['Enchanted: Crusader', 'Enchanted: Something new'])
    assert.equal(review([crusader, enchant('Agility +5')], worn('HANDS', [line])).compared, false);
});

test('ignores temporary effects', () => {
  const small = enchant('Agility +5');
  const imbued = review([small], worn('HANDS', ['Flametongue 2']));
  assert.deepEqual([imbued.worn, imbued.compared, imbued.choices.length], [null, true, 1]);
  const both = review([small], worn('HANDS', ['Flametongue 2', 'Enchanted: Agility +5']));
  assert.deepEqual([both.worn, both.compared, both.choices.length], ['Agility +5', true, 0]);
});

test('lists a hard enchantment only when it beats the best easy one', () => {
  const easy = enchant('Agility +5');
  const worse = formula('Agility +3', { stats: { agility: 3 } });
  const better = formula('Agility +7', { stats: { agility: 7 } });
  assert.deepEqual(names(review([easy, worse, better]).choices), ['Agility +7', 'Agility +5']);
  assert.deepEqual(names(review([easy, worse]).choices), ['Agility +5']);
});

test('picks the best at level 60 and the easy one before', () => {
  const result = review([enchant('Agility +5'), formula('Agility +7', { stats: { agility: 7 } })]);
  assert.equal(bestEnchant(result, 60)?.enchant.name, 'Agility +7');
  assert.equal(bestEnchant(result, 42)?.enchant.name, 'Agility +5');
  assert.equal(bestEnchant(review([formula('Agility +7')]), 42)?.enchant.name, 'Agility +7');
  assert.equal(bestEnchant(review([]), 60), undefined);
});

test('an enchanter sees which formulas are known', () => {
  const [known, asked] = [profession('Enchanting', ['Agility +7']), []].map(
    (professions) => review([formula('Agility +7')], worn('HANDS'), hero({ professions })).choices[0],
  );
  assert.deepEqual([known.known, known.group], [true, 'easy']);
  assert.deepEqual([asked.known, asked.group], [false, 'effort']);
});

test('a crafted kit is easy and an enchantment without a source is left out', () => {
  const kit = formula('Kit', { item: 5, sources: [CRAFTED] });
  assert.equal(review([kit]).choices[0].group, 'easy');
  assert.deepEqual(review([formula('Lost', { sources: [] })]).choices, []);
});

test('respects the level, the class and the level of the piece', () => {
  const limited = [
    enchant('Too high', { requiredLevel: 51 }),
    enchant('Not yours', { classes: ['Mage'] }),
    enchant('Weak piece', { pieceLevel: 35 }),
  ];
  assert.deepEqual(names(review(limited, worn('HANDS'), hero({ level: 40 }), 30).choices), []);
  assert.deepEqual(names(review(limited, worn('HANDS'), hero(), 35).choices), ['Too high', 'Weak piece']);
  assert.ok(names(review(limited).choices).includes('Weak piece'));
});

test('the skill of an enchantment decides from which level it is offered', () => {
  assert.deepEqual([1, 75, 76, 150, 151, 225, 226, 300].map(levelForSkill), [1, 1, 10, 10, 20, 20, 35, 35]);
  const easy = enchant('Agility +3', { stats: { agility: 3 }, skill: 80 });
  const strong = enchant('Agility +20', { stats: { agility: 20 }, skill: 300 });
  const at = (level: number, professions: Profession[] = []) => {
    const result = review([easy, strong], worn('HANDS'), hero({ level, professions }));
    return {
      best: bestEnchant(result, level)?.enchant.name,
      groups: result.choices.map(({ enchant: { name }, group, fromLevel }) => [name, group, fromLevel]),
    };
  };
  assert.deepEqual(at(9), { best: undefined, groups: [['Agility +3', 'later', 10]] });
  assert.deepEqual(at(24), { best: 'Agility +3', groups: [['Agility +3', 'easy', null]] });
  assert.deepEqual(at(27), {
    best: 'Agility +3', groups: [['Agility +3', 'easy', null], ['Agility +20', 'later', 35]],
  });
  assert.equal(at(35).best, 'Agility +20');
  assert.equal(at(27, profession('Enchanting', ['Agility +20'])).best, 'Agility +20');
});

test('between equal enchantments the one that needs less skill goes first', () => {
  const pair = [enchant('A hard one', { skill: 225 }), enchant('B simple one', { skill: 110 })];
  assert.deepEqual(names(review(pair).choices), ['B simple one', 'A hard one']);
});

test('later enchantments are listed only when they beat the best one of today', () => {
  const result = review(
    [
      enchant('Agility +7', { stats: { agility: 7 } }),
      enchant('Agility +5', { skill: 300 }),
      enchant('Crusader', { stats: {}, skill: 300 }),
    ],
    worn('HANDS'), hero({ level: 30 }),
  );
  assert.deepEqual(names(result.choices), ['Agility +7']);
  assert.deepEqual(names(result.unrated), []);
});

test('gathering enchantments need the profession', () => {
  const mining = [enchant('Mining +5', { stats: {} })];
  assert.deepEqual(names(review(mining).unrated), []);
  const miner = hero({ professions: profession('Mining') });
  assert.deepEqual(names(review(mining, worn('HANDS'), miner).unrated), ['Mining +5']);
});

test('keeps effects without stats apart', () => {
  const result = review([enchant('Crusader', { stats: {} }), enchant('Agility +5')]);
  assert.deepEqual(names(result.choices), ['Agility +5']);
  assert.deepEqual(names(result.unrated), ['Crusader']);
});

test('fits each enchantment to what the hand or the ranged slot holds', () => {
  const hands = ['MAIN_HAND', 'OFF_HAND'];
  const all = [
    enchant('Any weapon', { slots: hands, holding: 'weapon' }),
    enchant('Two-hander', { slots: hands, holding: 'two-hand' }),
    enchant('Shield', { slots: hands, holding: 'shield' }),
    enchant('Held', { slots: hands, holding: 'off-hand' }),
    enchant('Scope', { slots: ['RANGED'], stats: {}, damage: 5 }),
  ];
  const fitting = (item: EquipmentItem) => {
    const { choices, unrated } = review(all, item);
    return names([...choices, ...unrated]).sort();
  };
  const held = (subclass?: string) =>
    worn('OFF_HAND', [], { details: { lines: [], requirements: [], spells: [], subclass } });
  assert.deepEqual(fitting(weapon('Sword')), ['Any weapon']);
  assert.deepEqual(fitting(weapon('Sword', { slot: 'OFF_HAND' })), ['Any weapon']);
  assert.deepEqual(fitting(weapon('Sword', { twoHanded: true })), ['Any weapon', 'Two-hander']);
  assert.deepEqual(fitting(held('Shield')), ['Shield']);
  assert.deepEqual(fitting(held()), ['Held']);
  assert.deepEqual(fitting(weapon('Wand', { slot: 'RANGED' })), []);
});

test('every enchantment in the catalog can be reached and shown', () => {
  assert.ok(real.enchants.length > 150);
  const keys = new Set(real.enchants.map(({ id, name }) => `${id}-${name}`));
  assert.equal(keys.size, real.enchants.length);
  for (const { name, text, slots, stats, sources, trained, item, skill } of real.enchants) {
    assert.ok(name && text && !/[$|]/.test(text), name);
    assert.ok(slots.length, name);
    assert.ok(Object.keys(stats).every((key) => (STAT_KEYS as readonly string[]).includes(key)), name);
    assert.ok(trained || sources.length, name);
    const isMade = !item || sources.some(({ kind }) => kind === 'crafted');
    assert.equal(Boolean(skill && skill <= 300), isMade, name);
    for (const source of sources)
      if (source.kind === 'quest') assert.ok(real.quests[source.quest], `${name}: ${source.quest}`);
  }
});

test('the section shows the gain, how to get it, and nothing when there is nothing to add', () => {
  const show = (enchants: Enchant[], item = worn('HANDS'), character = hero()) =>
    renderToStaticMarkup(
      <EnchantPicks catalog={catalogOf(...enchants)} character={character} style={style} item={item} />,
    );
  const text = en.upgrades.enchant;
  const agility = formula('Agility +7', { stats: { agility: 7 }, pieceLevel: 35 });
  const html = show([agility]);
  for (const part of [text.add, '+7 Agility', text.ask, text.pieceLevel(35), 'Formula:'])
    assert.ok(html.includes(part), part);
  assert.ok(!/<details[^>]* open/.test(html));
  const unknown = show([agility], worn('HANDS', ['Enchanted: Something new']));
  assert.ok(unknown.includes(text.others) && unknown.includes(text.notCompared));
  assert.ok(!unknown.includes(text.better));
  assert.ok(show([agility], worn('HANDS'), hero({ weakSlots: ['HANDS'] })).includes(text.replaceFirst));
  assert.equal(show([]), '');
  const hard = formula('Agility +20', { stats: { agility: 20 }, skill: 300 });
  const later = show([hard], worn('HANDS'), hero({ level: 27 }));
  for (const part of [text.others, en.upgrades.groups.later, 'From level 35', text.skill(300)])
    assert.ok(later.includes(part), part);
  assert.ok(!later.includes(text.add));
});

test('reads the skill of a recipe from its page and its formula', () => {
  const row = (made: string, skill: string) =>
    `<tr><td><span>${made}</span></td><td>${skill}</td><td><a data-item="9">Formula</a></td></tr>`;
  const page = [
    row('<span class="zk-name zk-ench">Enchant Gloves<small>+5</small></span>', '<b class="zk-t-o">140</b><i class="zk-t-y">165</i>'),
    row('<a data-item="15564"><span class="zk-name zk-q1">Miner&#x27;s Kit</span></a>', '<b class="zk-t-o">225</b>'),
    row('<span class="zk-name zk-q1">No skill</span>', ''),
  ].join('');
  assert.deepEqual(recipesIn(page), [
    { name: 'Enchant Gloves', skill: 140 },
    { name: "Miner's Kit", skill: 225, item: 15564 },
  ]);
  assert.deepEqual(
    [...formulaSkills([
      { Display_lang: 'Formula: Enchant Boots', RequiredSkillRank: '210' },
      { Display_lang: 'Pattern: Boots', RequiredSkillRank: '100' },
      { Display_lang: 'Worn Boots', RequiredSkillRank: '0' },
    ])],
    [['Enchant Boots', 210]],
  );
});

test('client tables keep cells with quotes, commas and line breaks', () => {
  assert.deepEqual(parseTable('ID,Text,Last\r\n1,"a, ""b""\nc",x\r\n2,,\r\n'), [
    { ID: '1', Text: 'a, "b"\nc', Last: 'x' },
    { ID: '2', Text: '', Last: '' },
  ]);
});
