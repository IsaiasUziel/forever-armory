import { REGIONS } from '../../shared/character-path';
import { isGoal, MAX_GOALS } from '../../shared/gear-goals';
import type {
  Character,
  Goal,
  Guide,
  Language,
  Region,
  SelectedSpell,
} from '../../shared/types';
import { isTalentPlan, type TalentPlan } from '../../shared/talent-plan';
import { sortedPlans, type PlanEntry } from './talent-plans';

export function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const writeListeners = new Set<() => void>();

export function onStorageWrite(listener: () => void) {
  writeListeners.add(listener);
  return () => {
    writeListeners.delete(listener);
  };
}

export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
  for (const listener of writeListeners) listener();
}

export const characterKey = (character: Pick<Character, 'region' | 'slug'>) =>
  `${character.region}|${character.slug}`;

export type RecentEntry = {
  region: Region;
  name: string;
  surname: string;
  level: number;
  characterClass: string;
  lastUsed: number;
};

const RECENT_KEY = 'forever-armory.recent.v1';
export const RECENT_LIMIT = 8;
export const recentKey = (entry: RecentEntry) =>
  `${entry.region}|${entry.name.toLowerCase()}|${entry.surname.toLowerCase()}`;

export function readRecent(): RecentEntry[] {
  const parsed = read(RECENT_KEY);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter(
      (entry): entry is RecentEntry =>
        !!entry &&
        typeof entry === 'object' &&
        typeof entry.name === 'string' &&
        typeof entry.surname === 'string' &&
        REGIONS.includes(entry.region),
    )
    .slice(0, RECENT_LIMIT);
}

export const writeRecent = (entries: RecentEntry[]) =>
  write(RECENT_KEY, entries);

export interface OwnCharacter {
  region: Region;
  slug: string;
  name: string;
  surname: string;
  level: number;
  characterClass: string;
  avatar?: string;
}

const OWN_KEY = 'forever-armory.own-characters.v1';

export const ownCharacter = (character: Character): OwnCharacter => ({
  region: character.region,
  slug: character.slug,
  name: character.name,
  surname: character.surname,
  level: character.level,
  characterClass: character.class,
  avatar: character.media.avatar,
});

export function isOwnCharacter(value: unknown): value is OwnCharacter {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return (
    REGIONS.includes(entry.region as Region) &&
    ['slug', 'name', 'surname', 'characterClass'].every(
      (field) => typeof entry[field] === 'string',
    ) &&
    typeof entry.level === 'number' &&
    ['string', 'undefined'].includes(typeof entry.avatar)
  );
}

export function readOwnCharacters(): OwnCharacter[] {
  const parsed = read(OWN_KEY);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isOwnCharacter);
}

export const writeOwnCharacters = (characters: OwnCharacter[]) =>
  write(OWN_KEY, characters);

export const isFavorite = (character: Pick<Character, 'region' | 'slug'>) =>
  readOwnCharacters().some((entry) => characterKey(entry) === characterKey(character));

const SPELLS_KEY = 'forever-armory.spells.v1';
type StoredSelections = Record<string, SelectedSpell[]>;
export const MAX_SPELLS = 60;

function isSelectedSpell(
  value: unknown,
): value is Omit<SelectedSpell, 'source'> & { source?: SelectedSpell['source'] } {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.key === 'string' &&
    entry.key.length > 0 &&
    typeof entry.name === 'string' &&
    entry.name.length > 0 &&
    typeof entry.rank === 'number' &&
    Number.isInteger(entry.rank) &&
    entry.rank > 0 &&
    (entry.source === undefined ||
      entry.source === 'player-reported' ||
      entry.source === 'level-suggestion')
  );
}

export function readAllSelections(): StoredSelections {
  const parsed = read(SPELLS_KEY);
  if (!parsed || typeof parsed !== 'object') return {};
  const store: StoredSelections = {};
  for (const [slug, value] of Object.entries(parsed))
    if (Array.isArray(value))
      store[slug] = value
        .filter(isSelectedSpell)
        .slice(0, MAX_SPELLS)
        .map((picked) => ({
          ...picked,
          source: picked.source ?? 'player-reported',
        }));
  return store;
}

export function readSelection(character: Character): SelectedSpell[] {
  const store = readAllSelections();
  return store[characterKey(character)] ?? store[character.slug] ?? [];
}

