import type { AddedStats, ComputedStep, PendingGoal } from '../shared/computed-steps';
import { RAIDS } from '../shared/endgame';
import type { StatKey } from '../shared/item-stats';
import { statLines } from '../shared/loot-equipment';
import lootData from '../shared/loot-catalog.json';
import { professionPattern, skillOf } from '../shared/profession-skill';
import { questPlaces } from '../shared/quest-catalog';
import type { Character, GuideAction } from '../shared/types';
import { SENTENCE_END } from './internal-text';

const REPEATED_ENTRIES = 2;
const ORDER_CLAIM = /\bantes de\b|\bprimer[oa]\b|\bbefore\b|\bfirst\b(?! aid)/i;
const LEARNING_TOPIC =
  /\blearn|\btrain|\bunlock|\brank|class quest|quest for\b|\baprend|\bentren|instructor|\bdesbloque|\brango|misi[oó]n(?:es)? de (?:tu )?clase|misi[oó]n para\b/i;
const TRAVEL_CLAIM =
  /(?<!\p{L})(?:zon[ae]s?|recorr\p{L}*|camino|viaj\p{L}*|cerca|cercan\p{L}*|lejos|ruta|de paso|desv[ií]\p{L}*|travel\p{L}*|trip|near(?:by)?|route|on (?:your|the) way|detour)(?!\p{L})/iu;
const GET_ORDER =
  /(?<!\p{L})(?:consigue|consíguel[oa]|obt[eé]n|recoge|hazte con|(?<!\bto )(?:get|obtain|collect|pick up|grab))(?!\p{L})/iu;
const FINISH_QUEST = String.raw`(?<!\p{L})(?:termin|complet|finaliz|acab|entreg|finish|turn in)`;
const TO_GET = String.raw`(?:(para) (?:obtener|conseguir|recibir|ganar)|(to) (?:get|obtain|earn|receive))( el)?`;
const GEAR_CARE_TOPIC = /enchant|encant|repair|repar/i;
const QUEST_TOPIC = /(?<!\p{L})(?:misi[oó]n(?:es)?|quests?)(?!\p{L})/iu;
const PROFESSION_TOPIC = /(?<!\p{L})(?:profesi[oó]n(?:es)?|oficios?|professions?)(?!\p{L})/iu;
const RANK_NAME = /(?<!\p{L})(?:rangos?|ranks?|journeyman|expert|artisan)(?!\p{L})/iu;
const STAT_CLAIMS: [RegExp, StatKey[]][] = [
  [/(?<!\p{L})(?:aguante|stamina)(?!\p{L})/iu, ['stamina']],
  [/(?<!\p{L})(?:fuerza|strength)(?!\p{L})/iu, ['strength']],
  [/(?<!\p{L})(?:agilidad|agility)(?!\p{L})/iu, ['agility']],
  [/(?<!\p{L})(?:intelecto|inteligencia|intellect)(?!\p{L})/iu, ['intellect']],
  [/(?<!\p{L})(?:esp[ií]ritu|spirit)(?!\p{L})/iu, ['spirit']],
  [
    /(?<!\p{L})(?:poder (?:con|de) (?:los )?hechizos?|spell power)(?!\p{L})/iu,
    [
      'spellDamage', 'healing', 'arcaneDamage', 'fireDamage', 'frostDamage', 'holyDamage',
      'natureDamage', 'shadowDamage',
    ],
  ],
  [
    /(?<!\p{L})(?:poder de ataque|attack power)(?!\p{L})/iu,
    ['attackPower', 'rangedAttackPower', 'strength', 'agility'],
  ],
  [
    /(?<!\p{L})(?:cr[ií]tic[oa]s?|crit(?:ical)?s?)(?!\p{L})/iu,
    ['crit', 'attackCrit', 'spellCrit', 'agility', 'intellect'],
  ],
];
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

const isAboutGear = ({ category }: Pick<GuideAction, 'category'>) =>
  category === 'gear' || category === 'route';

export const repeatsListed = (
  tip: Pick<GuideAction, 'title' | 'category' | 'nextStep'>,
  steps: ComputedStep[],
) =>
  isAboutGear(tip) &&
  steps.some(
    ({ id, quests = [], action }) =>
      quests.some((quest) => mentions(tip.title, quest)) ||
      (id === 'upgrade' &&
        !GEAR_CARE_TOPIC.test(tip.title) &&
        repeatsStep(`${tip.title}. ${tip.nextStep}`, action)),
  );

