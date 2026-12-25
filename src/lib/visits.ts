import type { Character, EquipmentItem } from '../../shared/types';
import { characterKey, read, write } from './storage';

const VISITS_KEY = 'forever-armory.visits.v1';
export const VISIT_GAP_MS = 30 * 60 * 1000;

interface WornItem {
  slot: string;
  id: number;
  name: string;
}

interface Skill {
  name: string;
  level: number;
}

export interface Snapshot {
  at: number;
  level: number;
  gear: WornItem[] | null;
  skills: Skill[] | null;
  completedQuests: number[] | null;
}

export interface Visit {
  before: Snapshot;
  latest: Snapshot;
}

export interface VisitChanges {
  since: number;
  level: { from: number; to: number } | null;
  gear: { item: EquipmentItem; replaced: string | null }[];
  quests: { id: number; name: string }[];
  skills: { name: string; from: number | null; to: number }[];
}

type CharacterRef = Pick<Character, 'region' | 'slug'>;

const known = <T,>(list: T[] | undefined) => (list?.length ? list : null);

const skillsOf = (character: Character): Skill[] =>
  character.professions.flatMap(({ tiers }) =>
    tiers.map(({ name, level }) => ({ name, level })),
  );

export const snapshotOf = (character: Character, at: number): Snapshot => ({
  at,
  level: character.level,
  gear: known(character.equipment.map(({ slot, id, name }) => ({ slot, id, name }))),
  skills: known(skillsOf(character)),
  completedQuests: known(character.completedQuests?.map(({ id }) => id)),
});

export function nextVisit(previous: Visit | null, now: Snapshot): Visit {
  if (!previous) return { before: now, latest: now };
  const { before, latest } = previous;
  return {
    before: now.at - latest.at > VISIT_GAP_MS ? latest : before,
    latest: {
      ...now,
      gear: now.gear ?? latest.gear,
      skills: now.skills ?? latest.skills,
      completedQuests: now.completedQuests ?? latest.completedQuests,
    },
  };
}

function newGear(before: WornItem[], equipment: EquipmentItem[]) {
  const worn = [...before];
  return equipment
    .filter((item) => {
      const index = worn.findIndex(({ id, name }) => id === item.id && name === item.name);
      if (index < 0) return true;
      worn.splice(index, 1);
      return false;
    })
    .map((item) => ({
      item,
      replaced: worn.find(({ slot }) => slot === item.slot)?.name ?? null,
    }));
}

export function visitChanges(before: Snapshot, character: Character): VisitChanges | null {
  const finished = before.completedQuests && new Set(before.completedQuests);
  const levels = before.skills && new Map(before.skills.map(({ name, level }) => [name, level]));
  const changes: VisitChanges = {
    since: before.at,
    level:
      character.level > before.level ? { from: before.level, to: character.level } : null,
    gear: before.gear ? newGear(before.gear, character.equipment) : [],
    quests: finished
      ? (character.completedQuests ?? []).filter(({ id }) => !finished.has(id))
      : [],
    skills: levels
      ? skillsOf(character)
          .map(({ name, level }) => ({ name, from: levels.get(name) ?? null, to: level }))
          .filter(({ from, to }) => to > (from ?? 0))
      : [],
  };
  return changes.level || changes.gear.length || changes.quests.length || changes.skills.length
    ? changes
    : null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';

const listOf = (value: unknown, fields: Record<string, 'string' | 'number'>) =>
  value === null ||
  (Array.isArray(value) &&
    value.every(
      (entry) =>
        isRecord(entry) &&
        Object.entries(fields).every(([field, type]) => typeof entry[field] === type),
    ));

const isSnapshot = (value: unknown): value is Snapshot =>
  isRecord(value) &&
  typeof value.at === 'number' &&
  typeof value.level === 'number' &&
  listOf(value.gear, { slot: 'string', id: 'number', name: 'string' }) &&
  listOf(value.skills, { name: 'string', level: 'number' }) &&
  (value.completedQuests === null ||
    (Array.isArray(value.completedQuests) &&
      value.completedQuests.every((id) => typeof id === 'number')));

const isVisit = (value: unknown): value is Visit =>
  isRecord(value) && isSnapshot(value.before) && isSnapshot(value.latest);

function readVisits(): Record<string, unknown> {
  const parsed = read(VISITS_KEY);
  return isRecord(parsed) ? parsed : {};
}

export function readVisit(character: CharacterRef): Visit | null {
  const visit = readVisits()[characterKey(character)];
  return isVisit(visit) ? visit : null;
}

const writeVisit = (character: CharacterRef, visit: Visit) =>
  write(VISITS_KEY, { ...readVisits(), [characterKey(character)]: visit });

export function recordVisit(character: Character, at = Date.now()): VisitChanges | null {
  const visit = nextVisit(readVisit(character), snapshotOf(character, at));
  writeVisit(character, visit);
  return visitChanges(visit.before, character);
}

export function dismissChanges(character: CharacterRef) {
  const visit = readVisit(character);
  if (visit) writeVisit(character, { ...visit, before: visit.latest });
}

export function forgetVisits(character: CharacterRef) {
  const { [characterKey(character)]: _forgotten, ...others } = readVisits();
  write(VISITS_KEY, others);
}
