import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlanQuestions } from '../src/components/PlanQuestions';
import { AccountSync, type SaveChange, type SyncState } from '../src/lib/account-sync';
import { characterSaveId, isReadable, readSaves, saveId, type Save } from '../src/lib/saves';
import {
  readCollected,
  readGoals,
  readOwnCharacters,
  readPlan,
  readPlaystyle,
  readSelection,
  readFollowedPlan,
  readTalentPlansOf,
  writeCollected,
  writeGoals,
  writeOwnCharacters,
  writeFollowedPlan,
  writePlan,
  writePlaystyle,
  writeSelection,
  writeTalentPlan,
  type OwnCharacter,
  type SavedPlan,
} from '../src/lib/storage';
import type { Character, SelectedSpell } from '../shared/types';
import type { TalentPlan } from '../shared/talent-plan';

const plan = (...order: number[]): TalentPlan => ({
  start: 'empty', base: { total: 0, ranks: {}, trees: {} }, order,
});
const hero = (slug: string, level = 25): OwnCharacter => ({
  region: 'us', slug, name: slug, surname: 'Tester', level, characterClass: 'Shaman',
});
const MINE = hero('mine-tester');
const FAVORITE = 'character:us|mine-tester';
const SHAMAN = MINE as unknown as Character;
const spell = (key: string, rank: number, source: SelectedSpell['source'] = 'player-reported') => ({
  key, name: key, rank, source,
});
const guidePlan = (savedAt: number, progress: Partial<SavedPlan> = {}): SavedPlan => ({
  guide: {
    summary: `Plan ${savedAt}`,
    actions: Array.from({ length: 6 }, (_, index) => ({
      title: `Step ${index}`, reason: 'Reason', nextStep: 'Next', priority: 'now', sourceIds: [],
    })) as unknown as SavedPlan['guide']['actions'],
    missingInformation: [], source: 'openrouter', generatedAt: '2026-12-28T00:00:00Z', sources: [],
  },
  goal: 'dungeons', language: 'en', level: 25, done: [], savedAt, ...progress,
});

class Account {
  saves = new Map<string, Save>();
  devices: Device[] = [];
  refuse = false;

  replace({ kind, key, expected, value }: SaveChange) {
    if (this.refuse) return 'refused' as const;
    const id = saveId({ kind, key });
    if ((this.saves.get(id)?.value ?? null) !== expected) return 'stale' as const;
    const owner = characterSaveId(id);
    if (id !== owner && value !== null && !this.saves.has(owner)) return 'stale' as const;
    if (id === owner && value === null)
      for (const other of [...this.saves.keys()])
        if (characterSaveId(other) === id) this.saves.delete(other);
    if (value === null) this.saves.delete(id);
    else this.saves.set(id, { kind, key, value });
    return 'stored' as const;
  }

  snapshot = () => [...this.saves.values()];
  value = (id: string) => this.saves.get(id)?.value ?? '';
  ids = () => [...this.saves.keys()].filter((id) => id !== FAVORITE);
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

  favorite() {
    this.use(() => writeOwnCharacters([MINE]));
    return this;
  }

  change(run: () => void) {
    this.use(() => {
      run();
      this.sync.run();
    });
  }

