import type { SelectedSpell } from '../../shared/types';
import { isGoal, MAX_GOALS } from '../../shared/gear-goals';
import { isTalentPlan, type TalentPlan } from '../../shared/talent-plan';
import { freeName, newPlanId, withPlan } from './talent-plans';
import {
  characterKey,
  isOwnCharacter,
  isSavedPlan,
  MAX_SPELLS,
  readAllCollected,
  readAllGoals,
  readAllSelections,
  readFollowedPlans,
  readOwnCharacters,
  readPlans,
  readPlaystyles,
  readTalentPlans,
  readTalentPlansAt,
  talentPlanKey,
  writeCollectedAt,
  writeFollowedPlanAt,
  writeGoalsAt,
  writeOwnCharacters,
  writePlanAt,
  writePlaystyleAt,
  writeSelectionAt,
  writeTalentPlanAt,
  type OwnCharacter,
  type SavedPlan,
} from './storage';

export type SaveKind =
  | 'character'
  | 'talentPlan'
  | 'collected'
  | 'gearGoals'
  | 'guidePlan'
  | 'guideProgress'
  | 'playstyle'
  | 'followedPlan'
  | 'spells';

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

const characterPart = (key: string) => key.split('|', 2).join('|');

export const characterSaveId = (id: string) =>
  saveId({ kind: 'character', key: characterPart(parseSaveId(id).key) });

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

const goalsValue = (goals: string[]) => (goals.length ? JSON.stringify(goals) : null);

type KnownSpell = Pick<SelectedSpell, 'key' | 'name' | 'rank'>;

const isReported = ({ source }: SelectedSpell) => source === 'player-reported';

const spellsValue = (spells: KnownSpell[]) =>
  spells.length
    ? JSON.stringify(
        spells
          .map(({ key, name, rank }) => ({ key, name, rank }))
          .sort((a, b) => (a.key < b.key ? -1 : 1)),
      )
    : null;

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
  for (const [key, goals] of Object.entries(readAllGoals())) add('gearGoals', key, goalsValue(goals));
  for (const [key, plan] of Object.entries(readPlans())) {
    add('guidePlan', key, guidePlanValue(plan));
    add('guideProgress', progressKey(key, plan), progressValue(plan));
  }
  for (const [key, playstyle] of Object.entries(readPlaystyles()))
    add('playstyle', key, JSON.stringify(playstyle));
  for (const [key, id] of Object.entries(readFollowedPlans()))
    add('followedPlan', key, JSON.stringify(id));
  for (const [key, spells] of Object.entries(readAllSelections()))
    if (key.includes('|')) add('spells', key, spellsValue(spells.filter(isReported)));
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

