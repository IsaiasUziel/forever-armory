import assert from 'node:assert/strict';
import test from 'node:test';
import { FREE_MODELS, modelOptionsFor, whenModelsAreFree } from './ai-models';

const saturated = () => new Error('Provider returned error');
const never = () => false;

test('a free model only falls back to other free models', () => {
  for (const model of [...FREE_MODELS, 'someone/else:free']) {
    const options = modelOptionsFor(model);
    assert.ok('models' in options && options.models);
    assert.equal(options.models[0], model);
    assert.ok(options.models.length > 1);
    assert.equal(new Set(options.models).size, options.models.length);
    assert.ok(options.models.every((id) => id.endsWith(':free')));
  }
});

test('a paid model chosen by the owner runs alone', () => {
  assert.ok(!('models' in modelOptionsFor('openai/gpt-4.1-mini')));
});

test('saturated models are asked again a limited number of times', async () => {
  let calls = 0;
  const { signal } = new AbortController();
  const answer = await whenModelsAreFree(async () => {
    if (++calls < 3) throw saturated();
    return 'plan';
  }, signal, never, [0, 0]);
  assert.equal(answer, 'plan');
  assert.equal(calls, 3);

  calls = 0;
  await assert.rejects(whenModelsAreFree(async () => {
    calls++;
    throw saturated();
  }, signal, never, [0, 0]), /Provider returned error/);
  assert.equal(calls, 3);
});

test('other failures and used-up allowances are not asked again', async () => {
  let calls = 0;
  const { signal } = new AbortController();
  const failWith = (error: Error, isFinal: (error: unknown) => boolean) =>
    assert.rejects(whenModelsAreFree(async () => {
      calls++;
      throw error;
    }, signal, isFinal, [0, 0]));
  await failWith(new Error('bad'), never);
  await failWith(saturated(), () => true);
  assert.equal(calls, 2);
});