  plan = () => this.use(() => readTalentPlansOf(MINE).find(({ id }) => id === '')?.plan.order ?? null);
  plans = () =>
    this.use(() => readTalentPlansOf(MINE).map(({ plan: { name, order } }) => [name ?? null, order]));
  followed = () => this.use(() => readFollowedPlan(MINE));
  characters = () => this.use(() => readOwnCharacters().map(({ slug }) => slug));
  collected = () => this.use(() => readCollected(MINE));
  goals = () => this.use(() => readGoals(MINE));
  spells = () =>
    this.use(() => readSelection(SHAMAN).map(({ key, rank, source }) => `${key} ${rank} ${source}`).sort());
  playstyle = () => this.use(() => readPlaystyle(MINE));
  guide = () => this.use(() => readPlan(MINE));
  saved = () =>
    this.use(() => {
      const { values } = readSaves();
      return [...values].filter(([id]) => values.has(characterSaveId(id))).sort();
    });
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
    writeTalentPlan(MINE, '', plan(1, 1));
  });
  await settle(phone, mac);
  assert.deepEqual(mac.plan(), [1, 1]);
  assert.deepEqual(mac.characters(), ['mine-tester']);
  assert.ok(mac.pulls > 0);
  mac.change(() => writeTalentPlan(MINE, '', plan(1, 1, 2)));
  await settle(phone, mac);
  assert.deepEqual(phone.plan(), [1, 1, 2]);
  phone.change(() => writeTalentPlan(MINE, '', null));
  await settle(phone, mac);
  assert.equal(mac.plan(), null);
  phone.change(() => writeOwnCharacters([]));
  await settle(phone, mac);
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

test('only what belongs to a favorite reaches the account', async () => {
  const account = new Account();
  const phone = new Device(account), mac = new Device(account);
  phone.change(() => {
    writeTalentPlan(MINE, '', plan(1));
    writePlan(MINE, guidePlan(1000, { done: [0] }));
    writeCollected(MINE, [10]);
  });
  await settle(phone, mac);
  assert.equal(account.saves.size, 0);
  assert.deepEqual([phone.plan(), mac.plan()], [[1], null]);
  assert.deepEqual(phone.state, { saving: false, failed: false, questions: [] });
  phone.change(() => writeOwnCharacters([MINE]));
  await settle(phone, mac);
  assert.deepEqual(mac.characters(), ['mine-tester']);
  assert.deepEqual([mac.plan(), mac.collected(), mac.guide()?.done], [[1], [10], [0]]);
});

test('removing a favorite empties the account and leaves every device its plans', async () => {
  const account = new Account();
  const phone = new Device(account).favorite(), mac = new Device(account);
  phone.change(() => writeTalentPlan(MINE, '', plan(1)));
  await settle(phone, mac);
  mac.change(() => writeOwnCharacters([]));
  await settle(phone, mac);
  assert.equal(account.saves.size, 0);
  assert.deepEqual([phone.characters(), mac.characters()], [[], []]);
  assert.deepEqual([phone.plan(), mac.plan()], [[1], [1]]);
  phone.change(() => writeTalentPlan(MINE, '', null));
  await settle(phone, mac);
  assert.deepEqual(mac.plan(), [1]);
  mac.change(() => writeOwnCharacters([MINE]));
  await settle(phone, mac);
  assert.deepEqual([phone.plan(), mac.plan()], [[1], [1]]);
});

test('a favorite removed elsewhere while it changed here comes back with its plans', async () => {
  const account = new Account();
  const phone = new Device(account).favorite(), mac = new Device(account);
  phone.change(() => writeTalentPlan(MINE, '', plan(1)));
  await settle(phone, mac);
  phone.change(() => writeOwnCharacters([]));
  await settle(phone);
  phone.change(() => writeTalentPlan(MINE, '', null));
  mac.change(() => writeOwnCharacters([hero('mine-tester', 26)]));
  await settle(mac);
  await settle(phone, mac);
  assert.deepEqual([phone.characters(), mac.characters()], [['mine-tester'], ['mine-tester']]);
  assert.deepEqual([phone.plan(), mac.plan()], [[1], [1]]);
});

