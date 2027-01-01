import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { computedSteps } from '../shared/computed-steps';
import { rate, type LootItem } from '../shared/dungeon-loot';
import lootCatalog from '../shared/loot-catalog.json';
import type { GearItem } from '../shared/gear-upgrades';
import { playstylesFor } from '../shared/playstyles';
import { lossesBeyond, lostBonuses, type LostBonus } from '../shared/set-bonuses';
import type { Character, EquipmentItem, ItemSetInfo } from '../shared/types';
import { itemDetails } from './blizzard';
import { SetLossDetail, SetLossMark } from '../src/components/SetLoss';
import { SlotUpgradeList } from '../src/components/SlotUpgrades';
import { en } from '../src/locales/en';

const BONUSES: ItemSetInfo['effects'] = [
  { text: 'Set: +8 All Resistances.', active: true, pieces: 2 },
  { text: 'Set: +30 Attack Power.', active: true, pieces: 3 },
  { text: '(4) Set: +15 Strength.', active: false, pieces: 4 },
];
const wornSet = (equipped: number, effects = BONUSES): ItemSetInfo => ({
  name: 'Test Armor', equipped, effects,
  items: ['Helm', 'Mantle', 'Tunic', 'Belt'].map((name, index) => ({
    name: `Test ${name}`, equipped: index < equipped,
  })),
});
const worn = (slot: string, set?: ItemSetInfo): EquipmentItem => ({
  id: slot.length, slot, slotName: slot, name: `Worn ${slot}`, quality: 'UNCOMMON', itemLevel: 20, stats: [],
  enchantments: [], details: { lines: [{ text: '+1 Agility' }], spells: [], requirements: [], set },
});
const lost = (...args: Parameters<typeof lostBonuses>) =>
  lostBonuses(...args).flatMap(({ effects }) => effects);

test('a swap loses only the bonuses the remaining pieces no longer reach', () => {
  const three = wornSet(3);
  assert.deepEqual(lostBonuses([worn('HEAD', three)], ['New Helm']), [
    { set: 'Test Armor', effects: ['+30 Attack Power.'] },
  ]);
  assert.deepEqual(lost([worn('HEAD', three), worn('SHOULDER', three)], []), [
    '+8 All Resistances.', '+30 Attack Power.',
  ]);
  assert.deepEqual(lost([worn('HEAD', wornSet(4, BONUSES.slice(0, 1)))], []), []);
  assert.deepEqual(lost([worn('HEAD')], ['New Helm']), []);
});

test('another piece of the same set keeps the bonus', () => {
  assert.deepEqual(lost([worn('HEAD', wornSet(3))], ['Test Belt']), []);
});

test('nothing is claimed when the number of pieces is unknown', () => {
  const effects = [{ text: 'Set: +8 All Resistances.', active: true }];
  assert.deepEqual(lost([worn('HEAD', wornSet(2, effects))], []), []);
});

test('the server keeps how many pieces each bonus needs', () => {
  const read = (effects: object[]) =>
    itemDetails({
      set: { item_set: { name: 'Test Armor' }, items: [{ item: { name: 'Helm' }, is_equipped: true }], effects },
    } as unknown as Parameters<typeof itemDetails>[0]).set!.effects;
  assert.deepEqual(
    read([
      { display_string: 'Set: One.', required_count: 1, is_active: true },
      { display_string: '(3) Set: Three.' },
      { display_string: 'Set: Unknown.', is_active: true },
    ]),
    [
      { text: 'Set: One.', active: true, pieces: 1 },
      { text: '(3) Set: Three.', active: false, pieces: 3 },
      { text: 'Set: Unknown.', active: true },
    ],
  );
});

const helm: LootItem = {
  name: 'New Helm', quality: 'RARE', itemLevel: 60, requiredLevel: 55, slot: 'Head',
  type: 'Leather', icon: 'x.jpg', stats: { agility: 20 }, details: {},
};
const rogue = (equipment: EquipmentItem[]) =>
  ({ class: 'Rogue', level: 60, equipment, specialization: null }) as unknown as Character;
