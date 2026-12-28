import type { TalentPlan } from './talent-plan';
import {
  characterKey,
  isOwnCharacter,
  isSavedPlan,
  isTalentPlan,
  readAllCollected,
  readOwnCharacters,
  readPlans,
  readTalentPlans,
  writeCollectedAt,
  writeOwnCharacters,
  writePlanAt,
  writeTalentPlanAt,
  type OwnCharacter,
  type SavedPlan,
} from './storage';

export type SaveKind = 'character' | 'talentPlan' | 'collected' | 'guidePlan' | 'guideProgress';

export interface Save {
  kind: SaveKind;
  key: string;
  value: string;
}

export const saveId = ({ kind, key }: Pick<Save, 'kind' | 'key'>) => `${kind}:${key}`;

export function parseSaveId(id: string): Pick<Save, 'kind' | 'key'> {
  const split = id.indexOf(':');
  return { kind: id.slice(0, split) as SaveKind, key: id.slice(split + 1) };
}

export interface LocalSaves {
  values: Map<string, string>;
  unreadable: Set<string>;
}

type GuidePlan = Pick<SavedPlan, 'guide' | 'goal' | 'language' | 'level' | 'savedAt'>;
type GuideProgress = Required<Pick<SavedPlan, 'done' | 'pinned' | 'dismissed'>>;

const NO_PROGRESS: GuideProgress = { done: [], pinned: [], dismissed: [] };

const guidePlanValue = ({ guide, goal, language, level, savedAt }: GuidePlan) =>
  JSON.stringify({ guide, goal, language, level, savedAt });

const progressValue = ({ done, pinned = [], dismissed = [] }: Omit<SavedPlan, keyof GuidePlan>) =>
  done.length || pinned.length || dismissed.length
    ? JSON.stringify({ done, pinned, dismissed })
    : null;

const collectedValue = (items: number[]) => (items.length ? JSON.stringify(items) : null);

export const progressKey = (key: string, { savedAt }: Pick<SavedPlan, 'savedAt'>) =>
  `${key}|${savedAt}`;

export function readSaves(): LocalSaves {
  const values = new Map<string, string>();
  const unreadable = new Set<string>();
  const add = (kind: SaveKind, key: string, value: string | null) => {
    if (value !== null) values.set(saveId({ kind, key }), value);
  };
  for (const character of readOwnCharacters())
    add('character', characterKey(character), JSON.stringify(character));
  for (const [key, plan] of Object.entries(readTalentPlans()))
    if (isTalentPlan(plan)) add('talentPlan', key, JSON.stringify(plan));
    else unreadable.add(saveId({ kind: 'talentPlan', key }));
  for (const [key, items] of Object.entries(readAllCollected()))
    add('collected', key, collectedValue(items));
  for (const [key, plan] of Object.entries(readPlans())) {
    add('guidePlan', key, guidePlanValue(plan));
    add('guideProgress', progressKey(key, plan), progressValue(plan));
  }
  return { values, unreadable };
}

function parse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function parsePlan(value: string): TalentPlan | null {
  const plan = parse(value);
  return isTalentPlan(plan) ? plan : null;
}

export function parseCharacter(value: string): OwnCharacter | null {
  const character = parse(value);
  return isOwnCharacter(character) ? character : null;
}

const isNumbers = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((entry) => Number.isInteger(entry) && entry >= 0);

export function parseCollected(value: string): number[] | null {
  const items = parse(value);
  return isNumbers(items) ? items : null;
}

function parseGuidePlan(value: string): SavedPlan | null {
  const plan = { ...(parse(value) as SavedPlan | null), ...NO_PROGRESS };
  return isSavedPlan(plan) ? plan : null;
}

function parseProgress(value: string): GuideProgress | null {
  const progress = parse(value) as Partial<GuideProgress> | null;
  return progress &&
    isNumbers(progress.done) &&
    isNumbers(progress.pinned) &&
    isNumbers(progress.dismissed)
    ? { done: progress.done, pinned: progress.pinned, dismissed: progress.dismissed }
    : null;
}

export function isReadable(id: string, value: string): boolean {
  const { kind, key } = parseSaveId(id);
  switch (kind) {
    case 'talentPlan':
      return parsePlan(value) !== null;
    case 'collected':
      return parseCollected(value) !== null;
    case 'guidePlan':
      return parseGuidePlan(value) !== null;
    case 'guideProgress':
      return parseProgress(value) !== null;
    case 'character': {
      const character = parseCharacter(value);
      return character !== null && characterKey(character) === key;
    }
    default:
      return false;
  }
}