export function writeSelectionAt(key: string, spells: SelectedSpell[]) {
  write(SPELLS_KEY, { ...readAllSelections(), [key]: spells });
}

export const writeSelection = (character: Character, spells: SelectedSpell[]) =>
  writeSelectionAt(characterKey(character), spells);

export interface SavedPlan {
  guide: Guide;
  goal: Goal;
  language: Language;
  level: number;
  done: number[];
  pinned?: number[];
  dismissed?: number[];
  savedAt: number;
}

const PLANS_KEY = 'forever-armory.plans.v1';
const PLANS_LIMIT = 8;

export function isSavedPlan(value: unknown): value is SavedPlan {
  if (!value || typeof value !== 'object') return false;
  const plan = value as Partial<SavedPlan>;
  return (
    !!plan.guide &&
    typeof plan.guide.summary === 'string' &&
    Array.isArray(plan.guide.actions) &&
    plan.guide.actions.every(
      (action) =>
        typeof action?.title === 'string' &&
        typeof action.reason === 'string' &&
        typeof action.nextStep === 'string' &&
        Array.isArray(action.sourceIds),
    ) &&
    Array.isArray(plan.guide.sources) &&
    Array.isArray(plan.guide.missingInformation) &&
    ['leveling', 'raids', 'dungeons', 'pvp'].includes(plan.goal ?? '') &&
    typeof plan.level === 'number' &&
    typeof plan.savedAt === 'number' &&
    [plan.done, plan.pinned ?? [], plan.dismissed ?? []].every(Array.isArray)
  );
}

export function readPlans(): Record<string, SavedPlan> {
  const parsed = read(PLANS_KEY);
  if (!parsed || typeof parsed !== 'object') return {};
  return Object.fromEntries(
    Object.entries(parsed).filter((entry): entry is [string, SavedPlan] =>
      isSavedPlan(entry[1]),
    ),
  );
}

export const readPlan = (
  character: Pick<Character, 'region' | 'slug'>,
): SavedPlan | null => readPlans()[characterKey(character)] ?? null;

export function writePlan(
  character: Pick<Character, 'region' | 'slug'>,
  plan: SavedPlan,
) {
  const plans = { ...readPlans(), [characterKey(character)]: plan };
  const own = new Set(readOwnCharacters().map(characterKey));
  write(
    PLANS_KEY,
    Object.fromEntries(
      Object.entries(plans)
        .sort(([, a], [, b]) => b.savedAt - a.savedAt)
        .filter(([key], index) => index < PLANS_LIMIT || own.has(key)),
    ),
  );
}

export function writePlanAt(key: string, plan: SavedPlan | null) {
  const { [key]: _previous, ...others } = readPlans();
  write(PLANS_KEY, plan ? { ...others, [key]: plan } : others);
}

export interface Quota {
  remaining: number;
  resetAt: number;
}

const QUOTA_KEY = 'forever-armory.quota.v1';

export function readQuota(): Quota | null {
  const parsed = read(QUOTA_KEY) as Partial<Quota> | null;
  return parsed &&
    typeof parsed.remaining === 'number' &&
    typeof parsed.resetAt === 'number' &&
    parsed.resetAt > Date.now()
    ? { remaining: parsed.remaining, resetAt: parsed.resetAt }
    : null;
}

export const writeQuota = (quota: Quota) => write(QUOTA_KEY, quota);

function readChoices(storageKey: string): Record<string, string> {
  const parsed = read(storageKey);
  if (!parsed || typeof parsed !== 'object') return {};
  return Object.fromEntries(
    Object.entries(parsed).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '',
    ),
  );
}

function writeChoice(storageKey: string, key: string, choice: string | null) {
  const { [key]: _previous, ...others } = readChoices(storageKey);
  write(storageKey, choice ? { ...others, [key]: choice } : others);
}

const PLAYSTYLES_KEY = 'forever-armory.playstyles.v1';

export const readPlaystyles = () => readChoices(PLAYSTYLES_KEY);

export const readPlaystyle = (character: Pick<Character, 'region' | 'slug'>): string | null =>
  readPlaystyles()[characterKey(character)] ?? null;

export const writePlaystyleAt = (key: string, playstyle: string | null) =>
  writeChoice(PLAYSTYLES_KEY, key, playstyle);

export const writePlaystyle = (
  character: Pick<Character, 'region' | 'slug'>,
  playstyle: string | null,
) => writePlaystyleAt(characterKey(character), playstyle);