for (const [keep, expected] of [['local', [2]], ['remote', [1]]] as const)
  test(`two different plans wait for the player, who keeps the ${keep} one`, async () => {
    const account = new Account();
    const phone = new Device(account).favorite(), mac = new Device(account).favorite();
    phone.change(() => writeTalentPlan(MINE, '', plan(1)));
    mac.change(() => writeTalentPlan(MINE, '', plan(2)));
    await settle(phone);
    await settle(phone, mac);
    assert.deepEqual([phone.plan(), mac.plan()], [[1], [2]]);
    assert.equal(mac.state.questions.length, 1);
    mac.use(() => mac.sync.answer(mac.state.questions[0].id, keep));
    await settle(phone, mac);
    assert.deepEqual([phone.plan(), mac.plan()], [expected, expected]);
    assert.deepEqual(mac.state.questions, []);
  });

test('keeping both plans turns the one on this device into another plan', async () => {
  const account = new Account();
  const phone = new Device(account).favorite(), mac = new Device(account).favorite();
  phone.change(() => writeTalentPlan(MINE, '', plan(1)));
  mac.change(() => writeTalentPlan(MINE, '', plan(2)));
  await settle(phone);
  await settle(phone, mac);
  mac.use(() => mac.sync.answer(mac.state.questions[0].id, 'both'));
  await settle(phone, mac);
  for (const device of [phone, mac]) {
    assert.deepEqual(device.plans(), [[null, [1]], ['Plan 2', [2]]]);
    assert.deepEqual(device.state.questions, []);
  }
});

test('several plans of one character and the followed one travel on their own', async () => {
  const account = new Account();
  const phone = new Device(account).favorite(), mac = new Device(account).favorite();
  phone.change(() => {
    writeTalentPlan(MINE, '', plan(1));
    writeTalentPlan(MINE, 'pvp', { ...plan(2), name: 'PvP' });
    writeFollowedPlan(MINE, 'pvp');
  });
  await settle(phone, mac);
  assert.deepEqual(mac.plans(), [[null, [1]], ['PvP', [2]]]);
  assert.equal(mac.followed(), 'pvp');
  phone.change(() => writeTalentPlan(MINE, '', plan(1, 1)));
  mac.change(() => writeTalentPlan(MINE, 'pvp', { ...plan(2, 2), name: 'Arena' }));
  await settle(phone, mac);
  for (const device of [phone, mac]) {
    assert.deepEqual(device.plans(), [[null, [1, 1]], ['Arena', [2, 2]]]);
    assert.deepEqual(device.state.questions, []);
  }
  mac.change(() => {
    writeTalentPlan(MINE, 'pvp', null);
    writeFollowedPlan(MINE, '');
  });
  await settle(phone, mac);
  assert.deepEqual(phone.plans(), [[null, [1, 1]]]);
  assert.deepEqual(account.ids(), ['talentPlan:us|mine-tester']);
});

test('changing a plan again before the first save returns asks nothing', async () => {
  const account = new Account();
  const phone = new Device(account).favorite();
  phone.receive();
  phone.change(() => writeTalentPlan(MINE, '', plan(1)));
  phone.change(() => writeTalentPlan(MINE, '', plan(1, 1)));
  assert.equal(phone.requests.length, 2);
  assert.equal(phone.state.saving, true);
  await settle(phone);
  assert.deepEqual(JSON.parse(account.value('talentPlan:us|mine-tester')).order, [1, 1]);
  assert.deepEqual(phone.state, { saving: false, failed: false, questions: [] });
});

test('closing the page right after a save asks nothing on return', async () => {
  const account = new Account();
  const phone = new Device(account).favorite();
  phone.receive();
  phone.change(() => writeTalentPlan(MINE, '', plan(1)));
  phone.use(() => writeTalentPlan(MINE, '', plan(1, 1)));
  phone.deliver();
  phone.reopen();
  await settle(phone);
  assert.deepEqual(phone.state.questions, []);
  assert.deepEqual(JSON.parse(account.value('talentPlan:us|mine-tester')).order, [1, 1]);
});

