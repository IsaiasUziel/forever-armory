import type { TalentPlan } from './talent-plan';
import {
  characterKey,
  isOwnCharacter,
  isTalentPlan,
  readOwnCharacters,
  readTalentPlans,
  writeOwnCharacters,
  writeTalentPlanAt,
  type OwnCharacter,
} from './storage';

export type SaveKind = 'character' | 'talentPlan';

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

export function readSaves(): LocalSaves {
  const values = new Map<string, string>();
  const unreadable = new Set<string>();
  for (const character of readOwnCharacters())
    values.set(
      saveId({ kind: 'character', key: characterKey(character) }),
      JSON.stringify(character),
    );
  for (const [key, plan] of Object.entries(readTalentPlans())) {
    const id = saveId({ kind: 'talentPlan', key });
    if (isTalentPlan(plan)) values.set(id, JSON.stringify(plan));
    else unreadable.add(id);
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

export function isReadable(id: string, value: string): boolean {
  const { kind, key } = parseSaveId(id);
  if (kind === 'talentPlan') return parsePlan(value) !== null;
  const character = parseCharacter(value);
  return character !== null && characterKey(character) === key;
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

export function writeSave(id: string, value: string | null): boolean {
  const { kind, key } = parseSaveId(id);
  if (kind === 'talentPlan') writeTalentPlanAt(key, value === null ? null : parsePlan(value));
  else writeCharacterAt(key, value === null ? null : parseCharacter(value));
  return (readSaves().values.get(id) ?? null) === value;
}

const capitalized = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function characterNameOf(key: string): string {
  const known = readOwnCharacters().find((entry) => characterKey(entry) === key);
  if (known) return `${known.name} ${known.surname}`;
  return key.slice(key.indexOf('|') + 1).split('-').map(capitalized).join(' ');
}
