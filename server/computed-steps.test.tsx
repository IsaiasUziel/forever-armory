import assert from 'node:assert/strict';
import test from 'node:test';
import lootCatalog from '../shared/loot-catalog.json';
import { renderToStaticMarkup } from 'react-dom/server';
import { computedSteps, talentsComplete } from '../shared/computed-steps';
import { spellBooks } from '../scripts/spell-books';
import { reviewLevelingQuests, withQuestReference } from '../shared/quest-catalog';
import { attunementProgress } from '../shared/endgame';
import type { Character, EquipmentItem, GuideAction, GuideRequest, SelectedSpell, Specialization } from '../shared/types';
import { PlanView } from '../src/components/PlanView';
import { buildGuideContext, normalizeGuide } from './guide';

const GEAR = [
  'HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET',
  'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2', 'MAIN_HAND', 'OFF_HAND',
];
const UNBEATABLE = ['+500 Intellect', '+500 Strength', '+500 Spell Power'];
const gear = (change: (slot: string) => Partial<EquipmentItem> = () => ({})) =>
  GEAR.map((slot) => ({
    slot, name: `${slot} item`, quality: 'RARE', enchantments: ['Enchanted: Crusader'], stats: UNBEATABLE,
    ...change(slot),
  })) as unknown as EquipmentItem[];

const build = (extra: Partial<Specialization> = {}): Specialization => ({
  name: 'Holy', spentPoints: 48, totalPoints: 51, unspentPoints: 3, talents: [],
  branches: [
    { name: 'Holy', spentPoints: 31, talents: [] },
    { name: 'Protection', spentPoints: 0, talents: [] },
    { name: 'Retribution', spentPoints: 17, talents: [] },
  ],
  ...extra,
});

const hero = (extra: Partial<Character> = {}): Character => ({
  id: 1, slug: 'test-hero', name: 'Test', surname: 'Hero',
  region: 'us', level: 60, race: 'Undead', raceId: 5, class: 'Paladin', classId: 2,
  gender: 'MALE', faction: 'Horde', ruleset: 'Normal', averageItemLevel: null,
  equipment: gear((slot) => ({
    enchantments: [],
    ...(slot === 'CHEST' ? { quality: 'UNCOMMON' } : {}),
  })),
  stats: [], professions: [], questsInProgress: [], specialization: null,
  endgame: {
    reputations: null, pvp: null,
    attunement: attunementProgress('Horde', [], ["Warlord's Command"]),
  },
  media: {}, appearance: {}, source: 'blizzard',
  fetchedAt: '2026-12-23T00:00:00.000Z', warnings: [], ...extra,
});

const written = (extra: Partial<GuideAction>) => ({
  title: 'Something else', category: 'gear', priority: 'medium', reason: 'AI reason',
  nextStep: 'AI step', trainer: null, location: null, evidence: 'character-data',
  sourceIds: [], ...extra,
});
const plan = (actions: unknown[], notes: object = {}, missingInformation: string[] = []) => {
  const character = hero();
  return normalizeGuide(
    { summary: 'Summary', actions, missingInformation, computedSteps: notes },
    'model', character, '', 'es', computedSteps(character, 'raids', 'es'),
  );
};
const ids = (character: Character, goal: GuideRequest['goal'] = 'raids') =>
  computedSteps(character, goal, 'en').map(({ id }) => id);

