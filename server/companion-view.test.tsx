import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProfessionPlanner } from '../src/components/ProfessionPlanner';
import { PlanView } from '../src/components/PlanView';
import { QuestsTab } from '../src/components/QuestsTab';
import { SKINNING_BANDS } from '../shared/profession-route';
import { questExperience } from '../shared/quest-experience';
import type { Character, GuideAction } from '../shared/types';
import { initialGoal } from '../src/lib/goals';

const character: Character = {
  id: 1, raceId: 3, classId: 7, gender: 'MALE', ruleset: 'PvP', averageItemLevel: null,
  region: 'us', slug: 'uzgrim-ashwarden', name: 'Uzgrim', surname: 'Ashwarden', level: 25,
  class: 'Shaman', race: 'Dwarf', faction: 'Alliance', equipment: [], stats: [],
  professions: [], questsInProgress: [], specialization: null, media: {}, appearance: {},
  source: 'blizzard', fetchedAt: '', warnings: [],
};

const planner = (skill: number) =>
  renderToStaticMarkup(
    <ProfessionPlanner
      leatherworkingSkill={skill}
      leatherworkingCap={300}
      characterLevel={60}
      faction="Alliance"
      hasSkinning={false}
    />,
  );

test('the planner is only complete at the real skill cap', () => {
  assert.ok(planner(76).includes('steps left'));
  for (const skill of [150, 166, 299]) {
    const html = planner(skill);
    assert.ok(html.includes('Route ends at 150'), String(skill));
    assert.ok(html.includes(`value="${skill}"`), String(skill));
    assert.ok(!html.includes('Complete'), String(skill));
  }
  assert.ok(planner(300).includes('Complete'));
});

const labels = (html: string) => [...html.matchAll(/class="priority[^>]*>([^<]*)</g)].map(([, label]) => label);

test('a plan shows one starting step and moves it as steps are finished', () => {
  const step = (priority: GuideAction['priority']): GuideAction => ({
    title: 'Step', category: 'route', priority, reason: 'Why', nextStep: 'Next',
    trainer: null, location: null, evidence: 'character-data', sourceIds: [],
  });
  const plan = (done: number[]) =>
    labels(renderToStaticMarkup(
      <PlanView
        plan={{
          guide: {
            summary: 'Summary', missingInformation: [], source: 'openrouter', model: 'model',
            generatedAt: '', sources: [], actions: [step('high'), step('high'), step('low')],
          },
          goal: 'leveling', language: 'en', level: 25, done, savedAt: 0,
        }}
        character={character}
        talents={null}
        catalog={null}
        headingRef={{ current: null }}
        onChange={() => undefined}
      />,
    ));
  assert.deepEqual(plan([]), ['Start here', 'Up next', 'When ready']);
  assert.deepEqual(plan([0]), ['Up next', 'Start here', 'When ready']);
  assert.ok(!plan([0, 1, 2]).includes('Start here'));
});

test('the quest log shows experience at the character level and fills in names', () => {
  const quest = {
    id: 214, name: 'Red Silk Bandanas', area: 'The Deadmines', level: 17, experience: 2950,
    description: '{name}, a {race} {class} should help.',
  };
  const questProps = {
    active: false, playstyle: null, collected: new Set<number>(), goals: [], onGoals: () => undefined,
  };
  const log = (level: number) =>
    renderToStaticMarkup(<QuestsTab character={{ ...character, level, questsInProgress: [quest] }} {...questProps} />);
  assert.match(log(25), /about 1,475 XP/);
  assert.match(log(25), /level 17 quest, so it gives you less than its full 2,950 XP/);
  assert.match(log(25), /Uzgrim, a Dwarf Shaman should help\./);
  assert.match(log(20), />2,950 XP</);
  assert.ok(!log(60).includes('XP'));
});

test('easy quests keep at least half their experience', () => {
  const at = (level: number) => questExperience({ level: 25, experience: 2000 }, level)?.atLevel;
  assert.deepEqual([20, 25, 30, 31, 32, 33, 59, 60].map(at), [2000, 2000, 2000, 1600, 1200, 1000, 1000, undefined]);
  assert.equal(questExperience({ level: 2, experience: 130 }, 10)?.atLevel, 65);
});

test('skinning zones stay out of the opposing faction land', () => {
  const zones = (faction: 'Alliance' | 'Horde') =>
    SKINNING_BANDS.flatMap((band) => band.zones[faction]);
  for (const zone of ['Mulgore', 'Durotar', 'The Barrens'])
    assert.ok(!zones('Alliance').includes(zone), zone);
  for (const zone of ['Elwynn Forest', 'Dun Morogh', 'Loch Modan', 'Darkshore'])
    assert.ok(!zones('Horde').includes(zone), zone);
  assert.ok(SKINNING_BANDS.every((band) => band.zones.Alliance.length && band.zones.Horde.length));
});

test('characters at the level cap do not start on the leveling goal', () => {
  assert.equal(initialGoal(59), 'leveling');
  assert.equal(initialGoal(59, 'pvp'), 'pvp');
  assert.equal(initialGoal(59, 'raids'), 'leveling');
  assert.equal(initialGoal(60), 'raids');
  assert.equal(initialGoal(60, 'leveling'), 'raids');
  assert.equal(initialGoal(60, 'pvp'), 'pvp');
});
