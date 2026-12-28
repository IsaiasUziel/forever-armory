import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { convexTest } from 'convex-test';
import { api, components, internal } from '../convex/_generated/api';
import schema from '../convex/schema';
import coreSchema from '../node_modules/@convex-dev/auth/dist/component/schema.js';
import discordSchema from '../node_modules/@convex-dev/auth/dist/components/discord/schema.js';

const AUTH = '../node_modules/@convex-dev/auth/dist';
const PLAN = { kind: 'talentPlan', key: 'us|mine-tester' } as const;

const profile = (id: string, name: string) => ({
  id, name, username: name.toLowerCase(), email: `${id}@example.com`, emailVerified: true, avatarUrl: '',
});

function backend() {
  const t = convexTest(schema, {
    '../convex/_generated/api.js': () => import('../convex/_generated/api.js'),
    '../convex/saves.ts': () => import('../convex/saves'),
    '../convex/users.ts': () => import('../convex/users'),
  });
  t.registerComponent('auth', coreSchema, {
    '../core/_generated/api.ts': () => import(`${AUTH}/component/_generated/api.js`),
    '../core/public.ts': () => import(`${AUTH}/component/public.js`),
    '../core/sessions.ts': () => import(`${AUTH}/component/sessions.js`),
  });
  t.registerComponent('authDiscord', discordSchema, {
    '../discord/_generated/api.ts': () => import(`${AUTH}/components/discord/_generated/api.js`),
    '../discord/provider.ts': () => import(`${AUTH}/components/discord/provider.js`),
  });

  async function signIn(id: string, name: string) {
    const method = { name: 'discord' as const, profile: profile(id, name) };
    const known = await t.query(components.authDiscord.provider.getUserIdByAccount, {
      providerAccountId: id,
    });
    const userId = known ?? (await t.mutation(internal.users.createFromDiscord, { method }));
    if (!known)
      await t.mutation(components.authDiscord.provider._internal_dangerous_createAccount, {
        providerAccountId: id,
        userId,
      });
    const { accessToken } = await t.mutation(components.auth.public._internal_dangerous_signIn, {
      claims: { method: 'discord', profile: method.profile },
      componentPath: 'authDiscord',
      userId,
      accessTokenTtlSeconds: 60,
      refreshInactivityTimeoutSeconds: 3600,
      sessionMaxLifetimeSeconds: 3600,
    });
    const { sub } = JSON.parse(atob(accessToken.split('.')[1])) as { sub: string };
    return t.withIdentity({ subject: sub });
  }
  return { t, signIn };
}

const cloudUrl = process.env.CONVEX_CLOUD_URL;
before(() => {
  process.env.CONVEX_CLOUD_URL = 'https://some-deployment.convex.cloud';
});
after(() => {
  if (cloudUrl === undefined) delete process.env.CONVEX_CLOUD_URL;
  else process.env.CONVEX_CLOUD_URL = cloudUrl;
});

test('nobody reads or writes saves without signing in', async () => {
  const { t } = backend();
  assert.equal(await t.query(api.saves.mine, {}), null);
  assert.equal(await t.mutation(api.saves.replace, { ...PLAN, expected: null, value: 'x' }), 'signed-out');
  assert.equal((await t.run((ctx) => ctx.db.query('saves').collect())).length, 0);
});

test('each account only reaches its own saves', async () => {
  const { signIn } = backend();
  const [ana, leo] = [await signIn('1', 'Ana'), await signIn('2', 'Leo')];
  assert.equal(await ana.mutation(api.saves.replace, { ...PLAN, expected: null, value: 'ana' }), 'stored');
  assert.deepEqual((await leo.query(api.saves.mine, {}))?.saves, []);
  assert.equal(await leo.mutation(api.saves.replace, { ...PLAN, expected: 'ana', value: null }), 'stale');
  assert.equal(await leo.mutation(api.saves.replace, { ...PLAN, expected: null, value: 'leo' }), 'stored');
  const mine = await ana.query(api.saves.mine, {});
  assert.equal(mine?.user.name, 'Ana');
  assert.deepEqual(mine?.saves, [{ ...PLAN, value: 'ana' }]);
});

