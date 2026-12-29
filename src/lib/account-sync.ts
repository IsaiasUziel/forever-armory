import {
  characterSaveId,
  copyTalentPlan,
  isReadable,
  parseSaveId,
  readSaves,
  resolveConflict,
  saveId,
  writeSave,
  type LocalSaves,
  type Save,
} from './saves';
import { read, write } from './storage';

const SYNC_KEY = 'forever-armory.sync.v1';

interface SyncRecord {
  account: string;
  base: Record<string, string>;
  sent: Record<string, string>;
}

const isTextRecord = (value: unknown): value is Record<string, string> =>
  !!value &&
  typeof value === 'object' &&
  Object.values(value).every((entry) => typeof entry === 'string');

function readRecord(account: string): SyncRecord {
  const parsed = read(SYNC_KEY) as Partial<SyncRecord> | null;
  return parsed?.account === account && isTextRecord(parsed.base) && isTextRecord(parsed.sent)
    ? { account, base: parsed.base, sent: parsed.sent }
    : { account, base: {}, sent: {} };
}

export interface PlanQuestion {
  id: string;
  local: string;
  remote: string;
}

export type PlanAnswer = 'local' | 'remote' | 'both';

type PushStep = { type: 'push'; id: string; expected: string | null; value: string | null };

export type SyncStep =
  | { type: 'settle'; id: string; value: string | null }
  | { type: 'pull'; id: string; value: string | null; remote: string | null }
  | PushStep
  | ({ type: 'ask' } & PlanQuestion);

export function syncSteps(
  { base, sent }: Pick<SyncRecord, 'base' | 'sent'>,
  { values, unreadable }: LocalSaves,
  remotes: ReadonlyMap<string, string>,
): SyncStep[] {
  const isCharacter = (id: string) => characterSaveId(id) === id;
  const ids = [...new Set([...Object.keys(base), ...values.keys(), ...remotes.keys()])];
  const stepFor = (id: string): SyncStep[] => {
    const local = values.get(id) ?? null;
    const remote = remotes.get(id) ?? null;
    const settled = base[id] ?? null;
    const shared = remotes.has(characterSaveId(id)) || isCharacter(id) ? settled : null;
    if (unreadable.has(id) || (remote !== null && !isReadable(id, remote))) return [];
    if (local === remote) return settled === local ? [] : [{ type: 'settle', id, value: local }];
    if (remote === shared || remote === sent[id])
      return [{ type: 'push', id, expected: remote, value: local }];
    if (local === shared) return [{ type: 'pull', id, value: remote, remote }];
    const resolution = resolveConflict(id, { base: shared, local, remote });
    if (!resolution.ask)
      return [
        resolution.value === local
          ? { type: 'push', id, expected: remote, value: local }
          : { type: 'pull', id, value: resolution.value, remote },
      ];
    return local !== null && remote !== null ? [{ type: 'ask', id, local, remote }] : [];
  };
  const characterSteps = ids.filter(isCharacter).flatMap(stepFor);
  const favorites = new Set([...values.keys(), ...remotes.keys()].filter(isCharacter));
  for (const step of characterSteps)
    if (step.type !== 'ask' && step.value === null) favorites.delete(step.id);
  const forget = (id: string): SyncStep[] =>
    (id in base || id in sent) && !remotes.has(id) ? [{ type: 'settle', id, value: null }] : [];
  return [
    ...characterSteps,
    ...ids
      .filter((id) => !isCharacter(id))
      .flatMap((id) => (favorites.has(characterSaveId(id)) ? stepFor(id) : forget(id))),
  ];
}

export type PushResult = 'stored' | 'stale' | 'refused' | 'signed-out';

export type SaveChange = Pick<Save, 'kind' | 'key'> & {
  expected: string | null;
  value: string | null;
};

export interface SyncState {
  saving: boolean;
  failed: boolean;
  questions: PlanQuestion[];
}

export class AccountSync {
  private remotes: Map<string, string> | null = null;
  private pending = new Map<string, { expected: string | null; answered: boolean }>();
  private answers = new Map<string, PlanAnswer>();
  private failed = new Set<string>();
  private questions: PlanQuestion[] = [];
  private stopped = false;

  constructor(
    private readonly account: string,
    private readonly push: (change: SaveChange) => Promise<PushResult>,
    private readonly onPulled: () => void,
    private readonly onState: (state: SyncState) => void,
  ) {}

  receive(saves: Save[]) {
    this.remotes = new Map(saves.map((save) => [saveId(save), save.value]));
    for (const [id, { expected }] of this.pending)
      if ((this.remotes.get(id) ?? null) !== expected) this.pending.delete(id);
    this.run();
  }

  answer(id: string, keep: PlanAnswer) {
    this.answers.set(id, keep);
    this.run();
  }

  stop() {
    this.stopped = true;
  }

  run() {
    if (!this.remotes || this.stopped) return;
    for (const [id, { answered }] of this.pending) if (answered) this.pending.delete(id);
    const record = readRecord(this.account);
    const before = JSON.stringify(record);
    const steps = syncSteps(record, readSaves(), this.remotes).map((step) => this.decide(step));
    this.questions = steps.filter((step) => step.type === 'ask');
    let pulled = false;
    for (const step of steps) {
      if (step.type !== 'pull' && step.type !== 'settle') continue;
      if (step.type === 'pull' && !writeSave(step.id, step.value)) continue;
      pulled ||= step.type === 'pull';
      delete record.sent[step.id];
      const agreed = step.type === 'pull' ? step.remote : step.value;
      if (agreed === null) delete record.base[step.id];
      else record.base[step.id] = agreed;
    }
    const pushes = steps.filter((step) => step.type === 'push');
    const waiting = new Set(pushes.map(({ id }) => id));
    for (const id of this.failed) if (!waiting.has(id)) this.failed.delete(id);
    const ready = pushes.filter(({ id }) => !this.pending.has(id));
    for (const { id, value } of ready)
      if (value === null) delete record.sent[id];
      else record.sent[id] = value;
    if (JSON.stringify(record) !== before) write(SYNC_KEY, record);
    for (const step of ready) void this.send(step);
    this.report();
    if (pulled) this.onPulled();
  }

  private decide(step: SyncStep): SyncStep {
    if (step.type !== 'ask') return step;
    const keep = this.answers.get(step.id);
    if (!keep) return step;
    this.answers.delete(step.id);
    if (keep === 'both') copyTalentPlan(step);
    return keep === 'local'
      ? { type: 'push', id: step.id, expected: step.remote, value: step.local }
      : { type: 'pull', id: step.id, value: step.remote, remote: step.remote };
  }

  private async send({ id, expected, value }: PushStep) {
    const request = { expected, answered: false };
    this.pending.set(id, request);
    const result = await this.push({ ...parseSaveId(id), expected, value }).catch(
      () => 'refused' as const,
    );
    request.answered = true;
    if (result === 'refused') this.failed.add(id);
    this.report();
  }

  private report() {
    if (this.stopped) return;
    this.onState({
      saving: [...this.pending.values()].some(({ answered }) => !answered),
      failed: this.failed.size > 0,
      questions: this.questions,
    });
  }
}
