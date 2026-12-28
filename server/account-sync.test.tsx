import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlanQuestions } from '../src/components/PlanQuestions';
import { AccountSync, type SaveChange, type SyncState } from '../src/lib/account-sync';
import { isReadable, saveId, type Save } from '../src/lib/saves';
import {
  readOwnCharacters,
  readTalentPlan,
  writeOwnCharacters,
  writeTalentPlan,
  type OwnCharacter,
} from '../src/lib/storage';
import type { TalentPlan } from '../src/lib/talent-plan';

const plan = (...order: number[]): TalentPlan => ({
  start: 'empty', base: { total: 0, ranks: {}, trees: {} }, order,
});
const hero = (slug: string, level = 25): OwnCharacter => ({
  region: 'us', slug, name: slug, surname: 'Tester', level, characterClass: 'Shaman',
});
const MINE = hero('mine-tester');

class Account {
  saves = new Map<string, Save>();
  devices: Device[] = [];
  refuse = false;

  replace({ kind, key, expected, value }: SaveChange) {
    if (this.refuse) return 'refused' as const;
    const id = saveId({ kind, key });
    if ((this.saves.get(id)?.value ?? null) !== expected) return 'stale' as const;
    if (value === null) this.saves.delete(id);
    else this.saves.set(id, { kind, key, value });
    return 'stored' as const;
  }

  snapshot = () => [...this.saves.values()];
}

class Device {
  stored = new Map<string, string>();
  requests: (() => void)[] = [];
  pulls = 0;
  state: SyncState = { saving: false, failed: false, questions: [] };
  sync: AccountSync;

  constructor(public account: Account, private id = 'account-1') {
    this.sync = this.open();
  }

  private open() {
    return new AccountSync(
      this.id,
      (change) =>
        new Promise((resolve) => {
          this.requests.push(() => resolve(this.account.replace(change)));
        }),
      () => (this.pulls += 1),
      (state) => (this.state = state),
    );
  }

  reopen({ lost = false, id = this.id } = {}) {
    this.sync.stop();
    this.id = id;
    if (lost) this.requests = [];
    this.sync = this.open();
  }

  use<T>(run: () => T): T {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => this.stored.get(key) ?? null,
        setItem: (key: string, value: string) => this.stored.set(key, value),
      },
    });
    try {
      return run();
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original);
      else Reflect.deleteProperty(globalThis, 'localStorage');
    }
  }

  change(run: () => void) {
    this.use(() => {
      run();
      this.sync.run();
    });
  }

  plan = () => this.use(() => readTalentPlan(MINE)?.order ?? null);
  characters = () => this.use(() => readOwnCharacters().map(({ slug }) => slug));
  receive = () => this.use(() => this.sync.receive(this.account.snapshot()));
  deliver = () => this.requests.splice(0).forEach((request) => request());
}

async function settle(...devices: Device[]) {
  for (let round = 0; round < 12; round += 1) {
    for (const device of devices) device.deliver();
    await Promise.resolve();
    await Promise.resolve();
    for (const device of devices) device.receive();
  }
}

test('a plan made on one device appears on the other and follows its changes', async () => {
  const account = new Account();
  const phone = new Device(account), mac = new Device(account);
  phone.change(() => {
    writeOwnCharacters([MINE]);
    writeTalentPlan(MINE, plan(1, 1));
  });
  await settle(phone, mac);
  assert.deepEqual(mac.plan(), [1, 1]);
  assert.deepEqual(mac.characters(), ['mine-tester']);
  assert.ok(mac.pulls > 0);
  mac.change(() => writeTalentPlan(MINE, plan(1, 1, 2)));
  await settle(phone, mac);
  assert.deepEqual(phone.plan(), [1, 1, 2]);
  phone.change(() => {
    writeTalentPlan(MINE, null);
    writeOwnCharacters([]);
  });
  await settle(phone, mac);
  assert.equal(mac.plan(), null);
  assert.deepEqual(mac.characters(), []);
  assert.equal(account.saves.size, 0);
  assert.deepEqual(mac.state, { saving: false, failed: false, questions: [] });
});

test('the first sign-in joins what each device already had', async () => {
  const account = new Account();
  const phone = new Device(account), mac = new Device(account);
  phone.change(() => writeOwnCharacters([hero('phone-tester'), hero('both-tester', 30)]));
  mac.change(() => writeOwnCharacters([hero('mac-tester'), hero('both-tester', 28)]));
  await settle(phone);
  await settle(phone, mac);
  assert.deepEqual(mac.characters(), ['mac-tester', 'both-tester', 'phone-tester']);
  assert.deepEqual(phone.characters(), ['phone-tester', 'both-tester', 'mac-tester']);
  assert.equal(mac.use(() => readOwnCharacters()[1].level), 30);
});

for (const [keep, expected] of [['local', [2]], ['remote', [1]]] as const)
  test(`two different plans wait for the player, who keeps the ${keep} one`, async () => {
    const account = new Account();
    const phone = new Device(account), mac = new Device(account);
    phone.change(() => writeTalentPlan(MINE, plan(1)));
    mac.change(() => writeTalentPlan(MINE, plan(2)));
    await settle(phone);
    await settle(phone, mac);
    assert.deepEqual([phone.plan(), mac.plan()], [[1], [2]]);
    assert.equal(mac.state.questions.length, 1);
    mac.use(() => mac.sync.answer(mac.state.questions[0].id, keep));
    await settle(phone, mac);
    assert.deepEqual([phone.plan(), mac.plan()], [expected, expected]);
    assert.deepEqual(mac.state.questions, []);
  });