test('an edit survives the plan being deleted elsewhere', async () => {
  const account = new Account();
  const phone = new Device(account).favorite(), mac = new Device(account).favorite();
  phone.change(() => writeTalentPlan(MINE, '', plan(1)));
  await settle(phone, mac);
  phone.change(() => writeTalentPlan(MINE, '', null));
  mac.change(() => writeTalentPlan(MINE, '', plan(1, 2)));
  await settle(phone);
  await settle(phone, mac);
  assert.deepEqual([phone.plan(), mac.plan()], [[1, 2], [1, 2]]);
});

test('a refused save keeps the plan on the device and says so', async () => {
  const account = new Account();
  account.refuse = true;
  const phone = new Device(account).favorite();
  phone.receive();
  phone.change(() => writeTalentPlan(MINE, '', plan(1)));
  await settle(phone);
  assert.deepEqual(phone.plan(), [1]);
  assert.equal(phone.state.failed, true);
  account.refuse = false;
  await settle(phone);
  assert.equal(phone.state.failed, false);
  assert.deepEqual(account.ids(), ['talentPlan:us|mine-tester']);
});

test('another account on the same device never deletes what is there', async () => {
  const phone = new Device(new Account()).favorite();
  phone.change(() => writeTalentPlan(MINE, '', plan(1)));
  await settle(phone);
  phone.account = new Account();
  phone.reopen({ id: 'account-2' });
  await settle(phone);
  assert.deepEqual(phone.plan(), [1]);
  assert.deepEqual(phone.account.ids(), ['talentPlan:us|mine-tester']);
});

test('unreadable saves are left alone on both sides', async () => {
  const account = new Account();
  const id = { kind: 'talentPlan', key: 'us|mine-tester' } as const;
  account.saves.set(saveId(id), { ...id, value: '{"start":"newer"}' });
  const phone = new Device(account).favorite();
  phone.change(() => writeTalentPlan(MINE, '', plan(1)));
  await settle(phone);
  assert.deepEqual(phone.plan(), [1]);
  assert.equal(account.saves.get(saveId(id))?.value, '{"start":"newer"}');
  assert.equal(isReadable('character:us|other', JSON.stringify(MINE)), false);
});

test('loot collected on two devices adds up, and a removal reaches both', async () => {
  const account = new Account();
  const phone = new Device(account).favorite(), mac = new Device(account).favorite();
  phone.change(() => writeCollected(MINE, [10, 20]));
  mac.change(() => writeCollected(MINE, [30, 20]));
  await settle(phone, mac);
  assert.deepEqual([phone.collected(), mac.collected()], [[10, 20, 30], [10, 20, 30]]);
  phone.change(() => writeCollected(MINE, [20, 30]));
  mac.change(() => writeCollected(MINE, [10, 20, 30, 40]));
  await settle(phone, mac);
  assert.deepEqual([phone.collected(), mac.collected()], [[20, 30, 40], [20, 30, 40]]);
  phone.change(() => writeCollected(MINE, []));
  await settle(phone, mac);
  assert.deepEqual(mac.collected(), []);
  assert.deepEqual(account.ids(), []);
});

test('gear goals from two devices add up, and a removal reaches both', async () => {
  const account = new Account();
  const [phone, mac] = [new Device(account).favorite(), new Device(account)];
  phone.change(() => writeGoals(SHAMAN, ['HEAD:10']));
  await settle(phone, mac);
  assert.deepEqual(mac.goals(), ['HEAD:10']);
  phone.change(() => writeGoals(SHAMAN, ['HEAD:10', 'LEGS:20']));
  mac.change(() => writeGoals(SHAMAN, ['FINGER_2:30']));
  await settle(phone, mac);
  assert.deepEqual(phone.goals(), mac.goals());
  assert.deepEqual([...mac.goals()].sort(), ['FINGER_2:30', 'LEGS:20']);
  mac.change(() => writeGoals(SHAMAN, []));
  await settle(phone, mac);
  assert.deepEqual([phone.goals(), account.ids()], [[], []]);
});