const ratingFor = (equipment: EquipmentItem[], piece = helm) =>
  rate({ item: 900, bosses: [] }, piece, rogue(equipment), playstylesFor('Rogue')[0]);

const markup = (lost: LostBonus[]) =>
  renderToStaticMarkup(<><SetLossMark lost={lost} /><SetLossDetail lost={lost} /></>);

test('the lists mark an upgrade that loses a bonus and name it when opened', () => {
  const html = markup(ratingFor([worn('HEAD', wornSet(3))]).lostBonuses);
  assert.ok(html.includes(en.dungeons.losesSet));
  assert.match(html, /Test Armor/);
  assert.match(html, /\+30 Attack Power\./);
  assert.ok(!html.includes('+8 All Resistances'));
  assert.equal(markup(ratingFor([worn('HEAD')]).lostBonuses), '');
});

test('a slot list says once what changing the worn piece loses', () => {
  const upgrade = (sources: GearItem['sources']): GearItem => ({ ...helm, sources });
  const list = (set?: ItemSetInfo) =>
    renderToStaticMarkup(
      <SlotUpgradeList
        chosen={null}
        onChoose={() => {}}
        zone={null}
        onZone={() => {}}
        slot="HEAD"
        catalog={{
          build: '1', generatedAt: '2026-12-31T00:00:00.000Z', quests: {}, dungeons: {},
          suffixes: {}, sets: {},
          items: { 900: upgrade([{ kind: 'world' }]), 901: upgrade([{ kind: 'world' }]) },
        }}
        character={{ ...rogue([worn('HEAD', set)]), professions: [], questsInProgress: [] }}
        style={playstylesFor('Rogue')[0]}
        collected={new Set()}
        goals={[]}
        onGoals={() => undefined}
      />,
    );
  const html = list(wornSet(3));
  assert.equal(html.split('New Helm</span>').length - 1, 2);
  assert.equal(html.split('+30 Attack Power.').length - 1, 1);
  assert.ok(!html.includes(en.dungeons.losesSet));
  assert.ok(!list().includes('+30 Attack Power.'));
});

test('a two-hander that breaks more than the worn weapon does is still marked', () => {
  const known = [{ set: 'A', effects: ['One.'] }];
  assert.deepEqual(lossesBeyond(known, known), []);
  const more = [{ set: 'A', effects: ['One.', 'Two.'] }, { set: 'B', effects: ['Three.'] }];
  assert.deepEqual(lossesBeyond(more, known), more);
});

test('the plan says when equipping a collected piece loses a set bonus', () => {
  const [mantle] = Object.entries(lootCatalog.items).find(([, { name }]) => name === 'Feline Mantle')!;
  const step = (set?: ItemSetInfo, language: 'en' | 'es' = 'en') =>
    computedSteps(
      {
        ...rogue([worn('SHOULDER', set)]), level: 25, race: 'Human', faction: 'Alliance',
        professions: [], questsInProgress: [], stats: [],
        specialization: {
          name: 'Combat', spentPoints: 16, totalPoints: 16, unspentPoints: 0, talents: [],
          branches: [{ name: 'Combat', spentPoints: 16, talents: [] }],
        },
      } as unknown as Character,
      'dungeons', language, [], null, [Number(mantle)],
    ).find(({ id }) => id === 'equip-collected')!.action;
  assert.match(step(wornSet(2)).nextStep, /You would lose a set bonus from Test Armor\./);
  assert.match(step(wornSet(2)).note!, /You would lose a set bonus from Test Armor\./);
  assert.match(step(wornSet(2), 'es').note!, /Perderías un bono de conjunto de Test Armor\./);
  assert.ok(!step().nextStep.includes('set bonus'));
});
