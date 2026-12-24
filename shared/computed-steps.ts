import {
  isMaxLevel,
  RAID_RESET,
  RAIDS,
  resetDay,
  reviewGear,
  type AttunementProgress,
  type RaidReference,
} from './endgame';
import { slotNames } from './slot-names';
import type { Character, Goal, GuideAction, Language } from './types';

export type ComputedStepId = 'talents' | 'enchant' | 'upgrade' | 'attunement' | 'first-raid';

export interface ComputedStep {
  id: ComputedStepId;
  topic: RegExp;
  action: GuideAction;
}

const text = {
  en: {
    talentsTitle: (points: number) =>
      points === 1 ? 'Spend 1 talent point' : `Spend ${points} talent points`,
    talentsBuild: (branches: string) => `Current build: ${branches}.`,
    talentsNext:
      'The Talents tab of this app marks the talents that can take a point now. The total is estimated from your level, so confirm it in game.',
    talentsReason: 'You have fewer points spent than your level allows.',
    enchantTitle: (count: number) =>
      count === 1 ? 'Enchant 1 piece of gear' : `Enchant ${count} pieces of gear`,
    enchant: (slots: string) => `Without an enchantment: ${slots}.`,
    enchantLater: (slots: string) =>
      `Leave these until you replace them, because they are below rare quality: ${slots}.`,
    enchantReason: 'These slots take an enchantment and have none.',
    upgradeTitle: (count: number) =>
      count === 1 ? 'Improve 1 gear slot' : `Improve ${count} gear slots`,
    empty: (slots: string) => `Empty: ${slots}.`,
    weak: (slots: string) => `Below rare quality: ${slots}.`,
    compare: 'Compare the stats before replacing a piece.',
    upgradeReason: 'These are the weakest slots on your profile by quality.',
    attunementTitle: (quest: string) => `Continue toward Onyxia's Lair: ${quest}`,
    active: (quest: string, place: string) =>
      `${quest} is already in your quest log. Continue it here: ${place}.`,
    started: (quest: string, place: string) => `Your next quest is ${quest}: ${place}.`,
    'not-started': (quest: string, place: string) => `Start with ${quest}: ${place}.`,
    attunementReason: (done: number, total: number) =>
      `You have finished ${done} of ${total} steps toward the Drakefire Amulet, which Onyxia's Lair requires.`,
    raidTitle: (raid: string) => `Plan your first raid: ${raid}`,
    raid: (players: number, location: string, day: string, time: string) =>
      `Join a ${players}-player group. The raid is in ${location} and resets every ${day} at ${time}.`,
    raidReason: (bosses: number) =>
      `It is the smallest open raid, with ${bosses} bosses. Blizzard has not published an access requirement for it.`,
  },
  es: {
    talentsTitle: (points: number) =>
      points === 1 ? 'Gasta 1 punto de talento' : `Gasta ${points} puntos de talento`,
    talentsBuild: (branches: string) => `Reparto actual: ${branches}.`,
    talentsNext:
      'La pestaña Talentos de esta app marca los talentos que ya admiten un punto. El total se estima según tu nivel, así que confírmalo en el juego.',
    talentsReason: 'Tienes menos puntos gastados de los que permite tu nivel.',
    enchantTitle: (count: number) =>
      count === 1 ? 'Encanta 1 pieza de equipo' : `Encanta ${count} piezas de equipo`,
    enchant: (slots: string) => `Sin encantamiento: ${slots}.`,
    enchantLater: (slots: string) =>
      `Deja estas para cuando las reemplaces, porque están por debajo de calidad rara: ${slots}.`,
    enchantReason: 'Estos espacios admiten un encantamiento y no tienen ninguno.',
    upgradeTitle: (count: number) =>
      count === 1 ? 'Mejora 1 espacio de equipo' : `Mejora ${count} espacios de equipo`,
    empty: (slots: string) => `Vacíos: ${slots}.`,
    weak: (slots: string) => `Por debajo de calidad rara: ${slots}.`,
    compare: 'Compara los atributos antes de reemplazar una pieza.',
    upgradeReason: 'Son los espacios más débiles de tu perfil según su calidad.',
    attunementTitle: (quest: string) => `Avanza hacia Onyxia's Lair: ${quest}`,
    active: (quest: string, place: string) =>
      `Ya tienes ${quest} en tu registro. Continúala aquí: ${place}.`,
    started: (quest: string, place: string) => `Tu siguiente misión es ${quest}: ${place}.`,
    'not-started': (quest: string, place: string) => `Empieza con ${quest}: ${place}.`,
    attunementReason: (done: number, total: number) =>
      `Completaste ${done} de ${total} pasos hacia el Drakefire Amulet, que Onyxia's Lair exige para entrar.`,
    raidTitle: (raid: string) => `Prepara tu primera banda: ${raid}`,
    raid: (players: number, location: string, day: string, time: string) =>
      `Únete a un grupo de ${players} jugadores. La banda está en ${location} y se reinicia cada ${day} a las ${time}.`,
    raidReason: (bosses: number) =>
      `Es la banda abierta más pequeña, con ${bosses} jefes. Blizzard no ha publicado ningún requisito para entrar.`,
  },
} satisfies Record<Language, unknown>;