function writeCharacterAt(key: string, character: OwnCharacter | null) {
  const characters = readOwnCharacters();
  const isSaved = (entry: OwnCharacter) => characterKey(entry) === key;
  if (!character) return writeOwnCharacters(characters.filter((entry) => !isSaved(entry)));
  writeOwnCharacters(
    characters.some(isSaved)
      ? characters.map((entry) => (isSaved(entry) ? character : entry))
      : [...characters, character],
  );
}

function writeGuidePlanAt(key: string, plan: SavedPlan | null) {
  const current = readPlans()[key];
  const { done, pinned, dismissed } =
    current?.savedAt === plan?.savedAt ? { ...NO_PROGRESS, ...current } : NO_PROGRESS;
  writePlanAt(key, plan && { ...plan, done, pinned, dismissed });
}

function writeProgressAt(key: string, progress: GuideProgress) {
  const split = key.lastIndexOf('|');
  const character = key.slice(0, split);
  const plan = readPlans()[character];
  if (plan && String(plan.savedAt) === key.slice(split + 1))
    writePlanAt(character, { ...plan, ...progress });
}

export function writeSave(id: string, value: string | null): boolean {
  const { kind, key } = parseSaveId(id);
  const parsed = <T>(read: (value: string) => T | null) => (value === null ? null : read(value));
  if (kind === 'talentPlan') writeTalentPlanAt(key, parsed(parsePlan));
  else if (kind === 'collected') writeCollectedAt(key, parsed(parseCollected) ?? []);
  else if (kind === 'guidePlan') writeGuidePlanAt(key, parsed(parseGuidePlan));
  else if (kind === 'guideProgress') writeProgressAt(key, parsed(parseProgress) ?? NO_PROGRESS);
  else writeCharacterAt(key, parsed(parseCharacter));
  return (readSaves().values.get(id) ?? null) === value;
}

function mergeMarks(base: number[], local: number[], remote: number[]): number[] {
  return [
    ...remote.filter((entry) => local.includes(entry) || !base.includes(entry)),
    ...local.filter((entry) => !remote.includes(entry) && !base.includes(entry)),
  ];
}

export interface Versions {
  base: string | null;
  local: string | null;
  remote: string | null;
}

function mergeCollected({ base, local, remote }: Versions): string | null {
  const items = (value: string | null) => (value === null ? [] : (parseCollected(value) ?? []));
  return collectedValue(
    mergeMarks(items(base), items(local), items(remote)).sort((a, b) => a - b),
  );
}

function mergeProgress({ base, local, remote }: Versions): string | null {
  const [before, here, there] = [base, local, remote].map((value) =>
    value === null ? NO_PROGRESS : (parseProgress(value) ?? NO_PROGRESS),
  );
  const dismissed = mergeMarks(before.dismissed, here.dismissed, there.dismissed);
  return progressValue({
    done: mergeMarks(before.done, here.done, there.done),
    pinned: mergeMarks(before.pinned, here.pinned, there.pinned).filter(
      (step) => !dismissed.includes(step),
    ),
    dismissed,
  });
}

const levelOf = (value: string) => parseCharacter(value)?.level ?? 0;
const savedAtOf = (value: string) => parseGuidePlan(value)?.savedAt ?? 0;

export type Resolution = { ask: true } | { ask: false; value: string | null };

export function resolveConflict(id: string, versions: Versions): Resolution {
  const { kind } = parseSaveId(id);
  const { local, remote } = versions;
  if (kind === 'collected') return { ask: false, value: mergeCollected(versions) };
  if (kind === 'guideProgress') return { ask: false, value: mergeProgress(versions) };
  if (local === null || remote === null) return { ask: false, value: local ?? remote };
  if (kind === 'talentPlan') return { ask: true };
  const order = kind === 'guidePlan' ? savedAtOf : levelOf;
  return { ask: false, value: order(local) > order(remote) ? local : remote };
}

const capitalized = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function characterNameOf(key: string): string {
  const known = readOwnCharacters().find((entry) => characterKey(entry) === key);
  if (known) return `${known.name} ${known.surname}`;
  return key.slice(key.indexOf('|') + 1).split('-').map(capitalized).join(' ');
}
