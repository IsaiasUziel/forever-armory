import {
  isMaxLevel,
  RAID_RESET,
  RAIDS,
  resetDay,
  reviewGear,
  type AttunementProgress,
  type RaidReference,
} from './endgame';
import { reviewLevelingGear, type RatedPiece } from './gear-catalog';
import { reviewLevelingQuests, type QuestPlace } from './quest-catalog';
import { slotNames } from './slot-names';
import { spellCatalogFor } from './spell-catalog';
import { trainersFor } from './trainers';
import { trainingPrioritiesFor, upcomingCoreRanks } from './training-priorities';
import type { Character, Goal, GuideAction, Language, SelectedSpell } from './types';

export const COMPUTED_STEP_IDS = [
  'talents', 'training', 'quests', 'dungeon-quests', 'enchant', 'upgrade', 'attunement', 'first-raid',
] as const;
export type ComputedStepId = (typeof COMPUTED_STEP_IDS)[number];

export interface ComputedStep {
  id: ComputedStepId;
  covers: (action: Pick<GuideAction, 'title' | 'category'>) => boolean;
  settles: RegExp | null;
  action: GuideAction;
}

const about = (topic: RegExp): Pick<ComputedStep, 'covers' | 'settles'> => ({
  covers: ({ title }) => topic.test(title),
  settles: topic,
});

const UPCOMING_RANKS = 3;
const LISTED_PIECES = 3;
const SPELL_TOPIC = /spell|abilit|\brank|t[oó]tem|trainer|hechizo|habilidad|\brango|entrenador|instructor/i;
const REPLACE_GEAR_TOPIC =
  /(upgrade|improve|replace|mejor|reemplaz|cambi).*(gear|piece|slot|equip|pieza|espacio)/i;
const NEW_GEAR_TOPIC =
  /(upgrade|improve|replace|update|mejor|reemplaz|cambi|actualiz).*(gear|armor|piece|slot|equip|pieza|espacio|armadura)|craft|fabric|\bcrea/i;
const QUEST_LOG_TOPIC =
  /(active|current|pending) quests|quest log|misiones (activas|actuales|pendientes|en curso)|registro de misiones/i;