test('a save only replaces the version the device has seen', async () => {
  const { signIn } = backend();
  const ana = await signIn('1', 'Ana');
  const replace = (expected: string | null, value: string | null) =>
    ana.mutation(api.saves.replace, { ...PLAN, expected, value });
  assert.equal(await replace(null, 'first'), 'stored');
  assert.equal(await replace(null, 'other'), 'stale');
  assert.equal(await replace('first', 'second'), 'stored');
  assert.equal(await replace('second', null), 'stored');
  assert.deepEqual((await ana.query(api.saves.mine, {}))?.saves, []);
});

test('the account keeps several plans of one character and the followed one', async () => {
  const { signIn } = backend();
  const ana = await signIn('1', 'Ana');
  const saves = [
    { ...PLAN, value: 'first' },
    { kind: 'talentPlan', key: `${PLAN.key}|pvp`, value: 'second' },
    { kind: 'followedPlan', key: PLAN.key, value: '"pvp"' },
  ] as const;
  for (const save of saves)
    assert.equal(await ana.mutation(api.saves.replace, { ...save, expected: null }), 'stored');
  assert.deepEqual((await ana.query(api.saves.mine, {}))?.saves, saves);
});

test('guide plans have their own list, only for their owner', async () => {
  const { t, signIn } = backend();
  const [ana, leo] = [await signIn('1', 'Ana'), await signIn('2', 'Leo')];
  const guide = { kind: 'guidePlan', key: PLAN.key } as const;
  const value = 'x'.repeat(30_000);
  assert.equal(await ana.mutation(api.saves.replace, { ...guide, expected: null, value }), 'stored');
  assert.deepEqual(await ana.query(api.saves.guidePlans, {}), [{ ...guide, value }]);
  assert.deepEqual((await ana.query(api.saves.mine, {}))?.saves, []);
  assert.deepEqual(await leo.query(api.saves.guidePlans, {}), []);
  assert.equal(await t.query(api.saves.guidePlans, {}), null);
  assert.equal(
    await ana.mutation(api.saves.replace, { ...guide, expected: value, value: 'x'.repeat(60_001) }),
    'refused',
  );
  await ana.mutation(api.users.deleteAccount, {});
  assert.equal((await t.run((ctx) => ctx.db.query('saves').collect())).length, 0);
});

test('an account cannot store without limit', async () => {
  const { signIn } = backend();
  const ana = await signIn('1', 'Ana');
  const add = (key: string, value: string) =>
    ana.mutation(api.saves.replace, { kind: 'character', key, expected: null, value });
  assert.equal(await add('us|large', 'x'.repeat(4001)), 'refused');
  assert.equal(await add('k'.repeat(201), 'x'), 'refused');
  for (let index = 0; index < 300; index += 1) await add(`us|${index}`, 'x');
  assert.equal(await add('us|one-more', 'x'), 'refused');
});

test('deleting an account removes its saves, its Discord link and every session', async () => {
  const { t, signIn } = backend();
  const [phone, mac, leo] = [await signIn('1', 'Ana'), await signIn('1', 'Ana'), await signIn('2', 'Leo')];
  await phone.mutation(api.saves.replace, { ...PLAN, expected: null, value: 'ana' });
  await leo.mutation(api.saves.replace, { ...PLAN, expected: null, value: 'leo' });
  assert.equal((await mac.query(api.saves.mine, {}))?.saves.length, 1);
  await phone.mutation(api.users.deleteAccount, {});
  assert.equal(await phone.query(api.saves.mine, {}), null);
  assert.equal(await mac.query(api.saves.mine, {}), null);
  assert.equal((await leo.query(api.saves.mine, {}))?.saves.length, 1);
  assert.equal(
    await t.query(components.authDiscord.provider.getUserIdByAccount, { providerAccountId: '1' }),
    null,
  );
  assert.deepEqual((await (await signIn('1', 'Ana')).query(api.saves.mine, {}))?.saves, []);
});

test('the account stores the name and nothing else from Discord', async () => {
  const { t, signIn } = backend();
  await signIn('1', 'Ana');
  const [{ _id, _creationTime, ...user }] = await t.run((ctx) => ctx.db.query('users').collect());
  assert.deepEqual(user, { name: 'Ana' });
});