test('unmarking the last drop keeps what another device just collected', async () => {
  const account = new Account();
  const phone = new Device(account).favorite(), mac = new Device(account).favorite();
  phone.change(() => writeCollected(MINE, [10]));
  await settle(phone, mac);
  phone.change(() => writeCollected(MINE, []));
  mac.change(() => writeCollected(MINE, [10, 20]));
  await settle(phone, mac);
  assert.deepEqual([phone.collected(), mac.collected()], [[20], [20]]);
});

test('steps marked on two devices add up without sending the guide again', async () => {
  const account = new Account();
  const phone = new Device(account).favorite(), mac = new Device(account).favorite();
  phone.change(() => writePlan(MINE, guidePlan(1000)));
  await settle(phone, mac);
  assert.deepEqual(mac.guide()?.guide, guidePlan(1000).guide);
  const sent: string[] = [];
  const replace = account.replace.bind(account);
  account.replace = (change) => {
    sent.push(change.kind);
    return replace(change);
  };
  phone.change(() => writePlan(MINE, guidePlan(1000, { done: [0], pinned: [3] })));
  mac.change(() => writePlan(MINE, guidePlan(1000, { done: [1], dismissed: [3] })));
  await settle(phone, mac);
  for (const device of [phone, mac]) {
    assert.deepEqual([...(device.guide()?.done ?? [])].sort(), [0, 1]);
    assert.deepEqual([device.guide()?.pinned, device.guide()?.dismissed], [[], [3]]);
  }
  assert.ok(sent.every((kind) => kind === 'guideProgress'));
});

test('the newest guide plan wins and starts without the progress of the old one', async () => {
  const account = new Account();
  const phone = new Device(account).favorite(), mac = new Device(account).favorite();
  phone.change(() => writePlan(MINE, guidePlan(1000, { done: [0, 1] })));
  await settle(phone, mac);
  assert.deepEqual(mac.guide()?.done, [0, 1]);
  phone.change(() => writePlan(MINE, guidePlan(1000, { done: [0, 1, 2] })));
  mac.change(() => writePlan(MINE, guidePlan(2000)));
  await settle(phone, mac);
  for (const device of [phone, mac]) {
    assert.equal(device.guide()?.savedAt, 2000);
    assert.deepEqual(device.guide()?.done, []);
  }
  assert.deepEqual(account.ids(), ['guidePlan:us|mine-tester']);
  const tablet = new Device(account).favorite();
  tablet.change(() => writePlan(MINE, guidePlan(1500, { done: [4] })));
  await settle(tablet, phone, mac);
  assert.equal(tablet.guide()?.savedAt, 2000);
  assert.deepEqual(phone.guide()?.done, []);
});

test('the playstyle follows the account, and going back to the talents does too', async () => {
  const account = new Account();
  const phone = new Device(account).favorite(), mac = new Device(account).favorite();
  phone.change(() => writePlaystyle(MINE, 'tank'));
  mac.change(() => writePlaystyle(MINE, 'healer'));
  await settle(phone);
  await settle(phone, mac);
  assert.deepEqual([phone.playstyle(), mac.playstyle()], ['tank', 'tank']);
  mac.change(() => writePlaystyle(MINE, null));
  await settle(phone, mac);
  assert.equal(phone.playstyle(), null);
  assert.deepEqual(account.ids(), []);
});

test('confirmed spells add up while assumed ones stay on their device', async () => {
  const account = new Account();
  const phone = new Device(account).favorite(), mac = new Device(account).favorite();
  phone.change(() => writeSelection(SHAMAN, [spell('rebirth', 1), spell('totem', 2, 'level-suggestion')]));
  mac.change(() => writeSelection(SHAMAN, [spell('shock', 3), spell('rebirth', 2, 'level-suggestion')]));
  await settle(phone, mac);
  assert.deepEqual(phone.spells(), [
    'rebirth 1 player-reported', 'shock 3 player-reported', 'totem 2 level-suggestion',
  ]);
  assert.deepEqual(mac.spells(), ['rebirth 1 player-reported', 'shock 3 player-reported']);
  assert.ok(![...account.saves.values()].some(({ value }) => value.includes('totem')));
  phone.change(() => writeSelection(SHAMAN, [spell('rebirth', 1), spell('shock', 4)]));
  mac.change(() => writeSelection(SHAMAN, [spell('shock', 5)]));
  await settle(phone, mac);
  for (const device of [phone, mac]) assert.deepEqual(device.spells(), ['shock 5 player-reported']);
});