const COLLECTED_KEY = 'forever-armory.collected.v1';

const isItemId = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0;

export function readAllCollected(): Record<string, number[]> {
  const parsed = read(COLLECTED_KEY);
  if (!parsed || typeof parsed !== 'object') return {};
  return Object.fromEntries(
    Object.entries(parsed).flatMap(([key, items]) =>
      Array.isArray(items) ? [[key, items.filter(isItemId)]] : [],
    ),
  );
}

export const readCollected = (character: Pick<Character, 'region' | 'slug'>): number[] =>
  readAllCollected()[characterKey(character)] ?? [];

export function writeCollectedAt(key: string, items: Iterable<number>) {
  const { [key]: _previous, ...others } = readAllCollected();
  const sorted = [...items].sort((a, b) => a - b);
  write(COLLECTED_KEY, sorted.length ? { ...others, [key]: sorted } : others);
}

export const writeCollected = (
  character: Pick<Character, 'region' | 'slug'>,
  items: Iterable<number>,
) => writeCollectedAt(characterKey(character), items);

const GOALS_KEY = 'forever-armory.gear-goals.v1';

export function readAllGoals(): Record<string, string[]> {
  const parsed = read(GOALS_KEY);
  if (!parsed || typeof parsed !== 'object') return {};
  return Object.fromEntries(
    Object.entries(parsed).flatMap(([key, goals]) =>
      Array.isArray(goals) ? [[key, goals.filter(isGoal).slice(0, MAX_GOALS)]] : [],
    ),
  );
}

export const readGoals = (character: Pick<Character, 'region' | 'slug'>): string[] =>
  readAllGoals()[characterKey(character)] ?? [];

export function writeGoalsAt(key: string, goals: string[]) {
  const { [key]: _previous, ...others } = readAllGoals();
  write(GOALS_KEY, goals.length ? { ...others, [key]: goals } : others);
}

export const writeGoals = (character: Pick<Character, 'region' | 'slug'>, goals: string[]) =>
  writeGoalsAt(characterKey(character), goals);

const FOLLOWED_PLANS_KEY = 'forever-armory.followed-plans.v1';

export const readFollowedPlans = () => readChoices(FOLLOWED_PLANS_KEY);

export const readFollowedPlan = (character: Pick<Character, 'region' | 'slug'>): string =>
  readFollowedPlans()[characterKey(character)] ?? '';

export const writeFollowedPlanAt = (key: string, id: string | null) =>
  writeChoice(FOLLOWED_PLANS_KEY, key, id);

export const writeFollowedPlan = (
  character: Pick<Character, 'region' | 'slug'>,
  id: string,
) => writeFollowedPlanAt(characterKey(character), id);

const TALENT_PLANS_KEY = 'forever-armory.talent-plans.v1';
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export function readTalentPlans(): Record<string, unknown> {
  const parsed = read(TALENT_PLANS_KEY);
  return isRecord(parsed) ? parsed : {};
}

export const talentPlanKey = (key: string, id: string) => (id ? `${key}|${id}` : key);

export function readTalentPlansAt(key: string): PlanEntry[] {
  return sortedPlans(
    Object.entries(readTalentPlans()).flatMap(([entry, plan]) =>
      isTalentPlan(plan) && (entry === key || entry.startsWith(`${key}|`))
        ? [{ id: entry.slice(key.length + 1), plan }]
        : [],
    ),
  );
}

export const readTalentPlansOf = (character: Pick<Character, 'region' | 'slug'>) =>
  readTalentPlansAt(characterKey(character));

export function writeTalentPlanAt(key: string, plan: TalentPlan | null) {
  const { [key]: _previous, ...others } = readTalentPlans();
  write(TALENT_PLANS_KEY, plan?.order.length ? { ...others, [key]: plan } : others);
}

export const writeTalentPlan = (
  character: Pick<Character, 'region' | 'slug'>,
  id: string,
  plan: TalentPlan | null,
) => writeTalentPlanAt(talentPlanKey(characterKey(character), id), plan);

const LANGUAGE_KEY = 'forever-armory.language.v1';

export function readLanguage(): Language {
  const saved = read(LANGUAGE_KEY);
  if (saved === 'en' || saved === 'es') return saved;
  return navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export const writeLanguage = (language: Language) =>
  write(LANGUAGE_KEY, language);