const action = (
  fields: Pick<GuideAction, 'title' | 'category' | 'priority' | 'reason' | 'nextStep'> &
    Partial<GuideAction>,
): GuideAction => ({
  trainer: null,
  location: null,
  evidence: 'character-data',
  sourceIds: ['forever-api'],
  computed: true,
  ...fields,
});

export const talentsComplete = ({
  level,
  specialization,
}: Pick<Character, 'level' | 'specialization'>): boolean =>
  isMaxLevel(level) && specialization?.unspentPoints === 0;

function talentStep(build: Character['specialization'], language: Language): ComputedStep[] {
  if (!build?.unspentPoints) return [];
  const t = text[language];
  const branches = build.branches
    .filter(({ spentPoints }) => spentPoints > 0)
    .map(({ name, spentPoints }) => `${name} ${spentPoints}`)
    .join(', ');
  return [{
    id: 'talents',
    topic: /talent/i,
    action: action({
      title: t.talentsTitle(build.unspentPoints),
      category: 'talents',
      priority: 'high',
      reason: t.talentsReason,
      nextStep: [branches && t.talentsBuild(branches), t.talentsNext].filter(Boolean).join(' '),
    }),
  }];
}

function gearSteps(character: Character, language: Language): ComputedStep[] {
  if (!character.equipment.length) return [];
  const t = text[language];
  const { emptySlots, unenchanted, upgradeFirst } = reviewGear(character.equipment);
  const slotName = (slot: string) => slotNames[language][slot] ?? slot;
  const list = (items: { slot: string; name: string }[]) =>
    items.map(({ slot, name }) => `${slotName(slot)} (${name})`).join(', ');
  const weak = new Set(upgradeFirst.map(({ slot }) => slot));
  const keep = unenchanted.filter(({ slot }) => !weak.has(slot));
  const later = unenchanted.filter(({ slot }) => weak.has(slot));
  const steps: ComputedStep[] = [];
  if (keep.length)
    steps.push({
      id: 'enchant',
      topic: /enchant|encant/i,
      action: action({
        title: t.enchantTitle(keep.length),
        category: 'gear',
        priority: 'high',
        reason: t.enchantReason,
        nextStep: [t.enchant(list(keep)), later.length && t.enchantLater(list(later))]
          .filter(Boolean)
          .join(' '),
      }),
    });
  if (emptySlots.length || upgradeFirst.length)
    steps.push({
      id: 'upgrade',
      topic: /(upgrade|improve|replace|mejor|reemplaz|cambi).*(gear|piece|slot|equip|pieza|espacio)/i,
      action: action({
        title: t.upgradeTitle(emptySlots.length + upgradeFirst.length),
        category: 'gear',
        priority: 'medium',
        reason: t.upgradeReason,
        nextStep: [
          emptySlots.length && t.empty(emptySlots.map(slotName).join(', ')),
          upgradeFirst.length && t.weak(list(upgradeFirst)),
          upgradeFirst.length && t.compare,
        ]
          .filter(Boolean)
          .join(' '),
      }),
    });
  return steps;
}

function attunementStep(
  progress: AttunementProgress | null | undefined,
  language: Language,
): ComputedStep[] {
  if (!progress?.next || progress.status === 'done') return [];
  const t = text[language];
  const { quest, place } = progress.next;
  return [{
    id: 'attunement',
    topic: /onyxia|attunement|drakefire/i,
    action: action({
      title: t.attunementTitle(quest),
      category: 'route',
      priority: 'medium',
      reason: t.attunementReason(progress.done, progress.total),
      nextStep: t[progress.status](quest, place),
      location: place,
      evidence: 'blizzard-reference',
      sourceIds: ['blizzard-onyxia'],
    }),
  }];
}

function firstRaidStep(character: Character, language: Language): ComputedStep[] {
  const raid = RAIDS.filter(({ requires }) => !requires).reduce<RaidReference | null>(
    (smallest, entry) => (smallest && smallest.players <= entry.players ? smallest : entry),
    null,
  );
  if (!raid) return [];
  const t = text[language];
  return [{
    id: 'first-raid',
    topic: new RegExp(raid.name.replace(/^The /, ''), 'i'),
    action: action({
      title: t.raidTitle(raid.name),
      category: 'route',
      priority: 'low',
      reason: t.raidReason(raid.bosses),
      nextStep: t.raid(
        raid.players,
        raid.location,
        resetDay(character.region, language),
        RAID_RESET[character.region].time,
      ),
      location: raid.location,
      evidence: 'blizzard-reference',
      sourceIds: ['blizzard-raids'],
    }),
  }];
}

export function computedSteps(
  character: Character,
  goal: Goal,
  language: Language,
): ComputedStep[] {
  if (!isMaxLevel(character.level)) return [];
  return [
    ...talentStep(character.specialization, language),
    ...gearSteps(character, language),
    ...(goal === 'raids'
      ? [
          ...attunementStep(character.endgame?.attunement, language),
          ...firstRaidStep(character, language),
        ]
      : []),
  ];
}