test('changing only the assumed spells sends nothing', async () => {
  const account = new Account();
  const phone = new Device(account).favorite();
  phone.change(() => writeSelection(SHAMAN, [spell('shock', 3)]));
  await settle(phone);
  phone.change(() => writeSelection(SHAMAN, [spell('totem', 1, 'level-suggestion'), spell('shock', 3)]));
  assert.equal(phone.requests.length, 0);
});

test('an account from a newer version does not disturb this one', () => {
  assert.equal(isReadable('somethingNew:us|mine-tester', '[]'), false);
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
      const kind = random(13);
      if (kind === 0) device.change(() => writeTalentPlan(MINE, '', null));
      else if (kind === 1) device.change(() => writeTalentPlan(MINE, '', plan(...Array(1 + random(5)).fill(random(3)))));
      else if (kind === 2) device.receive();
      else if (kind === 3) device.deliver();
      else if (kind === 4) device.reopen({ lost: random(2) === 0 });
      else if (kind === 5) device.change(() => writeCollected(MINE, [1, 2, 3, 4].filter(() => random(2))));
      else if (kind === 6) device.change(() => writePlan(MINE, guidePlan(run * 100 + action)));
      else if (kind === 7) device.change(() => writePlaystyle(MINE, [null, 'tank', 'healer'][random(3)]));
      else if (kind === 8)
        device.change(() =>
          writeSelection(
            SHAMAN,
            ['a', 'b', 'c', 'd'].flatMap((key) =>
              random(2) ? [spell(key, 1 + random(4), random(3) ? 'player-reported' : 'level-suggestion')] : [],
            ),
          ),
        );
      else if (kind === 9)
        device.change(() => writeTalentPlan(MINE, 'b', random(3) ? { ...plan(...Array(1 + random(3)).fill(random(3))), name: 'B' } : null));
      else if (kind === 10) device.change(() => writeFollowedPlan(MINE, ['', 'b'][random(2)]));
      else if (kind === 11)
        device.change(() => {
          const current = readPlan(MINE);
          const marks = () => [0, 1, 2, 3].filter(() => random(3) === 0);
          if (current) writePlan(MINE, { ...current, done: marks(), pinned: marks(), dismissed: marks() });
        });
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
    const [first, ...others] = devices.map((device) => JSON.stringify([device.saved(), device.state]));
    for (const other of others) assert.equal(other, first, `run ${run}`);
    assert.deepEqual(
      [...account.saves].map(([id, { value }]) => [id, value]).sort(),
      devices[0].saved(),
      `run ${run}`,
    );
    assert.deepEqual(devices[0].state, { saving: false, failed: false, questions: [] });
  }
});

test('the question names the character and describes both plans', () => {
  const html = renderToStaticMarkup(
    <PlanQuestions
      questions={[{
        id: 'talentPlan:us|uzgar-ashhammer|pvp',
        local: JSON.stringify(plan(1)),
        remote: JSON.stringify({ ...plan(1, 2), start: 'current', name: 'PvP' }),
      }]}
      onAnswer={() => undefined}
    />,
  );
  assert.match(html, /You have two talent plans for Uzgar Ashhammer/);
  assert.match(html, /On this device<\/dt><dd>1 point, from level 10/);
  assert.match(html, /In your account<\/dt><dd>PvP, 2 points, from your current talents/);
});