const text = {
  en: {
    talentsTitle: (points: number) =>
      points === 1 ? 'Spend 1 talent point' : `Spend ${points} talent points`,
    talentsBuild: (branches: string) => `Current build: ${branches}.`,
    talentsNext:
      'The Talents tab of this app marks the talents that can take a point now. The total is estimated from your level, so confirm it in game.',
    talentsReason: 'You have fewer points spent than your level allows.',
    trainingTitle: (level: number) => `Check your main spells for level ${level}`,
    rank: (name: string, rank: number) => `${name} rank ${rank}`,
    training: (ranks: string) =>
      `Look in your spellbook for these ranks, newest first: ${ranks}. If one is missing, ask your class trainer.`,
    upcomingRank: (name: string, rank: number, level: number) =>
      `${name} rank ${rank} (level ${level})`,
    upcoming: (ranks: string) => `Not available yet: ${ranks}.`,
    trainingReason: (build: string) =>
      `The spell reference lists these as the main ranks for ${build} at your level.`,
    questsTitle: (count: number, zone: string) =>
      count === 1 ? `Finish your quest in ${zone}` : `Work on your ${count} quests in ${zone}`,
    dungeonTitle: (count: number, dungeon: string) =>
      count === 1
        ? `Finish your quest in ${dungeon} with a group`
        : `Finish your ${count} quests in ${dungeon} with a group`,
    quests: (experience: string, names: string) =>
      `They add up to about ${experience} experience at your level, highest first: ${names}.`,
    quest: (experience: string, name: string) =>
      `${name} gives about ${experience} experience at your level.`,
    eliteQuests: (names: string) => `Elite, better with help: ${names}.`,
    easyQuests: (names: string) => `Also there, but for little or no experience: ${names}.`,
    questsReason: 'In no other zone do your active quests give more experience at your level.',
    dungeonReason: 'In no other dungeon do your active quests give more experience at your level.',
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
    ratedPiece: (slot: string, name: string, itemLevel: number) =>
      `${slot} (${name}, item level ${itemLevel})`,
    outdated: (pieces: string) => `Furthest behind: ${pieces}.`,
    craftable: (pieces: string) =>
      `You already know recipes with a higher item level: ${pieces}.`,
    craftableEmpty: (pieces: string) => `You already know recipes for empty slots: ${pieces}.`,
    nothingToCraft: 'No armor you can craft and wear now clearly beats the item level of what you have on.',
    outdatedReason: (level: number) =>
      `By item level, the pieces furthest behind suit a character at least 10 levels below your level ${level}.`,
    emptyReason: 'Any piece you can wear adds something to an empty slot.',
    craftableReason: 'You can make a piece with a higher item level yourself.',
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
    trainingTitle: (level: number) => `Revisa tus hechizos principales de nivel ${level}`,
    rank: (name: string, rank: number) => `${name} rango ${rank}`,
    training: (ranks: string) =>
      `Busca estos rangos en tu libro de hechizos, del más reciente al más antiguo: ${ranks}. Si falta alguno, consulta al instructor de tu clase.`,
    upcomingRank: (name: string, rank: number, level: number) =>
      `${name} rango ${rank} (nivel ${level})`,
    upcoming: (ranks: string) => `Todavía no disponibles: ${ranks}.`,
    trainingReason: (build: string) =>
      `La referencia de hechizos los señala como los rangos principales de ${build} para tu nivel.`,
    questsTitle: (count: number, zone: string) =>
      count === 1 ? `Completa tu misión de ${zone}` : `Avanza tus ${count} misiones de ${zone}`,
    dungeonTitle: (count: number, dungeon: string) =>
      count === 1
        ? `Completa en grupo tu misión de ${dungeon}`
        : `Completa en grupo tus ${count} misiones de ${dungeon}`,
    quests: (experience: string, names: string) =>
      `Suman unos ${experience} puntos de experiencia a tu nivel, de mayor a menor: ${names}.`,
    quest: (experience: string, name: string) =>
      `${name} da unos ${experience} puntos de experiencia a tu nivel.`,
    eliteQuests: (names: string) => `De élite, mejor con ayuda: ${names}.`,
    easyQuests: (names: string) => `También allí, pero casi sin experiencia: ${names}.`,
    questsReason: 'En ninguna otra zona tus misiones activas dan más experiencia a tu nivel.',
    dungeonReason: 'En ninguna otra mazmorra tus misiones activas dan más experiencia a tu nivel.',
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
    ratedPiece: (slot: string, name: string, itemLevel: number) =>
      `${slot} (${name}, nivel de objeto ${itemLevel})`,
    outdated: (pieces: string) => `Más atrasados: ${pieces}.`,
    craftable: (pieces: string) =>
      `Ya conoces recetas con mayor nivel de objeto: ${pieces}.`,
    craftableEmpty: (pieces: string) => `Ya conoces recetas para espacios vacíos: ${pieces}.`,
    nothingToCraft:
      'Ninguna armadura que sabes fabricar y ya puedes usar supera con claridad el nivel de objeto de lo que llevas.',
    outdatedReason: (level: number) =>
      `Por su nivel de objeto, las piezas más atrasadas corresponden a un personaje al menos 10 niveles por debajo de tu nivel ${level}.`,
    emptyReason: 'Cualquier pieza que puedas usar aporta algo a un espacio vacío.',
    craftableReason: 'Puedes fabricar tú una pieza con mayor nivel de objeto.',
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

export const talentsComplete = ({ specialization }: Pick<Character, 'specialization'>): boolean =>
  specialization?.unspentPoints === 0;

function talentStep(build: Character['specialization'], language: Language): ComputedStep[] {
  if (!build?.unspentPoints) return [];
  const t = text[language];
  const branches = build.branches
    .filter(({ spentPoints }) => spentPoints > 0)
    .map(({ name, spentPoints }) => `${name} ${spentPoints}`)
    .join(', ');
  return [{
    id: 'talents',
    ...about(/talent/i),
    action: action({
      title: t.talentsTitle(build.unspentPoints),
      category: 'talents',
      priority: 'high',
      reason: t.talentsReason,
      nextStep: [branches && t.talentsBuild(branches), t.talentsNext].filter(Boolean).join(' '),
    }),
  }];
}

function trainingStep(
  character: Character,
  goal: Goal,
  language: Language,
  reported: SelectedSpell[],
): ComputedStep[] {
  const spells = spellCatalogFor(character.class, character.race)?.spells ?? [];
  const plan = trainingPrioritiesFor(character, goal, spells);
  const known = new Map(reported.map(({ key, rank }) => [key, rank]));
  const checks = plan.spells
    .flatMap(({ key, priority, suggestedRank }) => {
      const spell = spells.find((entry) => entry.key === key);
      const rank = spell?.ranks.find((entry) => entry.rank === suggestedRank);
      return spell && rank && priority === 'core' && (known.get(key) ?? 0) < rank.rank
        ? [{ name: spell.name, rank: rank.rank, level: rank.level }]
        : [];
    })
    .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  if (!checks.length || !plan.build) return [];
  const t = text[language];
  const upcoming = upcomingCoreRanks(plan, spells, character.level)
    .slice(0, UPCOMING_RANKS)
    .map(({ name, rank, unlocksAtLevel }) => t.upcomingRank(name, rank, unlocksAtLevel))
    .join(', ');
  const [trainer] = trainersFor(character);
  const professions = character.professions.map(({ name }) => name.toLowerCase());
  return [{
    id: 'training',
    covers: ({ title, category }) =>
      category === 'training' &&
      SPELL_TOPIC.test(title) &&
      !professions.some((name) => title.toLowerCase().includes(name)),
    settles: null,
    action: action({
      title: t.trainingTitle(character.level),
      category: 'training',
      priority: 'high',
      reason: t.trainingReason(plan.build),
      nextStep: [
        t.training(checks.map(({ name, rank }) => t.rank(name, rank)).join(', ')),
        upcoming && t.upcoming(upcoming),
      ]
        .filter(Boolean)
        .join(' '),
      trainer: trainer?.name ?? null,
      location: trainer?.city ?? null,
      evidence: 'needs-verification',
      sourceIds: ['forever-spellbook', ...(trainer ? [trainer.id] : [])],
    }),
  }];
}

function placeStep(
  id: 'quests' | 'dungeon-quests',
  { name, experience, quests, elite, easy }: QuestPlace,
  language: Language,
): ComputedStep {
  const t = text[language];
  const inDungeon = id === 'dungeon-quests';
  const place = name.replace(/^The /, '').toLowerCase();
  const total = experience.toLocaleString(language);
  return {
    id,
    covers: ({ title, category }) =>
      category === 'route' &&
      (title.toLowerCase().includes(place) || (!inDungeon && QUEST_LOG_TOPIC.test(title))),
    settles: null,
    action: action({
      title: (inDungeon ? t.dungeonTitle : t.questsTitle)(quests.length + elite.length, name),
      category: 'route',
      priority: 'medium',
      reason: inDungeon ? t.dungeonReason : t.questsReason,
      nextStep: [
        quests.length === 1 ? t.quest(total, quests[0]) : t.quests(total, quests.join(', ')),
        elite.length && t.eliteQuests(elite.join(', ')),
        easy.length && t.easyQuests(easy.join(', ')),
      ]
        .filter(Boolean)
        .join(' '),
      location: name,
      evidence: 'needs-verification',
      sourceIds: ['forever-api', 'forever-quests'],
    }),
  };
}

function questSteps(character: Character, goal: Goal, language: Language): ComputedStep[] {
  const { zone, dungeon } = reviewLevelingQuests(character);
  const inZone = goal === 'leveling' && zone;
  const inDungeon = (goal === 'leveling' || goal === 'dungeons') && dungeon;
  const steps = [
    ...(inZone ? [placeStep('quests', inZone, language)] : []),
    ...(inDungeon ? [placeStep('dungeon-quests', inDungeon, language)] : []),
  ];
  return inZone && inDungeon && inDungeon.experience > inZone.experience
    ? steps.reverse()
    : steps;
}

function levelingGearStep(character: Character, language: Language): ComputedStep[] {
  if (!character.equipment.length) return [];
  const { emptySlots, nothingToCraft, ...review } = reviewLevelingGear(character);
  const outdated = review.outdated.slice(0, LISTED_PIECES);
  const craftable = review.craftable.slice(0, LISTED_PIECES);
  const slots = new Set([...emptySlots, ...[...outdated, ...craftable].map(({ slot }) => slot)]);
  if (!slots.size) return [];
  const t = text[language];
  const slotName = (slot: string) => slotNames[language][slot] ?? slot;
  const list = (pieces: RatedPiece[]) =>
    pieces
      .map(({ slot, name, itemLevel }) => t.ratedPiece(slotName(slot), name, itemLevel))
      .join(', ');
  const worn = new Set(character.equipment.map(({ slot }) => slot));
  const better = craftable.filter(({ slot }) => worn.has(slot));
  const fillers = craftable.filter(({ slot }) => !worn.has(slot));
  return [{
    id: 'upgrade',
    covers: ({ title, category }) => category === 'gear' && NEW_GEAR_TOPIC.test(title),
    settles: null,
    action: action({
      title: t.upgradeTitle(slots.size),
      category: 'gear',
      priority: 'medium',
      reason: outdated.length
        ? t.outdatedReason(character.level)
        : emptySlots.length
          ? t.emptyReason
          : t.craftableReason,
      nextStep: [
        emptySlots.length && t.empty(emptySlots.map(slotName).join(', ')),
        outdated.length && t.outdated(list(outdated)),
        better.length && t.craftable(list(better)),
        fillers.length && t.craftableEmpty(list(fillers)),
        nothingToCraft && t.nothingToCraft,
        t.compare,
      ]
        .filter(Boolean)
        .join(' '),
      evidence: 'needs-verification',
      sourceIds: ['forever-api', 'forever-items'],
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
      ...about(/enchant|encant/i),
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
      ...about(REPLACE_GEAR_TOPIC),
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
    ...about(/onyxia|attunement|drakefire/i),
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
    ...about(new RegExp(raid.name.replace(/^The /, ''), 'i')),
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
  reported: SelectedSpell[] = [],
): ComputedStep[] {
  if (!isMaxLevel(character.level))
    return [
      ...talentStep(character.specialization, language),
      ...trainingStep(character, goal, language, reported),
      ...levelingGearStep(character, language),
      ...questSteps(character, goal, language),
    ];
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
