import type { ComputedStep } from '../shared/computed-steps';
import type { Character, GuideAction } from '../shared/types';

const REPEATED_ENTRIES = 2;
const ORDER_CLAIM = /\bantes de\b|\bprimer[oa]\b|\bbefore\b|\bfirst\b(?! aid)/i;
const LEARNING_TOPIC =
  /\blearn|\btrain|\bunlock|\brank|class quest|quest for\b|\baprend|\bentren|instructor|\bdesbloque|\brango|misi[oó]n(?:es)? de (?:tu )?clase|misi[oó]n para\b/i;
const TRAVEL_CLAIM =
  /(?<!\p{L})(?:zon[ae]s?|recorr\p{L}*|camino|viaj\p{L}*|cerca|cercan\p{L}*|lejos|ruta|de paso|desv[ií]\p{L}*|travel\p{L}*|trip|near(?:by)?|route|on (?:your|the) way|detour)(?!\p{L})/iu;
const GET_ORDER =
  /(?<!\p{L})(?:consigue|consíguel[oa]|obt[eé]n|recoge|hazte con|(?<!\bto )(?:get|obtain|collect|pick up|grab))(?!\p{L})/iu;
const SENTENCE_END = /(?<=[.!?])\s+(?=[\p{Lu}¿¡])/u;
const PRIORITIES: GuideAction['priority'][] = ['high', 'medium', 'low'];

const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const mentions = (text: string, name: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escaped(name)}(?![\\p{L}\\p{N}])`, 'iu').test(text);

export function repeatsStep(reason: string, { groups = [] }: Pick<GuideAction, 'groups'>): boolean {
  const named = new Set(
    groups
      .flatMap(({ entries }) => entries)
      .filter(({ name, label }) => mentions(reason, name) || (label && mentions(reason, label)))
      .map(({ name }) => name),
  );
  return named.size >= REPEATED_ENTRIES;
}

export const claimsTravel = (reason: string, { location }: Pick<GuideAction, 'location'>) =>
  TRAVEL_CLAIM.test(reason) || (location !== null && mentions(reason, location));

export function withPendingGoals(summary: string, steps: ComputedStep[]): string {
  const step = steps.find(({ pendingPieces }) => pendingPieces?.length);
  const location = step?.action.location;
  if (!step || !location) return summary;
  const isWrong = (sentence: string) =>
    GET_ORDER.test(sentence) &&
    mentions(sentence, location) &&
    step.pendingPieces!.some((piece) => mentions(sentence, piece));
  const sentences = summary
    .split(SENTENCE_END)
    .map((sentence) => (isWrong(sentence) ? `${step.action.title}.` : sentence));
  return [...new Set(sentences)].join(' ');
}

export function teachesListedSpell(
  { title, category }: Pick<GuideAction, 'title' | 'category'>,
  steps: ComputedStep[],
): boolean {
  if (category !== 'training' && category !== 'route') return false;
  if (!LEARNING_TOPIC.test(title)) return false;
  return steps
    .filter(({ id }) => id === 'training')
    .flatMap(({ action }) => action.groups ?? [])
    .flatMap(({ entries }) => entries)
    .some(({ name }) => mentions(title, name));
}

const laterOf = (a: GuideAction['priority'], b: GuideAction['priority']) =>
  PRIORITIES[Math.max(PRIORITIES.indexOf(a), PRIORITIES.indexOf(b))];

export function afterChosenZone(
  tips: GuideAction[],
  steps: ComputedStep[],
  quests: Character['questsInProgress'],
  chosenPriority: GuideAction['priority'],
): GuideAction[] {
  const chosen = new Set(steps.map(({ action }) => action.location));
  const elsewhere = [
    ...new Set(quests.flatMap(({ area }) => (area && !chosen.has(area) ? [area] : []))),
  ];
  return tips.flatMap((tip) => {
    const text = [tip.title, tip.reason, tip.nextStep, tip.location].filter(Boolean).join('. ');
    if (tip.category !== 'route' || !elsewhere.some((area) => mentions(text, area))) return [tip];
    return ORDER_CLAIM.test(text)
      ? []
      : [{ ...tip, priority: laterOf(tip.priority, chosenPriority) }];
  });
}