export function parseGoals(value: string): string[] | null {
  const goals = parse(value);
  return Array.isArray(goals) && goals.length <= MAX_GOALS && goals.every(isGoal) ? goals : null;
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

function parseChoice(value: string): string | null {
  const choice = parse(value);
  return typeof choice === 'string' && choice ? choice : null;
}

const isKnownSpell = (value: unknown): value is KnownSpell => {
  const spell = value as Partial<KnownSpell> | null;
  return (
    typeof spell?.key === 'string' &&
    spell.key !== '' &&
    typeof spell.name === 'string' &&
    spell.name !== '' &&
    Number.isInteger(spell.rank) &&
    Number(spell.rank) > 0
  );
};

function parseSpells(value: string): KnownSpell[] | null {
  const spells = parse(value);
  return Array.isArray(spells) && spells.length <= MAX_SPELLS && spells.every(isKnownSpell)
    ? spells
    : null;
}

export function isReadable(id: string, value: string): boolean {
  const { kind, key } = parseSaveId(id);
  switch (kind) {
    case 'talentPlan':
      return parsePlan(value) !== null;
    case 'collected':
      return parseCollected(value) !== null;
    case 'gearGoals':
      return parseGoals(value) !== null;
    case 'guidePlan':
      return parseGuidePlan(value) !== null;
    case 'guideProgress':
      return parseProgress(value) !== null;
    case 'playstyle':
    case 'followedPlan':
      return parseChoice(value) !== null;
    case 'spells':
      return parseSpells(value) !== null;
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

function writeSpellsAt(key: string, spells: KnownSpell[]) {
  const reported = new Set(spells.map((spell) => spell.key));
  const suggested = (readAllSelections()[key] ?? []).filter(
    (spell) => !isReported(spell) && !reported.has(spell.key),
  );
  writeSelectionAt(key, [
    ...spells.map((spell) => ({ ...spell, source: 'player-reported' as const })),
    ...suggested,
  ]);
}

export function writeSave(id: string, value: string | null): boolean {
  const { kind, key } = parseSaveId(id);
  const parsed = <T>(read: (value: string) => T | null) => (value === null ? null : read(value));
  if (kind === 'talentPlan') writeTalentPlanAt(key, parsed(parsePlan));
  else if (kind === 'collected') writeCollectedAt(key, parsed(parseCollected) ?? []);
  else if (kind === 'gearGoals') writeGoalsAt(key, parsed(parseGoals) ?? []);
  else if (kind === 'guidePlan') writeGuidePlanAt(key, parsed(parseGuidePlan));
  else if (kind === 'guideProgress') writeProgressAt(key, parsed(parseProgress) ?? NO_PROGRESS);
  else if (kind === 'playstyle') writePlaystyleAt(key, parsed(parseChoice));
  else if (kind === 'followedPlan') writeFollowedPlanAt(key, parsed(parseChoice));
  else if (kind === 'spells') writeSpellsAt(key, parsed(parseSpells) ?? []);
  else writeCharacterAt(key, parsed(parseCharacter));
  return (readSaves().values.get(id) ?? null) === value;
}

function mergeMarks<T>(base: T[], local: T[], remote: T[]): T[] {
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

function mergeGoals({ base, local, remote }: Versions): string | null {
  const goals = (value: string | null) => (value === null ? [] : (parseGoals(value) ?? []));
  return goalsValue(mergeMarks(goals(base), goals(local), goals(remote)).slice(0, MAX_GOALS));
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

function mergeSpells({ base, local, remote }: Versions): string | null {
  const [before, here, there] = [base, local, remote].map(
    (value) =>
      new Map((value === null ? [] : (parseSpells(value) ?? [])).map((spell) => [spell.key, spell])),
  );
  const merged = [...new Set([...there.keys(), ...here.keys()])].flatMap((key) => {
    const [old, mine, theirs] = [before, here, there].map((spells) => spells.get(key));
    if (mine?.rank === old?.rank) return theirs ?? [];
    if (theirs?.rank === old?.rank) return mine ?? [];
    return (mine?.rank ?? 0) > (theirs?.rank ?? 0) ? (mine ?? []) : (theirs ?? []);
  });
  return spellsValue(merged.slice(0, MAX_SPELLS));
}

const levelOf = (value: string) => parseCharacter(value)?.level ?? 0;
const savedAtOf = (value: string) => parseGuidePlan(value)?.savedAt ?? 0;

export type Resolution = { ask: true } | { ask: false; value: string | null };

export function resolveConflict(id: string, versions: Versions): Resolution {
  const { kind } = parseSaveId(id);
  const { local, remote } = versions;
  if (kind === 'collected') return { ask: false, value: mergeCollected(versions) };
  if (kind === 'gearGoals') return { ask: false, value: mergeGoals(versions) };
  if (kind === 'guideProgress') return { ask: false, value: mergeProgress(versions) };
  if (kind === 'spells') return { ask: false, value: mergeSpells(versions) };
  if (local === null || remote === null) return { ask: false, value: local ?? remote };
  if (kind === 'talentPlan') return { ask: true };
  if (kind === 'playstyle' || kind === 'followedPlan') return { ask: false, value: remote };
  const order = kind === 'guidePlan' ? savedAtOf : levelOf;
  return { ask: false, value: order(local) > order(remote) ? local : remote };
}

export function copyTalentPlan({ id, local, remote }: Record<'id' | 'local' | 'remote', string>) {
  const mine = parsePlan(local);
  const theirs = parsePlan(remote);
  if (!mine || !theirs) return;
  const saveKey = parseSaveId(id).key;
  const key = characterPart(saveKey);
  const others = withPlan(readTalentPlansAt(key), saveKey.slice(key.length + 1), theirs);
  writeTalentPlanAt(talentPlanKey(key, newPlanId()), {
    ...mine,
    name: freeName(others, mine.name),
  });
}

const capitalized = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function characterNameOf(saveKey: string): string {
  const key = characterPart(saveKey);
  const known = readOwnCharacters().find((entry) => characterKey(entry) === key);
  if (known) return `${known.name} ${known.surname}`;
  return key.slice(key.indexOf('|') + 1).split('-').map(capitalized).join(' ');
}
