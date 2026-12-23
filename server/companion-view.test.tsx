import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProfessionPlanner } from '../src/components/ProfessionPlanner';
import { initialGoal } from '../src/lib/goals';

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

test('characters at the level cap do not start on the leveling goal', () => {
  assert.equal(initialGoal(59), 'leveling');
  assert.equal(initialGoal(59, 'pvp'), 'pvp');
  assert.equal(initialGoal(59, 'raids'), 'leveling');
  assert.equal(initialGoal(60), 'raids');
  assert.equal(initialGoal(60, 'leveling'), 'raids');
  assert.equal(initialGoal(60, 'pvp'), 'pvp');
});