test('raid steps cover gear, the next attunement quest, and the smallest raid', () => {
  const steps = computedSteps(hero(), 'raids', 'es');
  assert.deepEqual(steps.map(({ id }) => id), ['enchant', 'upgrade', 'attunement', 'first-raid']);
  const [enchant, upgrade, attunement, raid] = steps.map(({ action }) => action);
  assert.equal(enchant.title, 'Encanta 7 piezas de equipo');
  assert.match(enchant.nextStep, /^Sin encantamiento: Cabeza \(HEAD item\)/);
  assert.match(enchant.nextStep, /Deja estas para cuando las reemplaces.*Pecho/);
  assert.equal(
    upgrade.nextStep,
    'Por debajo de calidad rara: Pecho (CHEST item). Compara los atributos antes de reemplazar una pieza.',
  );
  assert.match(attunement.nextStep, /Warlord's Command.*Lower Blackrock Spire/);
  assert.match(raid.title, /The Barrow Deeps/);
  assert.match(raid.nextStep, /10 jugadores.*cada martes a las 7:00 PST/);
});

test('the enchant step names the pick of each slot and skips slots without one', () => {
  const [{ action }] = computedSteps(hero(), 'raids', 'en');
  const [keep, later] = action.groups!;
  assert.ok(keep.entries.every(({ detail }) => /^.+: .+$/.test(detail ?? '')));
  assert.equal(
    keep.entries.find(({ name }) => name === 'WRIST item')?.detail,
    'Enchant Bracer - Healing Power: Healing Spells +24',
  );
  assert.ok(!keep.entries.some(({ name }) => name === 'BACK item'));
  assert.ok(later.entries.every(({ detail }) => !detail));
  assert.match(action.note ?? '', /cannot compare effects/);
  assert.equal(action.evidence, 'needs-verification');
});

test('steps are skipped when there is nothing to do or nothing is known', () => {
  assert.deepEqual(ids(hero({ level: 59 })), []);
  assert.deepEqual(ids(hero(), 'pvp'), ['enchant', 'upgrade']);
  assert.deepEqual(ids(hero({ equipment: gear() })), ['attunement', 'first-raid']);
  assert.deepEqual(ids(hero({ equipment: [], endgame: undefined })), ['first-raid']);
  const attunement = attunementProgress('Horde', ['Blood of the Black Dragon Champion'], []);
  assert.deepEqual(
    ids(hero({ equipment: gear(), endgame: { reputations: null, pvp: null, attunement } })),
    ['first-raid'],
  );
});

test('free talent points become a step for every goal', () => {
  const [step] = computedSteps(hero({ specialization: build() }), 'pvp', 'es');
  assert.equal(step.id, 'talents');
  assert.equal(step.action.title, 'Gasta 3 puntos de talento');
  assert.match(step.action.nextStep, /^Reparto actual: Holy 31, Retribution 17\. La pestaña Talentos/);
  assert.match(step.action.nextStep, /confírmalo en el juego/);
  const [single] = computedSteps(
    hero({ specialization: build({ unspentPoints: 1, branches: [] }) }), 'raids', 'en',
  );
  assert.equal(single.action.title, 'Spend 1 talent point');
  assert.match(single.action.nextStep, /^The Talents tab/);
});

test('there is no talent step when points are spent or unknown', () => {
  for (const extra of [
    { specialization: build({ unspentPoints: 0 }) },
    { specialization: build({ unspentPoints: null }) },
    { specialization: null },
  ])
    assert.ok(!ids(hero(extra)).includes('talents'));
});

test('only a known, fully spent build settles talents', () => {
  const settled = (extra: Partial<Character>) => talentsComplete(hero(extra));
  assert.equal(settled({ specialization: build({ unspentPoints: 0 }) }), true);
  assert.equal(settled({ specialization: build({ unspentPoints: null }) }), false);
  assert.equal(settled({ specialization: build() }), false);
  assert.equal(settled({ specialization: null }), false);
});

test('settled talents drop generic advice without leaving the plan empty', () => {
  const character = hero({ equipment: gear() });
  const review = (actions: unknown[], withoutTalents: boolean) =>
    normalizeGuide(
      { summary: 'Summary', actions, missingInformation: [] },
      'model', character, '', 'en', [], withoutTalents,
    ).actions.map(({ title }) => title);
  const talents = written({ title: 'Review your build', category: 'talents' });
  assert.deepEqual(review([talents, written({})], true), ['Something else']);
  assert.deepEqual(review([talents, written({})], false), ['Review your build', 'Something else']);
  assert.deepEqual(review([talents], true), ['Review your build']);
});

const leveler = (extra: Partial<Character> = {}) =>
  hero({
    level: 25, race: 'Dwarf', class: 'Shaman', faction: 'Alliance', endgame: undefined,
    specialization: {
      name: 'Elemental Combat', spentPoints: 16, totalPoints: 16, unspentPoints: 0, talents: [],
      branches: [{ name: 'Elemental Combat', spentPoints: 16, talents: [] }],
    },
    questsInProgress: [
      { id: 166, name: 'The Defias Brotherhood', area: 'The Deadmines', experience: 6200 },
      { id: 91, name: "Solomon's Law", area: 'Redridge Mountains', experience: 1850 },
      { id: 128, name: 'Blackrock Bounty', area: 'Redridge Mountains', experience: 2000 },
      { id: 4, name: 'Call of Water' },
    ],
    ...extra,
  });
const step = (character: Character, id: string, goal: GuideRequest['goal'] = 'leveling') =>
  computedSteps(character, goal, 'en').find((entry) => entry.id === id)?.action;

test('leveling steps name only ranks and quests the data supports', () => {
  assert.deepEqual(ids(leveler(), 'leveling'), ['training', 'dungeon-quests', 'quests']);
  const training = step(leveler(), 'training')!;
  assert.match(training.nextStep, /newest first: Earth Shock rank 4, .*Lightning Bolt rank 4/);
  assert.match(training.nextStep, /Not available yet: Lightning Bolt rank 5 \(level 26\)/);
  assert.ok(!training.nextStep.includes('Chain Lightning'));
  assert.equal(training.evidence, 'needs-verification');
  assert.equal(training.trainer, 'Eldrun Stormbreaker');
  const quests = step(leveler(), 'quests')!;
  assert.equal(quests.title, 'Work on your 2 quests in Redridge Mountains');
  assert.equal(
    quests.nextStep,
    "They add up to about 3,850 experience at your level, highest first: Blackrock Bounty, Solomon's Law.",
  );
  assert.equal(quests.location, 'Redridge Mountains');
  assert.equal(quests.evidence, 'needs-verification');
  const dungeon = step(leveler(), 'dungeon-quests')!;
  assert.equal(dungeon.title, 'Finish your quest in The Deadmines with a group');
  assert.equal(
    dungeon.nextStep,
    'The Defias Brotherhood gives about 6,200 experience at your level.',
  );
});

test('leveling steps depend on the goal and on having something to say', () => {
  assert.deepEqual(ids(leveler(), 'dungeons'), ['training', 'dungeon-quests']);
  assert.deepEqual(ids(leveler(), 'pvp'), ['training']);
  assert.deepEqual(ids(leveler({ specialization: null, questsInProgress: [] }), 'leveling'), []);
  const worthless = [{ id: 0, name: 'Alone', area: 'Westfall' }];
  assert.ok(!ids(leveler({ questsInProgress: worthless }), 'leveling').includes('quests'));
  const free = { ...leveler().specialization!, spentPoints: 14, unspentPoints: 2 };
  assert.deepEqual(
    ids(leveler({ specialization: free }), 'leveling'),
    ['talents', 'training', 'dungeon-quests', 'quests'],
  );
});

const onQuests = (level: number, ...quests: Character['questsInProgress']) =>
  reviewLevelingQuests({ level, questsInProgress: quests });
const unlisted = (name: string, area: string, experience: number) =>
  ({ id: 0, name, area, experience });

test('the zone with the most experience wins over the one with the most quests', () => {
  const { zone } = onQuests(
    25,
    unlisted('One', 'Westfall', 100), unlisted('Two', 'Westfall', 100),
    unlisted('Three', 'Darkshore', 900),
  );
  assert.deepEqual(zone, { name: 'Darkshore', experience: 900, quests: [{ name: 'Three', experience: 900 }], elite: [] });
});

test('quests too hard or too easy for the character do not make a place worth the trip', () => {
  const bounty = { id: 128, name: 'Blackrock Bounty', area: 'Redridge Mountains', experience: 2000 };
  const at = (level: number) => onQuests(level, bounty).zone?.experience ?? 0;
  assert.deepEqual([20, 21, 25, 30, 31, 32, 33].map(at), [0, 2000, 2000, 2000, 1600, 1200, 0]);
});

test('elite quests are named without adding their experience', () => {
  const gathilzogg = {
    id: 169, name: "WANTED: Gath'Ilzogg", area: 'Redridge Mountains', experience: 2650,
  };
  assert.equal(onQuests(25, gathilzogg).zone, null);
  const { zone } = onQuests(25, gathilzogg, ...leveler().questsInProgress);
  assert.equal(zone?.experience, 3850);
  assert.deepEqual(zone?.elite.map(({ name }) => name), ["WANTED: Gath'Ilzogg"]);
});

test('easy quests in the chosen place add their reduced experience', () => {
  const bandanas = {
    id: 214, name: 'Red Silk Bandanas', area: 'The Deadmines', experience: 2950,
  };
  assert.equal(onQuests(25, bandanas).dungeon, null);
  const { dungeon } = onQuests(25, bandanas, ...leveler().questsInProgress);
  assert.equal(dungeon?.experience, 7675);
  assert.deepEqual(dungeon?.quests.map(({ name }) => name), ['The Defias Brotherhood', 'Red Silk Bandanas']);
});

test('a quest counts where its work happens, not where the log files it', () => {
  const tower = {
    id: 973, name: 'The Tower of Althalaxx', area: 'Darkshore', experience: 1950,
  };
  const journey = {
    id: 1056, name: 'Journey to Stonetalon Peak', area: 'Ashenvale', experience: 675,
  };
  assert.equal(onQuests(22, tower).zone?.name, 'Ashenvale');
  assert.equal(onQuests(22, journey).zone?.name, 'Stonetalon Mountains');
});

test('a quest whose Blizzard details are missing still counts', () => {
  const { zone, dungeon } = onQuests(
    25, { id: 128, name: 'Blackrock Bounty' }, { id: 166, name: 'The Defias Brotherhood' },
  );
  assert.equal(zone?.name, 'Redridge Mountains');
  assert.equal(zone?.experience, 2000);
  assert.equal(dungeon?.name, 'The Deadmines');
});

test('ranks the player confirmed are not checked again', () => {
  const next = (rank: number) =>
    computedSteps(leveler(), 'leveling', 'en', [
      { key: 'shaman-earth-shock', name: 'Earth Shock', rank, source: 'player-reported' },
    ])[0].action.nextStep;
  assert.ok(!next(4).includes('Earth Shock rank 4'));
  assert.ok(next(3).includes('Earth Shock rank 4'));
});

test('the training step names the reference trainer when there is one', () => {
  const paladin = leveler({
    class: 'Paladin',
    specialization: {
      name: 'Holy', spentPoints: 16, totalPoints: 16, unspentPoints: 0, talents: [],
      branches: [{ name: 'Holy', spentPoints: 16, talents: [] }],
    },
  });
  const training = step(paladin, 'training')!;
  assert.equal(training.trainer, 'Brandur Ironhammer');
  assert.equal(training.location, 'Ironforge');
  assert.deepEqual(training.sourceIds, ['forever-spellbook', 'forever-trainers']);
});

const rogue = (level: number) =>
  hero({
    level, class: 'Rogue', classId: 4, race: 'Troll', raceId: 8,
    specialization: {
      name: 'Subtlety', spentPoints: 51, totalPoints: 51, unspentPoints: 0, talents: [],
      branches: [{ name: 'Subtlety', spentPoints: 51, talents: [] }],
    },
  });

test('at the cap the training step lists only the latest ranks a trainer teaches', () => {
  const [training] = computedSteps(rogue(60), 'pvp', 'es').filter(({ id }) => id === 'training');
  const { title, reason, nextStep, priority, trainer, groups } = training.action;
  assert.equal(title, 'Revisa tus últimos rangos de hechizos');
  assert.match(reason, /del nivel 51 al 60/);
  assert.equal(priority, 'medium');
  assert.equal(trainer, 'Gest');
  assert.match(nextStep, /Backstab rango 8/);
  assert.match(nextStep, /con un libro: .*Backstab rango 9 \(Handbook of Backstab IX\)/);
  assert.match(nextStep, /Instant Poison VI[,.]/);
  assert.ok(!nextStep.includes('Evasion'));
  assert.deepEqual(groups!.map((group) => group.title), [
    'Búscalos en tu libro de hechizos', 'Se aprenden con un libro',
  ]);
});

test('confirmed ranks leave the training step at the cap', () => {
  const listed = (reported: SelectedSpell[]) =>
    computedSteps(rogue(60), 'pvp', 'en', reported).find(({ id }) => id === 'training')?.action;
  const spells = listed([])!.groups!.flatMap(({ entries }) => entries);
  const reported = (entries: typeof spells) =>
    entries.map(({ name, spell }): SelectedSpell => ({ name, ...spell!, source: 'player-reported' }));
  assert.ok(!listed(reported(spells.filter(({ name }) => name === 'Backstab')))!.nextStep.includes('Backstab'));
  assert.equal(listed(reported(spells)), undefined);
});

test('ranks from books never count as coming soon from the trainer', () => {
  const { nextStep } = computedSteps(rogue(56), 'pvp', 'en').find(({ id }) => id === 'training')!.action;
  assert.match(nextStep, /Not available yet: .*rank/);
  assert.ok(!nextStep.includes('Backstab rank 9') && !nextStep.includes('Eviscerate rank 9'));
});

test('a spell book is an item above common quality that teaches the spell', () => {
  const books = spellBooks(
    [
      { ID: '1', OverallQualityID: '3', Display_lang: 'Handbook' },
      { ID: '2', OverallQualityID: '1', Display_lang: 'Leftover' },
      { ID: '3', OverallQualityID: '2', Display_lang: 'Grimoire' },
    ],
    [
      { ID: '11', TriggerType: '6', SpellID: '100' },
      { ID: '12', TriggerType: '6', SpellID: '200' },
      { ID: '13', TriggerType: '0', SpellID: '300' },
    ],
    [
      { ItemID: '1', ItemEffectID: '11' }, { ItemID: '2', ItemEffectID: '12' },
      { ItemID: '3', ItemEffectID: '13' },
    ],
    [{ SpellID: '300', Effect: '36', EffectTriggerSpell: '301' }],
  );
  assert.deepEqual([...books], [[100, 'Handbook'], [301, 'Grimoire']]);
});

test('below the cap only advice on the same subject is dropped', () => {
  const character = leveler({
    professions: [{ id: 1, name: 'Leatherworking', kind: 'primary', tiers: [] }],
  });
  const guide = normalizeGuide(
    {
      summary: 'Summary',
      actions: [
        { title: 'Verificar y entrenar rangos de hechizos principales', category: 'training' },
        { title: 'Completar misiones en Redridge Mountains y zonas cercanas', category: 'route' },
        { title: 'Entrenar el siguiente rango de Leatherworking', category: 'training' },
        { title: 'Termina The Defias Brotherhood en The Deadmines', category: 'route' },
        { title: 'Mejorar equipo con poder con hechizos', category: 'gear' },
      ].map((extra) => written(extra as Partial<GuideAction>)),
      missingInformation: [
        'Rangos de hechizos ya aprendidos.', 'Confirmar que no hay puntos de talento libres.',
      ],
    },
    'model', character, '', 'es', computedSteps(character, 'leveling', 'es'), true,
  );
  assert.deepEqual(guide.actions.map(({ title }) => title), [
    'Revisa tus hechizos principales de nivel 25',
    'Completa en grupo tu misión de The Deadmines',
    'Avanza tus 2 misiones de Redridge Mountains',
    'Entrenar el siguiente rango de Leatherworking',
    'Mejorar equipo con poder con hechizos',
  ]);
  assert.deepEqual(guide.missingInformation, ['Rangos de hechizos ya aprendidos.']);
});

const worn = (slot: string, id: number, subclass?: string) =>
  ({ id, slot, name: `${slot} item`, quality: 'UNCOMMON', enchantments: [], stats: UNBEATABLE,
    details: { subclass, lines: UNBEATABLE.map((text) => ({ text })), spells: [] },
  });
const wearing = (...pieces: ReturnType<typeof worn>[]) => [
  ...gear().filter(({ slot }) => !pieces.some((piece) => piece.slot === slot)),
  ...pieces,
] as unknown as EquipmentItem[];
const knowing = (...ids: number[]): Character['professions'] => [{
  id: 165, name: 'Leatherworking', kind: 'primary',
  tiers: [{
    name: 'Leatherworking', level: 150, max: 150,
    recipes: ids.map((id) => ({ id, name: `Recipe ${id}` })),
  }],
}];
const NOMAD_TROUSERS = 9756;
const DRYWEED_BELT = 15399;
const DISJOINTED_SHOES = 277226;
const FINE_LEATHER_BELT = 2172;
const FINE_LEATHER_BOOTS = 1359;
const DARK_LEATHER_BELT = 2175;
const TOUGHENED_LEATHER_GLOVES = 2179;
const AZURE_SILK_HOOD = 4850;
const HILLMANS_SHOULDERS = 2177;

test('the leveling gear step lists the pieces furthest behind by item level', () => {
  const upgrade = step(
    leveler({
      equipment: wearing(
        worn('LEGS', NOMAD_TROUSERS, 'Leather'),
        worn('WAIST', DRYWEED_BELT, 'Leather'),
        worn('FEET', DISJOINTED_SHOES, 'Leather'),
      ),
      professions: knowing(FINE_LEATHER_BELT, FINE_LEATHER_BOOTS),
    }),
    'upgrade',
  )!;
  assert.equal(upgrade.title, 'Improve 2 gear slots');
  assert.equal(
    upgrade.nextStep,
    'Furthest behind: Legs (LEGS item, item level 14), Waist (WAIST item, item level 14). No armor you can craft and wear now clearly beats the item level of what you have on. Compare the stats before replacing a piece.',
  );
  assert.equal(upgrade.evidence, 'needs-verification');
  assert.deepEqual(upgrade.sourceIds, ['forever-api', 'forever-items']);
});

test('the leveling gear step counts only the pieces it names', () => {
  const equipment = wearing(
    ...['CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS'].map((slot) => worn(slot, NOMAD_TROUSERS)),
  );
  const upgrade = step(leveler({ equipment }), 'upgrade')!;
  assert.equal(upgrade.title, 'Improve 3 gear slots');
  assert.equal(upgrade.nextStep.split('item level 14').length - 1, 3);
});

test('only recipes the character can use and that clearly help are named', () => {
  const next = (extra: Partial<Character>) =>
    step(
      leveler({ equipment: wearing(worn('WAIST', DRYWEED_BELT, 'Leather')), ...extra }), 'upgrade',
    )!.nextStep;
  const belt = knowing(FINE_LEATHER_BELT, DARK_LEATHER_BELT);
  assert.match(
    next({ professions: belt }),
    /recipes with a higher item level: Waist \(Dark Leather Belt, item level 25\)\./,
  );
  assert.ok(!next({ professions: belt, class: 'Mage' }).includes('Dark Leather Belt'));
  assert.ok(
    !next({
      professions: belt, equipment: wearing(worn('WAIST', DRYWEED_BELT, 'Mail')),
    }).includes('Dark Leather Belt'),
  );
  assert.ok(!next({ professions: [] }).includes('craft'));
  const unknownGloves = next({ professions: knowing(TOUGHENED_LEATHER_GLOVES) });
  assert.ok(!/Toughened|craft/.test(unknownGloves));
});

test('empty slots count only once pieces for them are common', () => {
  const equipment = gear().filter(
    ({ slot }) => !['HEAD', 'SHOULDER', 'NECK', 'TRINKET_1'].includes(slot),
  );
  assert.equal(step(leveler({ level: 20, equipment }), 'upgrade'), undefined);
  assert.match(step(leveler({ equipment }), 'upgrade')!.nextStep, /^Empty: Shoulders\. Compare/);
  const recipes = knowing(AZURE_SILK_HOOD, HILLMANS_SHOULDERS);
  assert.match(
    step(leveler({ equipment, professions: recipes }), 'upgrade')!.nextStep,
    /^Empty: Head, Shoulders\..*empty slots: Head \(Azure Silk Hood, item level 29\), Shoulders \(Hillman's Shoulders, item level 26\)\./,
  );
  assert.match(
    step(leveler({ level: 35, equipment, professions: recipes }), 'upgrade')!.nextStep,
    /^Empty: Head, Neck, Shoulders\..*Head \(Azure Silk Hood, item level 29\), Shoulders/,
  );
});

test('the leveling gear step replaces generic advice about new gear', () => {
  const character = leveler({ equipment: wearing(worn('LEGS', NOMAD_TROUSERS, 'Leather')) });
  const guide = normalizeGuide(
    {
      summary: 'Summary', missingInformation: [],
      actions: [
        written({ title: 'Mejora tu equipo con cuero y pieles recolectadas' }),
        written({ title: 'Fabrica guantes de cuero' }),
        written({ title: 'Repara tus piezas dañadas' }),
        written({ title: 'Sube Leatherworking para mejorar tu equipo', category: 'training' }),
      ],
    },
    'model', character, '', 'es', computedSteps(character, 'dungeons', 'es'),
  );
  assert.deepEqual(guide.actions.map(({ title }) => title), [
    'Revisa tus hechizos principales de nivel 25',
    'Mejora 1 espacio de equipo',
    'Completa en grupo tu misión de The Deadmines',
    'Repara tus piezas dañadas',
    'Sube Leatherworking para mejorar tu equipo',
  ]);
});

const without = (...slots: string[]) => gear().filter(({ slot }) => !slots.includes(slot));

test('the loot step names the dungeon that improves the most slots', () => {
  const character = leveler({
    questsInProgress: [], equipment: without('SHOULDER', 'WAIST', 'CHEST', 'LEGS', 'WRIST'),
  });
  const loot = step(character, 'dungeon-loot')!;
  assert.equal(loot.title, 'Run Shadowfang Keep for gear in 5 slots');
  assert.match(loot.nextStep, /^Best drop per slot for your playstyle, Elemental: /);
  assert.match(loot.nextStep, /Waist: Belt of Arugal \(Archmage Arugal\)/);
  assert.match(loot.nextStep, /The loot improves 1 more slot\. The entrance is in a zone of the opposing/);
  assert.equal(loot.location, 'Shadowfang Keep');
  assert.equal(loot.evidence, 'needs-verification');
  assert.deepEqual(loot.sourceIds, ['forever-api', 'forever-loot']);
  assert.ok(!step({ ...character, faction: 'Horde' }, 'dungeon-loot')!.nextStep.includes('opposing'));
});

test('the loot step leaves out what the player already collected', () => {
  const character = leveler({
    questsInProgress: [], equipment: without('SHOULDER', 'WAIST', 'CHEST', 'LEGS', 'WRIST'),
  });
  const [belt] = Object.entries(lootCatalog.items).find(([, { name }]) => name === 'Belt of Arugal')!;
  const loot = computedSteps(character, 'leveling', 'en', [], null, [Number(belt)])
    .find(({ id }) => id === 'dungeon-loot')!.action;
  assert.equal(loot.title, 'Run Shadowfang Keep for gear in 4 slots');
  assert.ok(!loot.nextStep.includes('Belt of Arugal'));
});

const lootId = (name: string) =>
  Number(Object.entries(lootCatalog.items).find(([, item]) => item.name === name)![0]);

test('collected pieces become a step to equip them and their slots stop being pending', () => {
  const character = leveler({ questsInProgress: [], equipment: without('SHOULDER') });
  const steps = (collected: number[], extra: Partial<Character> = {}, language: 'en' | 'es' = 'en') =>
    new Map(
      computedSteps({ ...character, ...extra }, 'dungeons', language, [], null, collected)
        .map(({ id, action }) => [id as string, action]),
    );
  const mantle = lootId('Feline Mantle');
  assert.match(steps([]).get('upgrade')!.nextStep, /^Empty: Shoulders\./);
  assert.equal(steps([]).get('equip-collected'), undefined);

  const equipped = steps([mantle]);
  const equip = equipped.get('equip-collected')!;
  assert.equal(equip.title, 'Equip 1 piece you collected');
  assert.match(equip.nextStep, /: Shoulders \(Feline Mantle\)\. If you no longer have/);
  assert.ok(!equipped.get('upgrade')?.nextStep.includes('Shoulders'));
  assert.equal(steps([mantle], {}, 'es').get('equip-collected')!.title, 'Equípate 1 pieza que ya recogiste');

  assert.equal(steps([mantle], { specialization: null }).get('equip-collected'), undefined);
  assert.equal(steps([mantle], { level: 10 }).get('equip-collected'), undefined);
});

test('the equip step replaces other advice about the same pieces', () => {
  const character = leveler({ questsInProgress: [], equipment: without('SHOULDER') });
  const steps = computedSteps(character, 'dungeons', 'es', [], null, [lootId('Feline Mantle')]);
  const guide = normalizeGuide(
    {
      summary: 'Summary', missingInformation: [],
      actions: [
        written({ title: 'Equipa las piezas que ya tienes en la bolsa' }),
        written({ title: 'Ponte Feline Mantle' }),
        written({ title: 'Repara tus piezas dañadas' }),
      ],
    },
    'model', character, '', 'es', steps,
  );
  assert.deepEqual(
    guide.actions.filter(({ computed }) => !computed).map(({ title }) => title),
    ['Repara tus piezas dañadas'],
  );
  assert.ok(guide.actions.some(({ title }) => title === 'Equípate 1 pieza que ya recogiste'));
});

test('the equip step opens the plan whatever the model decides', () => {
  const character = leveler({ questsInProgress: [], equipment: without('SHOULDER') });
  const steps = computedSteps(character, 'dungeons', 'en', [], null, [lootId('Feline Mantle')]);
  const urgent = written({ title: 'Repair your damaged pieces', priority: 'high' });
  const openings = [{ 'equip-collected': { priority: 'low', reason: 'Why' } }, {}].map((notes) =>
    normalizeGuide(
      { summary: 'Summary', missingInformation: [], actions: [urgent], computedSteps: notes },
      'model', character, '', 'en', steps,
    ).actions[0],
  );
  for (const { title, priority } of openings) {
    assert.equal(title, 'Equip 1 piece you collected');
    assert.equal(priority, 'high');
  }
  assert.equal(openings[0].reason, 'Why');
});

test('the loot step needs a playstyle, gear to compare, and more than one slot', () => {
  const equipment = without('SHOULDER', 'WAIST');
  assert.ok(step(leveler({ equipment }), 'dungeon-loot'));
  assert.equal(step(leveler({ equipment }), 'dungeon-loot', 'pvp'), undefined);
  assert.equal(step(leveler({ equipment, specialization: null }), 'dungeon-loot'), undefined);
  assert.equal(step(leveler({ equipment: [] }), 'dungeon-loot'), undefined);
  assert.equal(step(leveler({ equipment: without('SHOULDER') }), 'dungeon-loot'), undefined);
  const picked = computedSteps(
    leveler({ equipment, specialization: null }), 'leveling', 'en', [], 'restoration',
  ).find(({ id }) => id === 'dungeon-loot')?.action;
  assert.match(picked!.nextStep, /your playstyle, Restoration:/);
});

test('loot of the quest dungeon is added to its step instead of a second trip', () => {
  const uldaman = {
    id: 0, name: 'The Platinum Discs', area: 'Uldaman', experience: 5000,
  };
  const character = leveler({
    level: 45, class: 'Hunter', questsInProgress: [uldaman], specialization: null,
    equipment: without('RANGED', 'LEGS', 'FEET', 'SHOULDER'),
  });
  assert.ok(!ids(character, 'dungeons').includes('dungeon-loot'));
  const quests = step(character, 'dungeon-quests', 'dungeons')!;
  assert.match(quests.nextStep, /experience at your level\. Uldaman also drops gear for your playstyle/);
  assert.ok(quests.sourceIds.includes('forever-loot'));
});

test('the loot step replaces other advice about dungeon gear', () => {
  const character = leveler({ questsInProgress: [], equipment: without('SHOULDER', 'WAIST') });
  const steps = computedSteps(character, 'dungeons', 'es');
  const guide = normalizeGuide(
    {
      summary: 'Summary', missingInformation: [],
      actions: [
        written({ title: 'Haz mazmorras para conseguir mejor equipo', category: 'route' }),
        written({ title: 'Busca hombreras en Shadowfang Keep' }),
        written({ title: 'Repara tus piezas dañadas' }),
      ],
    },
    'model', character, '', 'es', steps,
  );
  assert.deepEqual(
    guide.actions.filter(({ computed }) => !computed).map(({ title }) => title),
    ['Repara tus piezas dañadas'],
  );
});

test('AI may order and explain computed steps but not change their facts', () => {
  const guide = plan([], {
    'first-raid': { title: 'Molten Core', location: 'Elsewhere', priority: 'low', reason: 'Raid' },
    enchant: { title: 'Enchant 99', nextStep: 'Wrong', priority: 'medium', reason: 'Enchant' },
    attunement: { nextStep: 'Wrong', priority: 'high', reason: 'Why' },
    upgrade: { priority: 'medium', reason: 'Upgrade' },
  });
  assert.deepEqual(guide.actions.map(({ title }) => title), [
    "Avanza hacia Onyxia's Lair: Warlord's Command",
    'Encanta 7 piezas de equipo',
    'Mejora 1 espacio de equipo',
    'Prepara tu primera banda: The Barrow Deeps',
  ]);
  assert.equal(guide.actions[0].reason, 'Why');
  assert.ok(guide.actions.every((action) => action.computed));
  assert.ok(!JSON.stringify(guide).includes('Wrong'));
  assert.ok(!('computedSteps' in guide));
});

test('steps the AI skips are added and its own versions are dropped', () => {
  const guide = plan(
    [
      written({ title: 'Verificar y entrenar hechizos clave de sanación', category: 'training', priority: 'high' }),
      written({ title: 'Encantar o mejorar equipo sin encantamientos y piezas poco comunes' }),
      written({ title: 'Completar la cadena de misiones para la attunement de Onyxia', category: 'route' }),
      written({ title: 'Aprovechar tus profesiones de Minería e Ingeniería', priority: 'low' }),
    ],
    { enchant: { priority: 'medium', reason: 'Why' }, invented: { priority: 'high', reason: 'Made up' } },
    ['Ubicación actual del personaje.', 'Estado exacto de encantamientos y mejoras posibles en el equipo actual.'],
  );
  assert.equal(guide.actions.filter((action) => action.computed).length, 4);
  assert.deepEqual(
    guide.actions.filter((action) => !action.computed).map(({ title }) => title),
    [
      'Verificar y entrenar hechizos clave de sanación',
      'Aprovechar tus profesiones de Minería e Ingeniería',
    ],
  );
  assert.ok(!JSON.stringify(guide).includes('Made up'));
  assert.deepEqual(guide.missingInformation, ['Ubicación actual del personaje.']);
});

test('the model receives computed steps only when there are some', () => {
  const request: GuideRequest = {
    character: { region: 'us', name: 'Test', surname: 'Hero' },
    goal: 'raids', spellRanks: [], location: '', budgetGold: null, question: '', language: 'en',
  };
  assert.equal(buildGuideContext(request, hero()).computedSteps?.length, 4);
  assert.ok(!('computedSteps' in buildGuideContext(request, hero({ level: 59 }))));
});

test('the plan marks which steps the app worked out', () => {
  const render = (actions: GuideAction[]) =>
    renderToStaticMarkup(
      <PlanView
        plan={{
          guide: { ...plan([written({})]), actions },
          goal: 'raids', language: 'en', level: 60, done: [], savedAt: 0,
        }}
        character={hero()}
        talents={null}
        catalog={null}
        headingRef={{ current: null }}
        onChange={() => undefined}
      />,
    );
  const { actions } = plan([written({})]);
  assert.equal(render(actions).split('Worked out by the app').length - 1, 4);
  assert.ok(!render(actions.filter((action) => !action.computed)).includes('orks out'));
});

const checklist = (actions: GuideAction[], character: Character) =>
  renderToStaticMarkup(
    <PlanView
      plan={{
        guide: { ...plan([written({})]), actions },
        goal: 'leveling', language: 'en', level: 25, done: [], savedAt: 0,
      }}
      character={character}
      talents={null}
      catalog={null}
      headingRef={{ current: null }}
      onChange={() => undefined}
    />,
  );

test('steps list each spell, quest and drop apart from the text the model reads', () => {
  const character = leveler({ equipment: without('SHOULDER', 'CHEST') });
  const training = step(character, 'training')!;
  assert.deepEqual(
    training.groups!.map(({ title }) => title),
    ['Look for these in your spellbook', 'Not available yet'],
  );
  assert.ok(training.groups!.flatMap(({ entries }) => entries).every(({ icon, spell }) => icon && spell));
  const dungeon = step(character, 'dungeon-quests')!;
  assert.deepEqual(dungeon.groups![0], {
    title: 'About 6,200 XP in total at your level',
    entries: [{ name: 'The Defias Brotherhood', detail: '6,200 XP' }],
  });
  const [drop] = dungeon.groups![1].entries;
  assert.match(drop.icon!, /^https:\/\/render\.worldofwarcraft\.com\/.+\.jpg$/);
  assert.equal(drop.item!.name, drop.name);
  assert.deepEqual(dungeon.links, [
    { tab: 'quests' },
    { tab: 'dungeons', dungeon: { id: 'the-deadmines', name: 'The Deadmines' } },
  ]);
});

test('the quest step links its dungeon even when nothing there improves the gear', () => {
  assert.deepEqual(step(leveler(), 'dungeon-quests')!.groups!.length, 1);
  assert.equal(step(leveler(), 'dungeon-quests')!.links![1].dungeon?.id, 'the-deadmines');
  const monastery = { id: 0, name: 'Relics', area: 'Scarlet Monastery', experience: 900 };
  assert.deepEqual(
    step(leveler({ level: 35, questsInProgress: [monastery] }), 'dungeon-quests')!.links,
    [{ tab: 'quests' }],
  );
});

test('a step of the plan links to the right dungeon', () => {
  const character = leveler({ equipment: without('SHOULDER', 'CHEST') });
  const html = checklist(computedSteps(character, 'leveling', 'en').map(({ action }) => action), character);
  assert.match(html, /href="\/us\/test-hero\/dungeons#the-deadmines"/);
  assert.ok(!html.includes('They add up to'));
});

test('a plan saved before the lists existed still shows its text', () => {
  const { groups: _groups, note: _note, links: _links, ...saved } = step(leveler(), 'dungeon-quests')!;
  assert.match(checklist([saved], leveler()), /The Defias Brotherhood gives about 6,200 experience/);
});

test('advice about the class trainer is dropped in any category', () => {
  const steps = computedSteps(leveler(), 'leveling', 'es');
  const covered = (title: string) =>
    steps.some(({ covers }) => covers({ title, category: 'route' }));
  assert.ok(covered('Confirma el instructor de Hunter en Forever'));
  assert.ok(covered('Find your class trainer in Ironforge'));
  assert.ok(!covered('Visita al instructor de Leatherworking'));
  assert.ok(!covered('Aprende otra arma con el instructor de armas'));
  assert.ok(!covered('Ahorra para el instructor de monta y montura'));
  assert.ok(!covered('Learn First Aid from a trainer'));
});

test('a quest step links its dungeon when only its bosses and quests are known', () => {
  const character = leveler({
    level: 42,
    questsInProgress: [{ id: 0, name: 'Eye', area: "Krol'dok Stronghold", experience: 900 }],
  });
  assert.equal(step(character, 'dungeon-quests')!.links![1].dungeon?.id, 'kroldok-stronghold');
});

test('advice that repeats a gear step in other words is dropped', () => {
  const character = leveler({
    questsInProgress: [], equipment: without('SHOULDER', 'WAIST', 'CHEST', 'LEGS', 'WRIST'),
  });
  const steps = computedSteps(character, 'leveling', 'en');
  const covered = (title: string, category: GuideAction['category']) =>
    steps.some(({ covers }) => covers({ title, category }));
  assert.ok(covered('Run Shadowfang Keep for gear', 'route'));
  assert.ok(covered('Mejora anillo, pecho y cuello comparando atributos', 'gear'));
  assert.ok(covered('Compare and swap your Light Leather Pants', 'gear'));
  assert.ok(covered('Prepara la entrada a Shadowfang Keep', 'route'));
  assert.ok(covered('Find a group for Shadowfang Keep', 'route'));
  assert.ok(!covered('Prepara la entrada a Wailing Caverns', 'route'));
  assert.ok(!covered('Move your points before Shadowfang Keep', 'talents'));
  assert.ok(!covered('Completa tu misión de Shadowfang Keep', 'route'));
  assert.ok(!covered('Turn in your letter near Shadowfang Keep', 'route'));
  assert.ok(!covered('Mejora tu Cooking con lo que recoges', 'route'));
});

test('advice about the dungeon of a quest step is dropped as travel or gear', () => {
  const { covers } = computedSteps(leveler(), 'leveling', 'en').find(({ id }) => id === 'dungeon-quests')!;
  assert.ok(covers({ title: 'Prepara la entrada a The Deadmines', category: 'route' }));
  assert.ok(covers({ title: 'Pack potions for the Deadmines', category: 'gear' }));
  assert.ok(!covers({ title: 'Pack potions for Redridge Mountains', category: 'gear' }));
});

test('quest rewards become a step when no other dungeon step mentions them', () => {
  const character = leveler({
    questsInProgress: [], completedQuests: [], equipment: without('WAIST'),
  });
  const rewards = step(character, 'quest-rewards')!;
  assert.equal(rewards.title, 'Get 1 quest reward in Blackfathom Deeps');
  assert.match(
    rewards.nextStep,
    /^Quest rewards better than what you wear for Elemental: Waist: Heartwood Girdle \(Twilight Falls, starts with Argent Guard Manados in Darnassus\)\. You need a group/,
  );
  const [entry] = rewards.groups![0].entries;
  assert.equal(entry.item!.name, 'Heartwood Girdle');
  assert.deepEqual(rewards.links, [
    { tab: 'dungeons', dungeon: { id: 'blackfathom-deeps', name: 'Blackfathom Deeps' } },
  ]);
  const twilight = { id: 1199, name: 'Twilight Falls' };
  assert.equal(step({ ...character, completedQuests: [twilight] }, 'quest-rewards'), undefined);
  assert.equal(step({ ...character, completedQuests: undefined }, 'quest-rewards'), undefined);
  assert.equal(step(character, 'quest-rewards', 'pvp'), undefined);
});

const rewardNames = (character: Character, id: string) =>
  step(character, id)
    ?.groups?.find(({ title }) => title.startsWith('Quest rewards'))
    ?.entries.map(({ name }) => name);

test('a quest that lets the player choose promises only one piece', () => {
  const rod = { id: 2768, name: 'Divino-matic Rod', area: "Zul'Farrak", experience: 5000 };
  const character = leveler({
    level: 45, class: 'Hunter', questsInProgress: [rod], specialization: null,
    equipment: without('HEAD', 'FINGER_1'),
  });
  const quests = step(character, 'dungeon-quests')!;
  assert.match(quests.nextStep, /\(Divino-matic Rod, choose 1 of 2\)\.$/);
  assert.equal(rewardNames(character, 'dungeon-quests')!.length, 1);
});

test('rewards join the loot step of their dungeon instead of a second trip', () => {
  const character = leveler({
    questsInProgress: [], completedQuests: [], equipment: without('WAIST', 'FEET', 'HANDS'),
  });
  assert.equal(step(character, 'dungeon-loot')!.location, 'The Deadmines');
  assert.deepEqual(rewardNames(character, 'dungeon-loot'), ['Dusty Mining Gloves']);
  assert.ok(step(character, 'dungeon-loot')!.sourceIds.includes('forever-quests'));
  assert.equal(step(character, 'quest-rewards'), undefined);
});

test('the reward step replaces other advice about its quests', () => {
  const steps = computedSteps(
    leveler({ questsInProgress: [], completedQuests: [], equipment: without('WAIST') }),
    'leveling', 'es',
  );
  const covered = (title: string) =>
    steps.some(({ covers }) => covers({ title, category: 'route' }));
  assert.ok(covered('Haz las misiones de Blackfathom Deeps'));
  assert.ok(covered('Consigue Heartwood Girdle'));
  assert.ok(!covered('Sube Cooking con lo que recoges'));
});

test('a quest without a zone takes the one of the reference, named as Blizzard does', () => {
  const areaOf = (id: number, area?: string) =>
    withQuestReference({ id, name: 'Quest', area }).area;
  assert.equal(areaOf(7), 'Elwynn Forest');
  assert.equal(areaOf(7, 'Dun Morogh'), 'Dun Morogh');
  assert.equal(areaOf(72), 'Stormwind City');
  assert.equal(areaOf(232), 'Undercity');
  assert.equal(areaOf(30), undefined);
  assert.equal(areaOf(9_000_001), undefined);
});