test('changing a plan again before the first save returns asks nothing', async () => {
  const account = new Account();
  const phone = new Device(account);
  phone.receive();
  phone.change(() => writeTalentPlan(MINE, plan(1)));
  phone.change(() => writeTalentPlan(MINE, plan(1, 1)));
  assert.equal(phone.requests.length, 1);
  assert.equal(phone.state.saving, true);
  await settle(phone);
  assert.deepEqual(JSON.parse(account.snapshot()[0].value).order, [1, 1]);
  assert.deepEqual(phone.state, { saving: false, failed: false, questions: [] });
});

test('closing the page right after a save asks nothing on return', async () => {
  const account = new Account();
  const phone = new Device(account);
  phone.receive();
  phone.change(() => writeTalentPlan(MINE, plan(1)));
  phone.use(() => writeTalentPlan(MINE, plan(1, 1)));
  phone.deliver();
  phone.reopen();
  await settle(phone);
  assert.deepEqual(phone.state.questions, []);
  assert.deepEqual(JSON.parse(account.snapshot()[0].value).order, [1, 1]);
});

test('an edit survives the plan being deleted elsewhere', async () => {
  const account = new Account();
  const phone = new Device(account), mac = new Device(account);
  phone.change(() => writeTalentPlan(MINE, plan(1)));
  await settle(phone, mac);
  phone.change(() => writeTalentPlan(MINE, null));
  mac.change(() => writeTalentPlan(MINE, plan(1, 2)));
  await settle(phone);
  await settle(phone, mac);
  assert.deepEqual([phone.plan(), mac.plan()], [[1, 2], [1, 2]]);
});

test('a refused save keeps the plan on the device and says so', async () => {
  const account = new Account();
  account.refuse = true;
  const phone = new Device(account);
  phone.receive();
  phone.change(() => writeTalentPlan(MINE, plan(1)));
  await settle(phone);
  assert.deepEqual(phone.plan(), [1]);
  assert.equal(phone.state.failed, true);
  account.refuse = false;
  await settle(phone);
  assert.equal(phone.state.failed, false);
  assert.equal(account.saves.size, 1);
});

test('another account on the same device never deletes what is there', async () => {
  const phone = new Device(new Account());
  phone.change(() => writeTalentPlan(MINE, plan(1)));
  await settle(phone);
  phone.account = new Account();
  phone.reopen({ id: 'account-2' });
  await settle(phone);
  assert.deepEqual(phone.plan(), [1]);
  assert.equal(phone.account.saves.size, 1);
});

test('unreadable saves are left alone on both sides', async () => {
  const account = new Account();
  const id = { kind: 'talentPlan', key: 'us|mine-tester' } as const;
  account.saves.set(saveId(id), { ...id, value: '{"start":"newer"}' });
  const phone = new Device(account);
  phone.change(() => writeTalentPlan(MINE, plan(1)));
  await settle(phone);
  assert.deepEqual(phone.plan(), [1]);
  assert.equal(account.saves.get(saveId(id))?.value, '{"start":"newer"}');
  assert.equal(isReadable('character:us|other', JSON.stringify(MINE)), false);
});

test('devices always end up equal, whatever the order of the changes', async () => {
  let seed = 7;
  const random = (limit: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % limit;
  };
  for (let run = 0; run < 300; run += 1) {
    const account = new Account();
    const devices = [new Device(account), new Device(account), new Device(account)];
    for (let action = 0; action < 25; action += 1) {
      const device = devices[random(3)];
      const kind = random(6);
      if (kind === 0) device.change(() => writeTalentPlan(MINE, null));
      else if (kind === 1) device.change(() => writeTalentPlan(MINE, plan(...Array(1 + random(5)).fill(random(3)))));
      else if (kind === 2) device.receive();
      else if (kind === 3) device.deliver();
      else if (kind === 4) device.reopen({ lost: random(2) === 0 });
      else device.change(() => writeOwnCharacters(random(2) ? [hero('mine-tester', 20 + random(9))] : []));
      await Promise.resolve();
    }
    await settle(...devices);
    for (const device of devices)
      for (const { id } of device.state.questions) device.use(() => device.sync.answer(id, 'local'));
    await settle(...devices);
    for (const device of devices)
      for (const { id } of device.state.questions) device.use(() => device.sync.answer(id, 'remote'));
    await settle(...devices);
    const [first, ...others] = devices.map((device) => JSON.stringify([device.plan(), device.characters(), device.state]));
    for (const other of others) assert.equal(other, first, `run ${run}`);
    assert.deepEqual(devices[0].state, { saving: false, failed: false, questions: [] });
  }
});

test('the question names the character and describes both plans', () => {
  const html = renderToStaticMarkup(
    <PlanQuestions
      questions={[{
        id: 'talentPlan:us|uzgar-ashhammer',
        local: JSON.stringify(plan(1)),
        remote: JSON.stringify({ ...plan(1, 2), start: 'current' }),
      }]}
      onAnswer={() => undefined}
    />,
  );
  assert.match(html, /You have two talent plans for Uzgar Ashhammer/);
  assert.match(html, /On this device<\/dt><dd>1 point, from level 10/);
  assert.match(html, /In your account<\/dt><dd>2 points, from your current talents/);
});
