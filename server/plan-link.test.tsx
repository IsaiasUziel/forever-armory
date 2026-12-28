import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePlanCode, planCode, planCodeIn, planPath } from '../src/lib/plan-link';
import { MAX_POINTS, NO_POINTS, type TalentPlan } from '../src/lib/talent-plan';

const fresh: TalentPlan = {
  start: 'empty', base: NO_POINTS, order: [105335, 105335, 113630, 105335, 105333],
};
const continued: TalentPlan = {
  start: 'current',
  base: { ranks: { 105332: 5, 105626: 1 }, trees: { 184: 0, 267: 6 }, total: 6 },
  order: [105637, 105637],
};

test('a plan survives the trip through a link', () => {
  assert.deepEqual(parsePlanCode(planCode(fresh)), fresh);
  const received = parsePlanCode(planCode(continued));
  assert.deepEqual(received, { ...continued, base: { ...continued.base, trees: { 267: 6 } } });
  assert.equal(planCode(received!), planCode(continued));
  const untouched: TalentPlan = { ...continued, base: { ranks: {}, trees: {}, total: 0 } };
  assert.deepEqual(parsePlanCode(planCode(untouched)), untouched);
});

test('the link opens the talents of the character and is safe to paste in a chat', () => {
  const path = planPath({ region: 'us', name: 'Uzgar', surname: 'Ashhammer' }, fresh);
  assert.equal(path, '/us/uzgar-ashhammer/talents#plan=1-empty-5-105335x2.113630.105335.105333');
  assert.equal(planCodeIn(new URL(path, 'https://example.com').hash), planCode(fresh));
  assert.equal(planCodeIn('#main'), null);
  const longest = Array.from({ length: MAX_POINTS }, (_, index) => 105300 + (index % 2));
  assert.match(planCode({ ...continued, order: longest }), /^[\w.-]{1,600}\w$/);
  assert.deepEqual(parsePlanCode(planCode({ ...continued, order: longest }))?.order, longest);
});

test('a cut or altered link is refused', () => {
  for (const code of [
    '', '1', '1-empty', '1-empty-0-', '2-empty-1-105335', '1-other-1-105335', '1-empty-1-105335.', '1-empty-1-abc',
    '1-empty-99-105335x99', '1-empty-1-105335x', '1-empty-1-105335-3', '1-current-1-105335', '1-current---1-105335',
    '1-current-1x5-2x5-999-1-3', '1-empty--5', '1-empty-0-1x0', '%E0%A4%A', '1-empty-51-105335x5',
    '1-empty-6-105335x5', `1-empty-3001-${'1.'.repeat(3000)}1`,
  ])
    assert.equal(parsePlanCode(code), null, code.slice(0, 40));
});