export const claimsTravel = (reason: string, { location }: Pick<GuideAction, 'location'>) =>
  TRAVEL_CLAIM.test(reason) || (location !== null && mentions(reason, location));

export const claimsMissingStat = (reason: string, adds: AddedStats[]) =>
  STAT_CLAIMS.some(
    ([claim, keys]) =>
      claim.test(reason) &&
      !adds.some(
        ({ stats, effects }) => keys.some((key) => stats[key]) || effects.some((text) => claim.test(text)),
      ),
  );

export const describeAdded = ({ piece, stats, effects }: AddedStats) => ({
  piece,
  stats: [
    ...statLines(stats).map(({ text }) => text),
    ...(stats.armor ? [`+${stats.armor} Armor`] : []),
    ...(stats.dps ? [`+${stats.dps} weapon damage per second`] : []),
  ],
  ...(effects.length ? { effects } : {}),
});

const withQuestAsStep = (sentence: string, { piece, quest }: PendingGoal) =>
  sentence.replace(
    new RegExp(
      `(${FINISH_QUEST}.*?${escaped(quest)}.*?)${TO_GET}(?= (?:\\p{L}+ ){0,3}${escaped(piece)})`,
      'iu',
    ),
    (_, before: string, spanish?: string, _english?: string, article?: string) =>
      `${before}${spanish ? `para acercarte a${article ? 'l' : ''}` : 'to get closer to'}`,
  );

export function withPendingGoals(summary: string, steps: ComputedStep[]): string {
  const step = steps.find(({ pending }) => pending?.length);
  if (!step) return summary;
  const { pending = [], action: { location, title } } = step;
  const isWrong = (sentence: string) =>
    GET_ORDER.test(sentence) &&
    pending.some(
      ({ piece, quest }) =>
        mentions(sentence, piece) &&
        (mentions(sentence, quest) || (location !== null && mentions(sentence, location))),
    );
  const sentences = summary
    .split(SENTENCE_END)
    .map((sentence) => (isWrong(sentence) ? `${title}.` : pending.reduce(withQuestAsStep, sentence)));
  return [...new Set(sentences)].join(' ');
}

const places = [
  ...new Set(
    [
      ...questPlaces,
      ...lootData.dungeons.map(({ name }) => name),
      ...RAIDS.flatMap(({ name, location }) => [name, location]),
    ].map((name) => name.replace(/^The /, '')),
  ),
];

export function isVague(
  { title, nextStep, category, location, trainer }: GuideAction,
  { professions = [], questsInProgress = [] }: Partial<
    Pick<Character, 'professions' | 'questsInProgress'>
  >,
): boolean {
  if (category === 'talents' || category === 'gear' || location || trainer) return false;
  const text = `${title}. ${nextStep}`;
  const named = professions.filter(({ name }) =>
    new RegExp(`(?<!\\p{L})(?:${professionPattern(name)})(?!\\p{L})`, 'iu').test(text),
  );
  if (PROFESSION_TOPIC.test(title) || named.some(({ name }) => mentions(title, name))) {
    const figures = (text.match(/\d+/g) ?? []).map(Number);
    return !(
      RANK_NAME.test(text) ||
      named.some(
        (profession) =>
          figures.some((figure) => figure > skillOf(profession).level) ||
          profession.tiers.some(({ recipes }) => recipes.some(({ name }) => mentions(text, name))),
      )
    );
  }
  const isAboutQuests =
    QUEST_TOPIC.test(title) || questsInProgress.some(({ name }) => mentions(title, name));
  if (category !== 'route' || !isAboutQuests) return false;
  return !(
    [...places, ...questsInProgress.flatMap(({ area }) => area ?? [])].some((place) =>
      mentions(text, place),
    ) || questsInProgress.some(({ name, area }) => !area && mentions(text, name))
  );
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

export const sendsToClassTrainer = (
  { title, nextStep, category, trainer }: Pick<GuideAction, 'title' | 'nextStep' | 'category' | 'trainer'>,
  steps: ComputedStep[],
  trainers: string[],
) =>
  category !== 'talents' &&
  steps.some(({ id }) => id === 'training') &&
  trainers.some((name) => mentions(`${title}. ${nextStep}. ${trainer ?? ''}`, name));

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
