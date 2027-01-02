import {
  isMaxLevel,
  RAID_RESET,
  RAIDS,
  resetDay,
  reviewGear,
  type AttunementProgress,
  type RaidReference,
} from './endgame';
import {
  dropSource,
  enemyLand,
  improvedSlots,
  inReach,
  type Dungeon,
  type DungeonReview,
} from './dungeon-loot';
import { buildName } from './build-names';
import { questRewards, rewardItem, type RewardLead } from './dungeon-rewards';
import { isPartOf, placeKey } from './dungeon-sheet';
import { reviewLevelingGear, type RatedPiece } from './gear-catalog';
import {
  goalItem,
  stepBefore,
  type GearCatalogs,
  type Goal as GearGoal,
  type PlacedGoal,
} from './gear-goals';
import { enchantFor } from './enchant-reference';
import { isOnlyStats, type ItemStats } from './item-stats';
import { gearFile } from './gear-upgrades';
import {
  isForLater,
  isForSale,
  levelOf,
  reviewGoals,
  type GearReferences,
  type GoalTrip,
  type WantedGear,
} from './goal-trip';
import { emptySlotArt } from './game-art';
import {
  bestDrops,
  dressCollected,
  dungeonNamed,
  lootItem,
  raidLoot,
  raidNamed,
  rankedLoot,
} from './loot-reference';
import { lessonText, nextRankOf, type NextRank } from './profession-ranks';
import { professionPattern } from './profession-skill';
import { likelyPlaystyle, plannedPlaystyle, type Playstyle } from './playstyles';
import type { NextStep } from './quest-chains';
import { reviewLevelingQuests, type ListedQuest, type QuestPlace } from './quest-catalog';
import { lostBonuses } from './set-bonuses';
import { slotNames } from './slot-names';
import { spellCatalogFor } from './spell-catalog';
import { trainersFor } from './trainers';
import { trainingPrioritiesFor, upcomingCoreRanks } from './training-priorities';
import type {
  Character,
  EquipmentItem,
  Goal,
  GuideAction,
  Language,
  PlanEntry,
  PlanGroup,
  PlanLink,
  SelectedSpell,
} from './types';

export type ComputedStepId =
  | 'talents'
  | 'training'
  | 'equip-collected'
  | 'gear-goals'
  | 'quests'
  | 'dungeon-quests'
  | 'enchant'
  | 'upgrade'
  | 'dungeon-loot'
  | 'quest-rewards'
  | 'profession-rank'
  | 'attunement'
  | 'first-raid';

export interface AddedStats {
  piece: string;
  stats: ItemStats;
  effects: string[];
}

export interface PendingGoal {
  piece: string;
  quest: string;
}

export interface ComputedStep {
  id: ComputedStepId;
  covers: (tip: Pick<GuideAction, 'title' | 'category'> & { nextStep?: string }) => boolean;
  settles: RegExp | null;
  leads?: true;
  pending?: PendingGoal[];
  quests?: string[];
  adds?: AddedStats[];
  keepsPriority?: true;
  action: GuideAction;
}

const about = (topic: RegExp): Pick<ComputedStep, 'covers' | 'settles'> => ({
  covers: ({ title }) => topic.test(title),
  settles: topic,
});

const UPCOMING_RANKS = 3;
const LAST_RANKS_FROM = 51;
const LISTED_PIECES = 3;
const LISTED_DROPS = 4;
const LISTED_QUEST_DROPS = 3;
const LISTED_REWARDS = 3;
const LISTED_GOALS = 4;
const LISTED_PLACES = 3;
const LEAST_LOOT_SLOTS = 2;
const SPELL_TOPIC = /spell|abilit|\brank|t[oó]tem|trainer|hechizo|habilidad|\brango|entrenador|instructor/i;
const TRAINER_TOPIC = /trainer|entrenador|instructor/i;
const OTHER_TRAINER_TOPIC =
  /\b(weapon|riding|mounts?\b|pets?\b|profession|alchem|blacksmith|cook|enchant|engineer|first aid|fish|herbal|leatherwork|mining|skinning|tailor|armas?\b|montar|montura|mascota|profesi|oficio|alquimi|herrer|cocin|encant|ingenier|primeros auxilios|pesca|herborist|bot[aá]nic|peleter|miner|desuello|desoll|sastrer)/i;
const REPLACE_GEAR_TOPIC =
  /(upgrade|improve|replace|mejor|reemplaz|cambi).*(gear|piece|slot|equip|pieza|espacio)/i;
const NEW_GEAR_TOPIC =
  /(upgrade|improve|replace|update|mejor|reemplaz|cambi|actualiz).*(gear|armor|piece|slot|equip|pieza|espacio|armadura)|craft|fabric|\bcrea|^(upgrade|improve|replace|compare|mejora|reemplaza|compara|cambia)\b/i;
const DUNGEON_TOPIC = /dungeon|mazmorra|calabozo/i;
const LOOT_TOPIC = /gear|loot|upgrade|drop|equip|bot[ií]n|mejor|pieza/i;
const ERRAND_TOPIC = /quest|misi[oó]n|turn in|deliver|\bnear\b|entrega|\bcerca\b/i;
const COLLECTED_TOPIC =
  /(equip|equíp|wear|put on|p[oó]nte|usa).*(collected|already have|\bbags?\b|recogi|ya tienes|bolsa)/i;
const RANK_TOPIC = /\brank|\brango|train|learn|aprend|entren|instructor|expert|artisan|artesan/i;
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
    lastRanksTitle: 'Check your latest spell ranks',
    rank: (name: string, rank: number) => `${name} rank ${rank}`,
    training: (ranks: string) =>
      `Look in your spellbook for these ranks, newest first: ${ranks}. If one is missing, ask your class trainer.`,
    talentSpell: ({ name, replaces }: { name: string; replaces: string }) =>
      `Use ${name} instead of ${replaces}. You have it from your talents. Ask your class trainer if there are more ranks.`,
    fromTalents: 'from your talents',
    upcomingRank: (name: string, rank: number, level: number) =>
      `${name} rank ${rank} (level ${level})`,
    upcoming: (ranks: string) => `Not available yet: ${ranks}.`,
    trainingReason: (build: string) =>
      `These are the main ranks for ${build} at your level, according to the Forever spell reference.`,
    lastRanksReason: (build: string, from: number, to: number) =>
      `These are the main ranks for ${build} that open from level ${from} to ${to}, according to the Forever spell reference.`,
    fromBooks: (ranks: string) => `Trainers do not teach these, a book does: ${ranks}.`,
    booksGroup: 'Learned from a book',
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
    questsReason: 'In no other zone do your active quests give more experience at your level.',
    dungeonReason: 'In no other dungeon do your active quests give more experience at your level.',
    lootTitle: (dungeon: string, count: number) => `Run ${dungeon} for gear in ${count} slots`,
    drop: (slot: string, name: string, source: string) =>
      `${slot}: ${name} (${source})`,
    loot: (style: string, drops: string) => `Best drop per slot for your playstyle, ${style}: ${drops}.`,
    moreSlots: (count: number) =>
      count === 1 ? 'The loot improves 1 more slot.' : `The loot improves ${count} more slots.`,
    enemyZone: 'The entrance is in a zone of the opposing faction, so travel with your group.',
    lootTab: 'In the Dungeons tab of this app you can see every drop, mark the ones you already have, and change the playstyle.',
    lootReason: 'Of the dungeons at your level, none improves more slots with the loot of its named enemies.',
    questLoot: (dungeon: string, style: string, drops: string) =>
      `${dungeon} also drops gear for your playstyle, ${style}: ${drops}.`,
    rewardsTitle: (count: number, dungeon: string) =>
      count === 1
        ? `Get 1 quest reward in ${dungeon}`
        : `Get ${count} quest rewards in ${dungeon}`,
    rewards: (style: string, rewards: string) =>
      `Quest rewards better than what you wear for ${style}: ${rewards}.`,
    reward: (slot: string, name: string, details: string) => `${slot}: ${name} (${details})`,
    rewardChoice: (options: number) => `choose 1 of ${options}`,
    rewardStart: (giver: string, zone?: string) =>
      `starts with ${giver}${zone ? ` in ${zone}` : ''}`,
    rewardGroup: 'Quest rewards that improve your gear',
    rewardsReason: 'These quests always give the piece, so you do not depend on a drop.',
    withGroup: 'You need a group for this dungeon.',
    equipTitle: (count: number) =>
      count === 1 ? 'Equip 1 piece you collected' : `Equip ${count} pieces you collected`,
    equip: (pieces: string) =>
      `Marked as collected and better than what you wear: ${pieces}. If you no longer have one, clear its mark.`,
    equipReason: (style: string) =>
      `You already have an upgrade for your playstyle, ${style}, without another trip.`,
    goalsTitle: (count: number, where: string) =>
      count === 1 ? `Get 1 of your gear goals ${where}` : `Get ${count} of your gear goals ${where}`,
    goalsProgressTitle: (count: number, where: string) =>
      `Work on ${count} of your gear goals ${where}`,
    goalsIn: (place: string) => `in ${place}`,
    goalsWith: (name: string) => `with ${name}`,
    goalsAt: {
      world: 'at the auction house', pvp: 'in PvP', quest: 'from quests',
    },
    goals: (pieces: string) => `Pieces you marked: ${pieces}.`,
    goalsNext: (places: string) => `Next: ${places}.`,
    goalsReason: 'Start with the gear goals that are easiest to get now.',
    goalsLaterTitle: (level: number) => `Reach level ${level} for your gear goals`,
    goalsLaterReason: 'None of your gear goals is within reach at your level.',
    goalsGroup: 'Your goals here',
    goalsNextGroup: 'Your next goals',
    goalPlaces: { world: 'auction house', pvp: 'PvP', quest: 'quests' },
    goalAfter: (quest: string) => `after ${quest}`,
    goalStep: ({ name, giver, zone, inLog, started }: NextStep) =>
      inLog
        ? `finish ${name} from your quest log`
        : `${started ? 'continue' : 'start'} with the quest ${name}` +
          `${giver ? ` from ${giver}` : ''}${zone ? ` in ${zone}` : ''}`,
    goalSameName: 'after another quest with the same name',
    goalStepsLeft: (count: number) => `${count} steps left before it`,
    goalRecipe: 'you do not know the recipe yet',
    needsGroup: 'You need a group.',
    enchantTitle: (count: number) =>
      count === 1 ? 'Enchant 1 piece of gear' : `Enchant ${count} pieces of gear`,
    enchant: (slots: string) => `Without an enchantment: ${slots}.`,
    enchantLater: (slots: string) =>
      `Leave these until you replace them, because they are below rare quality: ${slots}.`,
    enchantReason: 'These slots take an enchantment and have none.',
    enchantNote: 'We pick by stats. We cannot compare effects such as Crusader.',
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
    rankTitle: (count: number, profession: string) =>
      count === 1
        ? `Learn the next rank of ${profession}`
        : `Learn the next rank of ${count} professions`,
    rankLine: (profession: string, level: number, max: number, lesson: string) =>
      `${profession} (${level} of ${max}): ${lesson}`,
    rankCanLearn: (professions: string) => `You can already learn the next rank of these too: ${professions}.`,
    rankReason:
      'At the cap of its current rank, a profession gains no more points until you learn the next one.',
    rankGroup: 'At the cap',
    canLearnGroup: 'You can already learn the next rank',
    skillOf: (level: number, max: number) => `${level} of ${max}`,
    rankOnly: (rank: number) => `rank ${rank}`,
    atLevel: (level: number) => `level ${level}`,
    itemLevel: (itemLevel: number) => `item level ${itemLevel}`,
    xp: (experience: string) => `${experience} XP`,
    dropSources: {
      several: 'several enemies', more: (count: number) => `and ${count} more`,
    },
    anyWing: 'in any wing',
    spellsGroup: 'Look for these in your spellbook',
    upcomingGroup: 'Not available yet',
    spellsNote: 'If one is missing, ask your class trainer.',
    questsGroup: (experience: string) => `About ${experience} XP in total at your level`,
    eliteGroup: 'Elite, better with help',
    lootGroup: (style: string) => `Best drop per slot for ${style}`,
    collectedGroup: 'Collected and better than what you wear',
    collectedNote: 'If you no longer have one, clear its mark.',
    losesSet: 'loses a set bonus',
    losesSets: (sets: string) => `You would lose a set bonus from ${sets}.`,
    emptyGroup: 'Empty slots',
    weakGroup: 'Below rare quality',
    outdatedGroup: 'Furthest behind',
    craftableGroup: 'You already know the recipe',
    unenchantedGroup: 'Without an enchantment',
    enchantLaterGroup: 'Leave these until you replace them',
  },
  es: {
    talentsTitle: (points: number) =>
      points === 1 ? 'Gasta 1 punto de talento' : `Gasta ${points} puntos de talento`,
    talentsBuild: (branches: string) => `Reparto actual: ${branches}.`,
    talentsNext:
      'La pestaña Talentos de esta app marca los talentos que ya admiten un punto. El total se estima según tu nivel, así que confírmalo en el juego.',
    talentsReason: 'Tienes menos puntos gastados de los que permite tu nivel.',
    trainingTitle: (level: number) => `Revisa tus hechizos principales de nivel ${level}`,
    lastRanksTitle: 'Revisa tus últimos rangos de hechizos',
    rank: (name: string, rank: number) => `${name} rango ${rank}`,
    training: (ranks: string) =>
      `Busca estos rangos en tu libro de hechizos, del más reciente al más antiguo: ${ranks}. Si falta alguno, consulta al instructor de tu clase.`,
    talentSpell: ({ name, replaces }: { name: string; replaces: string }) =>
      `Usa ${name} en lugar de ${replaces}. Lo tienes por tus talentos. Pregunta al instructor de tu clase si hay más rangos.`,
    fromTalents: 'por tus talentos',
    upcomingRank: (name: string, rank: number, level: number) =>
      `${name} rango ${rank} (nivel ${level})`,
    upcoming: (ranks: string) => `Todavía no disponibles: ${ranks}.`,
    trainingReason: (build: string) =>
      `Son los rangos principales de ${build} para tu nivel, según la referencia de hechizos de Forever.`,
    lastRanksReason: (build: string, from: number, to: number) =>
      `Son los rangos principales de ${build} que se abren del nivel ${from} al ${to}, según la referencia de hechizos de Forever.`,
    fromBooks: (ranks: string) => `Estos no los enseña el instructor, se aprenden con un libro: ${ranks}.`,
    booksGroup: 'Se aprenden con un libro',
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
    questsReason: 'En ninguna otra zona tus misiones activas dan más experiencia a tu nivel.',
    dungeonReason: 'En ninguna otra mazmorra tus misiones activas dan más experiencia a tu nivel.',
    lootTitle: (dungeon: string, count: number) =>
      `Ve a ${dungeon} por equipo para ${count} espacios`,
    drop: (slot: string, name: string, source: string) =>
      `${slot}: ${name} (${source})`,
    loot: (style: string, drops: string) => `Lo mejor por espacio para tu estilo de juego, ${style}: ${drops}.`,
    moreSlots: (count: number) =>
      count === 1 ? 'El botín mejora 1 espacio más.' : `El botín mejora ${count} espacios más.`,
    enemyZone: 'La entrada está en una zona de la facción contraria, así que viaja con tu grupo.',
    lootTab:
      'En la pestaña Mazmorras de esta app puedes ver todo el botín, marcar lo que ya tienes y cambiar el estilo de juego.',
    lootReason:
      'Entre las mazmorras de tu nivel, ninguna mejora más espacios con el botín de sus enemigos con nombre.',
    questLoot: (dungeon: string, style: string, drops: string) =>
      `${dungeon} también suelta equipo para tu estilo de juego, ${style}: ${drops}.`,
    rewardsTitle: (count: number, dungeon: string) =>
      count === 1
        ? `Consigue 1 recompensa de misión en ${dungeon}`
        : `Consigue ${count} recompensas de misión en ${dungeon}`,
    rewards: (style: string, rewards: string) =>
      `Recompensas de misión mejores que lo que llevas para ${style}: ${rewards}.`,
    reward: (slot: string, name: string, details: string) => `${slot}: ${name} (${details})`,
    rewardChoice: (options: number) => `eliges 1 de ${options}`,
    rewardStart: (giver: string, zone?: string) =>
      `empieza con ${giver}${zone ? ` en ${zone}` : ''}`,
    rewardGroup: 'Recompensas de misión que mejoran tu equipo',
    rewardsReason: 'Estas misiones siempre dan la pieza, así que no dependes de que te caiga.',
    withGroup: 'Necesitas un grupo para esta mazmorra.',
    equipTitle: (count: number) =>
      count === 1 ? 'Equípate 1 pieza que ya recogiste' : `Equípate ${count} piezas que ya recogiste`,
    equip: (pieces: string) =>
      `Marcado como recogido y mejor que lo que llevas: ${pieces}. Si ya no tienes alguna, desmárcala.`,
    equipReason: (style: string) =>
      `Ya tienes una mejora para tu estilo de juego, ${style}, sin hacer otro viaje.`,
    goalsTitle: (count: number, where: string) => `Consigue ${count} de tus objetivos ${where}`,
    goalsProgressTitle: (count: number, where: string) =>
      `Avanza ${count} de tus objetivos ${where}`,
    goalsIn: (place: string) => `en ${place}`,
    goalsWith: (name: string) => `con ${name}`,
    goalsAt: {
      world: 'en la casa de subastas', pvp: 'en JcJ', quest: 'con misiones',
    },
    goals: (pieces: string) => `Piezas que marcaste: ${pieces}.`,
    goalsNext: (places: string) => `Después: ${places}.`,
    goalsReason: 'Empieza por los objetivos más fáciles de conseguir ahora.',
    goalsLaterTitle: (level: number) => `Sube a nivel ${level} para tus objetivos`,
    goalsLaterReason: 'Con tu nivel todavía no puedes conseguir ninguno de tus objetivos.',
    goalsGroup: 'Tus objetivos aquí',
    goalsNextGroup: 'Tus siguientes objetivos',
    goalPlaces: { world: 'casa de subastas', pvp: 'JcJ', quest: 'misiones' },
    goalAfter: (quest: string) => `después de ${quest}`,
    goalStep: ({ name, giver, zone, inLog, started }: NextStep) =>
      inLog
        ? `termina ${name} de tu registro de misiones`
        : `${started ? 'sigue con' : 'empieza por'} la misión ${name}` +
          `${giver ? ` de ${giver}` : ''}${zone ? ` en ${zone}` : ''}`,
    goalSameName: 'después de otra misión con el mismo nombre',
    goalStepsLeft: (count: number) => `faltan ${count} pasos antes`,
    goalRecipe: 'todavía no conoces la receta',
    needsGroup: 'Necesitas un grupo.',
    enchantTitle: (count: number) =>
      count === 1 ? 'Encanta 1 pieza de equipo' : `Encanta ${count} piezas de equipo`,
    enchant: (slots: string) => `Sin encantamiento: ${slots}.`,
    enchantLater: (slots: string) =>
      `Deja estas para cuando las reemplaces, porque están por debajo de calidad rara: ${slots}.`,
    enchantReason: 'Estos espacios admiten un encantamiento y no tienen ninguno.',
    enchantNote: 'Elegimos por atributos. No podemos comparar efectos como Crusader.',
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
    rankTitle: (count: number, profession: string) =>
      count === 1
        ? `Aprende el siguiente rango de ${profession}`
        : `Aprende el siguiente rango de ${count} profesiones`,
    rankLine: (profession: string, level: number, max: number, lesson: string) =>
      `${profession} (${level} de ${max}): ${lesson}`,
    rankCanLearn: (professions: string) => `También puedes aprender ya el siguiente rango de: ${professions}.`,
    rankReason:
      'Una profesión en el tope de su rango no gana más puntos hasta que aprendes el siguiente.',
    rankGroup: 'En el tope',
    canLearnGroup: 'Ya puedes aprender el siguiente rango',
    skillOf: (level: number, max: number) => `${level} de ${max}`,
    rankOnly: (rank: number) => `rango ${rank}`,
    atLevel: (level: number) => `nivel ${level}`,
    itemLevel: (itemLevel: number) => `nivel de objeto ${itemLevel}`,
    xp: (experience: string) => `${experience} XP`,
    dropSources: {
      several: 'varios enemigos', more: (count: number) => `y ${count} más`,
    },
    anyWing: 'en cualquier ala',
    spellsGroup: 'Búscalos en tu libro de hechizos',
    upcomingGroup: 'Todavía no disponibles',
    spellsNote: 'Si falta alguno, consulta al instructor de tu clase.',
    questsGroup: (experience: string) => `Unos ${experience} XP en total a tu nivel`,
    eliteGroup: 'De élite, mejor con ayuda',
    lootGroup: (style: string) => `Lo mejor por espacio para ${style}`,
    collectedGroup: 'Recogido y mejor que lo que llevas',
    collectedNote: 'Si ya no tienes alguna pieza, desmárcala.',
    losesSet: 'pierdes un bono de conjunto',
    losesSets: (sets: string) => `Perderías un bono de conjunto de ${sets}.`,
    emptyGroup: 'Espacios vacíos',
    weakGroup: 'Por debajo de calidad rara',
    outdatedGroup: 'Más atrasados',
    craftableGroup: 'Ya conoces la receta',
    unenchantedGroup: 'Sin encantamiento',
    enchantLaterGroup: 'Déjalas para cuando las reemplaces',
  },
} satisfies Record<Language, unknown>;

const listed = (...groups: PlanGroup[]): PlanGroup[] =>
  groups.filter(({ entries }) => entries.length);

const slotLabel = (slot: string, language: Language) => slotNames[language][slot] ?? slot;

const emptyEntry = (slot: string, language: Language): PlanEntry => ({
  name: slotLabel(slot, language),
  icon: emptySlotArt(slot),
  emptySlot: true,
});

const itemEntry = (item: EquipmentItem, language: Language, detail?: string): PlanEntry => ({
  name: item.name,
  label: slotLabel(item.slot, language),
  icon: item.icon,
  item,
  ...(detail ? { detail } : {}),
});

const wornEntries = (
  pieces: { slot: string; itemLevel?: number }[],
  { equipment }: Character,
  language: Language,
): PlanEntry[] =>
  pieces.flatMap(({ slot, itemLevel }) => {
    const item = equipment.find((worn) => worn.slot === slot);
    return item
      ? [itemEntry(item, language, itemLevel ? text[language].itemLevel(itemLevel) : undefined)]
      : [];
  });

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
      links: [{ tab: 'talents' }],
    }),
  }];
}

function trainingStep(
  character: Character,
  goal: Goal,
  language: Language,
  reported: SelectedSpell[],
  playstyle: string | null | undefined,
): ComputedStep[] {
  const spells = spellCatalogFor(character.class, character.race)?.spells ?? [];
  const plan = trainingPrioritiesFor(character, goal, spells, playstyle);
  const known = new Map(reported.map(({ key, rank }) => [key, rank]));
  const t = text[language];
  const isCapped = isMaxLevel(character.level);
  const from = isCapped ? LAST_RANKS_FROM : 1;
  const unconfirmed = plan.spells
    .flatMap(({ key, priority, suggestedRank }) => {
      const spell = spells.find((entry) => entry.key === key);
      if (!spell || priority !== 'core' || suggestedRank === null) return [];
      const { icon, name, ranks } = spell;
      const upTo = ranks.filter(({ rank }) => rank <= suggestedRank);
      return [upTo.findLast(({ book }) => !book), upTo.findLast(({ book }) => book)].flatMap(
        (entry) =>
          entry && entry.level >= from && (known.get(key) ?? 0) < entry.rank
            ? [{
                key, icon, ...entry, name,
                ...(ranks.length > 1
                  ? { label: t.rank(name, entry.rank), rankText: t.rankOnly(entry.rank) }
                  : { label: name, rankText: undefined }),
              }]
            : [],
      );
    })
    .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  const checks = unconfirmed.filter(({ book }) => !book);
  const books = unconfirmed.filter(({ book }) => book);
  if (!checks.length || !plan.build) return [];
  const build = buildName(plan.build, language);
  const locked = upcomingCoreRanks(plan, spells, character.level).slice(0, UPCOMING_RANKS);
  const upcoming = locked
    .map(({ name, rank, unlocksAtLevel }) => t.upcomingRank(name, rank, unlocksAtLevel))
    .join(', ');
  const [trainer] = trainersFor(character);
  const professions = character.professions.map(({ name }) => name.toLowerCase());
  return [{
    id: 'training',
    ...(isCapped ? { keepsPriority: true as const } : {}),
    covers: ({ title, category }) =>
      (category === 'training'
        ? SPELL_TOPIC.test(title)
        : TRAINER_TOPIC.test(title) && !OTHER_TRAINER_TOPIC.test(title)) &&
      !professions.some((name) => title.toLowerCase().includes(name)),
    settles: null,
    action: action({
      title: isCapped ? t.lastRanksTitle : t.trainingTitle(character.level),
      category: 'training',
      priority: isCapped ? 'medium' : 'high',
      reason: isCapped
        ? t.lastRanksReason(build, from, character.level)
        : t.trainingReason(build),
      nextStep: [
        t.training(checks.map(({ label }) => label).join(', ')),
        books.length && t.fromBooks(books.map(({ label, book }) => `${label} (${book})`).join(', ')),
        ...plan.talentSpells.map(t.talentSpell),
        upcoming && t.upcoming(upcoming),
      ]
        .filter(Boolean)
        .join(' '),
      trainer: trainer?.name ?? null,
      location: trainer?.city ?? null,
      evidence: 'needs-verification',
      sourceIds: ['forever-spellbook', ...(trainer ? ['forever-trainers'] : [])],
      groups: listed(
        {
          title: t.spellsGroup,
          entries: [
            ...plan.talentSpells.map(({ name }) => ({ name, detail: t.fromTalents })),
            ...checks.map(({ key, icon, name, rank, rankText }) => ({
              name, icon, detail: rankText, spell: { key, rank },
            })),
          ],
        },
        {
          title: t.booksGroup,
          entries: books.map(({ key, icon, name, rank, rankText, book }) => ({
            name, icon, detail: [rankText, book].filter(Boolean).join(' · '), spell: { key, rank },
          })),
        },
        {
          title: t.upcomingGroup,
          entries: locked.map(({ key, name, rank, unlocksAtLevel }) => ({
            name,
            icon: spells.find((spell) => spell.key === key)?.icon,
            detail: `${t.rankOnly(rank)} · ${t.atLevel(unlocksAtLevel)}`,
            spell: { key, rank },
          })),
        },
      ),
      note: t.spellsNote,
    }),
  }];
}

const aboutDungeonLoot = (title: string) => DUNGEON_TOPIC.test(title) && LOOT_TOPIC.test(title);

function listDrops(review: DungeonReview, language: Language, limit = LISTED_DROPS): string {
  return bestDrops(review)
    .slice(0, limit)
    .map(({ slot, piece, bosses }) =>
      text[language].drop(
        slotLabel(slot, language),
        piece.name,
        dropSource(bosses, text[language].dropSources),
      ),
    )
    .join('; ');
}

const lootGroup = (
  review: DungeonReview,
  style: Playstyle,
  character: Character,
  language: Language,
  limit = LISTED_DROPS,
): PlanGroup => ({
  title: text[language].lootGroup(style.name[language]),
  entries: bestDrops(review)
    .slice(0, limit)
    .map((drop) =>
      itemEntry(
        lootItem(drop, character),
        language,
        [
          dropSource(drop.bosses, text[language].dropSources),
          ...(drop.lostBonuses.length ? [text[language].losesSet] : []),
        ].join(' · '),
      ),
    ),
});

interface StepExtra {
  sentence: string;
  group: PlanGroup;
}

function rewardExtra(
  leads: RewardLead[],
  style: Playstyle,
  character: Character,
  language: Language,
): StepExtra | undefined {
  if (!leads.length) return undefined;
  const t = text[language];
  const chosen = leads.slice(0, LISTED_REWARDS).map(({ drop, quest, options, active }) => ({
    drop,
    details: [
      quest.name,
      options && t.rewardChoice(options),
      !active && quest.giver && t.rewardStart(quest.giver, quest.zone),
    ].filter(Boolean),
  }));
  return {
    sentence: t.rewards(
      style.name[language],
      chosen
        .map(({ drop, details }) =>
          t.reward(slotLabel(drop.slot, language), drop.piece.name, details.join(', ')),
        )
        .join('; '),
    ),
    group: {
      title: t.rewardGroup,
      entries: chosen.map(({ drop, details }) =>
        itemEntry(rewardItem(drop, character), language, details.join(' · ')),
      ),
    },
  };
}

function rewardStep(
  { id, name }: Pick<Dungeon, 'id' | 'name'>,
  leads: RewardLead[],
  extra: StepExtra,
  character: Character,
  language: Language,
): ComputedStep {
  const t = text[language];
  const pieces = leads.map(({ drop }) => drop.piece.name.toLowerCase());
  const caveats = [
    t.withGroup,
    enemyLand({ id }, character) === 'zone' && t.enemyZone,
  ].filter(Boolean);
  return {
    id: 'quest-rewards',
    covers: ({ title, category }) =>
      (category === 'route' || category === 'gear') &&
      [placeKey(name), ...pieces].some((known) => title.toLowerCase().includes(known)),
    settles: null,
    action: action({
      title: t.rewardsTitle(Math.min(leads.length, LISTED_REWARDS), name),
      category: 'route',
      priority: 'medium',
      reason: t.rewardsReason,
      nextStep: [extra.sentence, ...caveats].join(' '),
      location: name,
      evidence: 'needs-verification',
      sourceIds: ['forever-api', 'forever-quests'],
      groups: [extra.group],
      note: caveats.join(' '),
      links: [{ tab: 'dungeons', dungeon: { id, name } }],
    }),
  };
}

function lootStep(
  review: DungeonReview,
  style: Playstyle,
  character: Character,
  language: Language,
  rewards?: StepExtra,
): ComputedStep {
  const t = text[language];
  const { name } = review.dungeon;
  const count = improvedSlots(review).length;
  const caveats = [
    count > LISTED_DROPS && t.moreSlots(count - LISTED_DROPS),
    enemyLand(review.dungeon, character) === 'zone' && t.enemyZone,
  ].filter(Boolean);
  return {
    id: 'dungeon-loot',
    covers: ({ title, category }) =>
      aboutDungeonLoot(title) ||
      (title.toLowerCase().includes(placeKey(name)) &&
        (category === 'gear' ||
          LOOT_TOPIC.test(title) ||
          (category === 'route' && !ERRAND_TOPIC.test(title)))),
    settles: null,
    action: action({
      title: t.lootTitle(name, count),
      category: 'gear',
      priority: 'medium',
      reason: t.lootReason,
      nextStep: [
        t.loot(style.name[language], listDrops(review, language)),
        ...caveats,
        rewards?.sentence,
        t.lootTab,
      ]
        .filter(Boolean)
        .join(' '),
      location: name,
      evidence: 'needs-verification',
      sourceIds: ['forever-api', 'forever-loot', ...(rewards ? ['forever-quests'] : [])],
      groups: [
        lootGroup(review, style, character, language),
        ...(rewards ? [rewards.group] : []),
      ],
      ...(caveats.length ? { note: caveats.join(' ') } : {}),
      links: [{ tab: 'dungeons', dungeon: { id: review.dungeon.id, name } }],
    }),
  };
}

function stepDetails(step: NextStep, quest: string, language: Language): string[] {
  const t = text[language];
  const isSameName = step.name === quest && !step.inLog && !step.giver && !step.zone;
  return [
    isSameName ? t.goalSameName : t.goalStep(step),
    ...(step.left > 1 ? [t.goalStepsLeft(step.left)] : []),
  ];
}

function goalDetails(
  goal: GearGoal,
  catalogs: GearCatalogs,
  step: NextStep | null,
  language: Language,
): string[] {
  const t = text[language];
  const { source, group, inLog, after, anyWing } = goal.upgrade.ways[0];
  switch (source.kind) {
    case 'quest': {
      const { name, giver, zone } = catalogs.get(
        gearFile(goal.upgrade.rating.slot)!,
      )!.quests[source.quest];
      return [
        name,
        ...(source.options ? [t.rewardChoice(source.options)] : []),
        ...(step
          ? stepDetails(step, name, language)
          : [
              ...(!inLog && giver ? [t.rewardStart(giver, zone)] : []),
              ...(after && after !== name ? [t.goalAfter(after)] : []),
            ]),
      ];
    }
    case 'dungeon':
    case 'raid':
      return [dropSource(source.bosses, t.dropSources), ...(anyWing ? [t.anyWing] : [])];
    case 'creature':
      return [dropSource(source.names, t.dropSources)];
    case 'vendor':
      return [source.name];
    case 'crafted':
      return group === 'effort' ? [t.goalRecipe] : [];
    case 'world':
    case 'reputation':
    case 'pvp':
      return [];
  }
}

function takesGroup({ upgrade: { ways: [way], rating } }: GearGoal, catalogs: GearCatalogs): boolean {
  const { source, group } = way;
  if (group !== 'effort') return false;
  if (source.kind === 'quest')
    return catalogs.get(gearFile(rating.slot)!)!.quests[source.quest].group !== undefined;
  return source.kind === 'dungeon' || source.kind === 'raid';
}

function goalPlace(goal: PlacedGoal, language: Language): string {
  const { goalPlaces } = text[language];
  if (isForSale(goal)) return goalPlaces.world;
  if (goal.place) return goal.place;
  return goal.kind === 'pvp' || goal.kind === 'quest' ? goalPlaces[goal.kind] : goalPlaces.world;
}

function whereToGo({ kind, place }: GoalTrip, language: Language): string {
  const t = text[language];
  if (place) return kind === 'crafted' || kind === 'reputation' ? t.goalsWith(place) : t.goalsIn(place);
  return kind === 'pvp' || kind === 'quest' ? t.goalsAt[kind] : t.goalsAt.world;
}

function placeAndLevel(goal: PlacedGoal, language: Language): string[] {
  const level = levelOf(goal);
  return [goalPlace(goal, language), ...(level ? [text[language].atLevel(level)] : [])];
}

function questOf(
  { upgrade: { rating, ways: [{ source }] } }: GearGoal,
  catalogs: GearCatalogs,
): string[] {
  return source.kind === 'quest'
    ? [catalogs.get(gearFile(rating.slot)!)!.quests[source.quest].name]
    : [];
}

const listGoals = (listing: { goal: GearGoal; details: string[] }[], language: Language) =>
  text[language].goals(
    listing
      .map(({ goal: { upgrade: { rating } }, details }) => {
        const slot = slotLabel(rating.slot, language);
        return details.length
          ? text[language].reward(slot, rating.piece.name, details.join(', '))
          : `${slot}: ${rating.piece.name}`;
      })
      .join('; '),
  );

function aboutGoals(goals: GearGoal[]): ComputedStep['covers'] {
  const names = goals.map(({ upgrade: { rating, suffix } }) =>
    rating.piece.name.replace(suffix ? ` ${suffix}` : '', '').toLowerCase(),
  );
  return ({ title, category, nextStep = '' }) => {
    const said = `${title} ${nextStep}`.toLowerCase();
    return (category === 'gear' || category === 'route') && names.some((name) => said.includes(name));
  };
}

const addedBy = ({ upgrade: { rating: { piece, changes } } }: GearGoal): AddedStats => ({
  piece: piece.name,
  stats: Object.fromEntries(
    changes.filter(({ value }) => value > 0).map(({ key, value }) => [key, value]),
  ),
  effects: (piece.effects ?? []).filter((effect) => !isOnlyStats(effect)),
});

function laterGoalStep(
  goals: PlacedGoal[],
  catalogs: GearCatalogs,
  character: Character,
  language: Language,
): ComputedStep {
  const t = text[language];
  const listing = goals
    .slice(0, LISTED_GOALS)
    .map((goal) => ({ goal, details: placeAndLevel(goal, language) }));
  return {
    id: 'gear-goals',
    keepsPriority: true,
    covers: aboutGoals(goals),
    settles: null,
    adds: listing.map(({ goal }) => addedBy(goal)),
    action: action({
      title: t.goalsLaterTitle(levelOf(goals[0])),
      category: 'gear',
      priority: 'low',
      reason: t.goalsLaterReason,
      nextStep: listGoals(listing, language),
      evidence: 'needs-verification',
      sourceIds: ['forever-api', 'forever-loot'],
      groups: [{
        title: t.goalsNextGroup,
        entries: listing.map(({ goal, details }) =>
          itemEntry(goalItem(goal, catalogs, character), language, details.join(' · ')),
        ),
      }],
      links: [{ tab: 'character' }],
    }),
  };
}

const lootLink = (place: Pick<Dungeon, 'id' | 'name'> | undefined): PlanLink[] =>
  place ? [{ tab: 'dungeons', dungeon: { id: place.id, name: place.name } }] : [];

function goalStep(
  trip: GoalTrip,
  extras: StepExtra[],
  { catalogs, chains = null }: GearReferences,
  character: Character,
  language: Language,
): ComputedStep {
  const t = text[language];
  const { kind, place, dungeon, isPurchase } = trip;
  const steps = new Map(trip.goals.map((goal) => [goal, stepBefore(goal, chains, character)]));
  const stepOf = (goal: GearGoal) => steps.get(goal) ?? null;
  const here = trip.goals.slice(0, LISTED_GOALS).map((goal) => ({
    goal,
    details: isPurchase ? [] : goalDetails(goal, catalogs, stepOf(goal), language),
  }));
  const next = trip.next.slice(0, LISTED_GOALS);
  const caveats = [
    !isPurchase &&
      trip.goals.some((goal) => !stepOf(goal) && takesGroup(goal, catalogs)) &&
      t.needsGroup,
    dungeon && enemyLand(dungeon, character) !== null && t.enemyZone,
  ].filter(Boolean);
  const nextPlaces = [
    ...new Set(
      trip.next.filter((goal) => !isForLater(goal)).map((goal) => goalPlace(goal, language)),
    ),
  ];
  const unlisted = nextPlaces.length - LISTED_PLACES;
  const namesGoal = aboutGoals([...trip.goals, ...trip.next]);
  const isInstance = dungeon !== undefined || kind === 'raid';
  const pending = trip.goals.flatMap((goal) => {
    const step = stepOf(goal);
    return step ? [{ piece: goal.upgrade.rating.piece.name, quest: step.name }] : [];
  });
  const quests = new Set([
    ...pending.map(({ quest }) => quest),
    ...trip.goals.flatMap((goal) => questOf(goal, catalogs)),
  ]);
  const title = pending.length ? t.goalsProgressTitle : t.goalsTitle;
  return {
    id: 'gear-goals',
    keepsPriority: true,
    covers: (tip) =>
      namesGoal(tip) ||
      (isInstance &&
        (tip.category === 'gear' || tip.category === 'route') &&
        (aboutDungeonLoot(tip.title) ||
          (tip.title.toLowerCase().includes(placeKey(place!)) && !ERRAND_TOPIC.test(tip.title)))),
    settles: null,
    pending,
    quests: [...quests],
    adds: here.map(({ goal }) => addedBy(goal)),
    action: action({
      title: title(trip.goals.length, whereToGo(trip, language)),
      category: 'gear',
      priority: isPurchase ? 'medium' : 'high',
      reason: t.goalsReason,
      nextStep: [
        listGoals(here, language),
        ...caveats,
        ...extras.map(({ sentence }) => sentence),
        nextPlaces.length &&
          t.goalsNext(
            nextPlaces.slice(0, LISTED_PLACES).join(', ') +
              (unlisted > 0 ? ` ${t.dropSources.more(unlisted)}` : ''),
          ),
      ]
        .filter(Boolean)
        .join(' '),
      location: kind === 'crafted' || kind === 'reputation' ? null : place,
      evidence: 'needs-verification',
      sourceIds: [
        'forever-api',
        'forever-loot',
        ...(trip.goals.some(({ upgrade }) => upgrade.ways[0].source.kind === 'quest')
          ? ['forever-quests']
          : []),
      ],
      groups: listed(
        {
          title: t.goalsGroup,
          entries: here.map(({ goal, details }) =>
            itemEntry(goalItem(goal, catalogs, character), language, details.join(' · ')),
          ),
        },
        ...extras.map(({ group }) => group),
        {
          title: t.goalsNextGroup,
          entries: next.map((goal) =>
            itemEntry(
              goalItem(goal, catalogs, character),
              language,
              placeAndLevel(goal, language).join(' · '),
            ),
          ),
        },
      ),
      ...(caveats.length ? { note: caveats.join(' ') } : {}),
      links: [{ tab: 'character' }, ...lootLink(kind === 'raid' && place ? raidNamed(place) : dungeon)],
    }),
  };
}

function dungeonSteps(
  character: Character,
  goal: Goal,
  language: Language,
  playstyle: string | null | undefined,
  collected: number[],
  quests: QuestPlace | null,
  goalDungeon?: Pick<Dungeon, 'id' | 'name'>,
): {
  quest: ComputedStep[];
  loot: ComputedStep[];
  rewards: ComputedStep[];
  goalExtras: StepExtra[];
} {
  const style =
    goal !== 'pvp' && character.equipment.length
      ? plannedPlaystyle(character, playstyle)
      : undefined;
  const all = style ? rankedLoot(character, style, collected) : [];
  const reviews = all.filter((review) => improvedSlots(review).length > 0);
  const isOpen = ({ dungeon }: DungeonReview) =>
    inReach(dungeon, character.level) && enemyLand(dungeon, character) !== 'city';
  const there = quests
    ? reviews.find(({ dungeon }) => isPartOf(dungeon.name, quests.name))
    : undefined;
  const questDungeon = there?.dungeon ?? (quests ? dungeonNamed(quests.name) : undefined);
  const [best] = reviews.filter(
    (review) => isOpen(review) && improvedSlots(review).length >= LEAST_LOOT_SLOTS,
  );
  const lootDungeon = !goalDungeon && best && best !== there ? best : undefined;
  const leadsIn = (dungeon: Pick<Dungeon, 'id' | 'name'> | undefined) =>
    style && dungeon ? questRewards(dungeon, character, style, collected) : [];
  const extraFor = (leads: RewardLead[]) =>
    style && rewardExtra(leads, style, character, language);
  const questLeads = leadsIn(questDungeon);
  const promised = new Set(questLeads.map(({ drop }) => drop.item));
  const lootLeads = leadsIn(lootDungeon?.dungeon).filter(({ drop }) => !promised.has(drop.item));
  const [trip] =
    goalDungeon || questLeads.length || lootLeads.length
      ? []
      : all
          .filter(isOpen)
          .map(({ dungeon }) => ({ dungeon, leads: leadsIn(dungeon) }))
          .sort((a, b) => b.leads.length - a.leads.length);
  const tripExtra = trip && extraFor(trip.leads);
  const alsoDrops = (review: DungeonReview | undefined): StepExtra[] =>
    review && style
      ? [{
          sentence: text[language].questLoot(
            review.dungeon.name,
            style.name[language],
            listDrops(review, language, LISTED_QUEST_DROPS),
          ),
          group: lootGroup(review, style, character, language, LISTED_QUEST_DROPS),
        }]
      : [];
  const isQuestDungeon = goalDungeon !== undefined && goalDungeon.id === questDungeon?.id;
  const goalRewards = isQuestDungeon ? undefined : extraFor(leadsIn(goalDungeon));
  return {
    goalExtras:
      goalDungeon && !isQuestDungeon
        ? [
            ...alsoDrops(reviews.find(({ dungeon }) => dungeon.id === goalDungeon.id)),
            ...(goalRewards ? [goalRewards] : []),
          ]
        : [],
    quest: quests
      ? [placeStep('dungeon-quests', quests, language, alsoDrops(there), extraFor(questLeads), questDungeon)]
      : [],
    loot:
      style && lootDungeon
        ? [lootStep(lootDungeon, style, character, language, extraFor(lootLeads))]
        : [],
    rewards: tripExtra
      ? [rewardStep(trip.dungeon, trip.leads, tripExtra, character, language)]
      : [],
  };
}

function placeStep(
  id: 'quests' | 'dungeon-quests',
  { name, experience, quests, elite }: QuestPlace,
  language: Language,
  loot: StepExtra[] = [],
  rewards?: StepExtra,
  dungeon?: Pick<Dungeon, 'id' | 'name'>,
): ComputedStep {
  const t = text[language];
  const inDungeon = id === 'dungeon-quests';
  const extras = [...loot, ...(rewards ? [rewards] : [])];
  const place = placeKey(name);
  const total = experience.toLocaleString(language);
  const names = (list: ListedQuest[]) => list.map((quest) => quest.name).join(', ');
  const entries = (list: ListedQuest[]): PlanEntry[] =>
    list.map((quest) => ({
      name: quest.name,
      detail: t.xp(quest.experience.toLocaleString(language)),
    }));
  return {
    id,
    covers: ({ title, category }) =>
      (category === 'route' && !inDungeon && QUEST_LOG_TOPIC.test(title)) ||
      ((category === 'route' || (inDungeon && category === 'gear')) &&
        title.toLowerCase().includes(place)) ||
      (loot.length > 0 && aboutDungeonLoot(title)),
    settles: null,
    action: action({
      title: (inDungeon ? t.dungeonTitle : t.questsTitle)(quests.length + elite.length, name),
      category: 'route',
      priority: 'medium',
      reason: inDungeon ? t.dungeonReason : t.questsReason,
      nextStep: [
        quests.length === 1 ? t.quest(total, quests[0].name) : t.quests(total, names(quests)),
        elite.length && t.eliteQuests(names(elite)),
        ...extras.map(({ sentence }) => sentence),
      ]
        .filter(Boolean)
        .join(' '),
      location: name,
      evidence: 'needs-verification',
      sourceIds: ['forever-api', 'forever-quests', ...(loot.length ? ['forever-loot'] : [])],
      groups: listed(
        { title: t.questsGroup(total), entries: entries(quests) },
        { title: t.eliteGroup, entries: entries(elite) },
        ...extras.map(({ group }) => group),
      ),
      links: [
        { tab: 'quests' },
        ...(dungeon
          ? [{ tab: 'dungeons' as const, dungeon: { id: dungeon.id, name: dungeon.name } }]
          : []),
      ],
    }),
  };
}

function placeSteps(
  character: Character,
  goal: Goal,
  language: Language,
  playstyle: string | null | undefined,
  collected: number[],
  goalDungeon?: Pick<Dungeon, 'id' | 'name'>,
): { steps: ComputedStep[]; goalExtras: StepExtra[] } {
  const { zone, dungeon } = reviewLevelingQuests(character);
  const inZone = goal === 'leveling' ? zone : null;
  const inDungeon = goal === 'leveling' || goal === 'dungeons' ? dungeon : null;
  const { quest, loot, rewards, goalExtras } = dungeonSteps(
    character, goal, language, playstyle, collected, inDungeon, goalDungeon,
  );
  const zoneStep = inZone ? [placeStep('quests', inZone, language)] : [];
  const dungeonFirst = inZone && inDungeon && inDungeon.experience > inZone.experience;
  return {
    steps: [
      ...(dungeonFirst ? [...quest, ...zoneStep] : [...zoneStep, ...quest]), ...loot, ...rewards,
    ],
    goalExtras,
  };
}

function levelingGearStep(
  character: Character,
  language: Language,
  planned: ReadonlySet<string>,
): ComputedStep[] {
  if (!character.equipment.length) return [];
  const { nothingToCraft, ...review } = reviewLevelingGear(character);
  const isOpen = ({ slot }: { slot: string }) => !planned.has(slot);
  const emptySlots = review.emptySlots.filter((slot) => !planned.has(slot));
  const outdated = review.outdated.filter(isOpen).slice(0, LISTED_PIECES);
  const craftable = review.craftable.filter(isOpen).slice(0, LISTED_PIECES);
  const slots = new Set([...emptySlots, ...[...outdated, ...craftable].map(({ slot }) => slot)]);
  if (!slots.size) return [];
  const t = text[language];
  const slotName = (slot: string) => slotLabel(slot, language);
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
      groups: listed(
        {
          title: t.emptyGroup,
          entries: emptySlots.map((slot) => emptyEntry(slot, language)),
        },
        { title: t.outdatedGroup, entries: wornEntries(outdated, character, language) },
        {
          title: t.craftableGroup,
          entries: craftable.map(({ slot, name, itemLevel }) => ({
            name,
            label: slotName(slot),
            icon: emptySlotArt(slot),
            detail: t.itemLevel(itemLevel),
          })),
        },
      ),
      note: [nothingToCraft && t.nothingToCraft, t.compare].filter(Boolean).join(' '),
      links: [{ tab: 'dungeons' }],
    }),
  }];
}

function collectedStep(
  character: Character,
  language: Language,
  playstyle: string | null | undefined,
  collected: number[],
  done: GearGoal[],
  catalogs: GearCatalogs,
): { step: ComputedStep[]; dressed: Character } {
  const style =
    collected.length && character.equipment.length
      ? plannedPlaystyle(character, playstyle)
      : undefined;
  const goals = new Map(done.map((entry) => [entry.upgrade.rating.item, entry]));
  const goalPieces = Object.fromEntries(
    done.map(({ upgrade: { rating } }) => [rating.item, rating.piece]),
  );
  const dressed = style ? dressCollected(character, style, collected, goalPieces) : character;
  const worn = new Set(character.equipment.map(({ id }) => id));
  const pieces = dressed.equipment.filter(({ id }) => !worn.has(id));
  if (!style || !pieces.length) return { step: [], dressed: character };
  const t = text[language];
  const names = pieces.map(({ name }) => name.toLowerCase());
  const kept = new Set(dressed.equipment.map(({ id }) => id));
  const lost = lostBonuses(
    character.equipment.filter(({ id }) => !kept.has(id)), pieces.map(({ name }) => name),
  );
  const caveats = lost.length ? [t.losesSets(lost.map(({ set }) => set).join(', '))] : [];
  return {
    dressed,
    step: [{
      id: 'equip-collected',
      covers: ({ title, category }) =>
        category === 'gear' &&
        (COLLECTED_TOPIC.test(title) || names.some((name) => title.toLowerCase().includes(name))),
      settles: null,
      leads: true,
      action: action({
        title: t.equipTitle(pieces.length),
        category: 'gear',
        priority: 'high',
        reason: t.equipReason(style.name[language]),
        nextStep: [
          t.equip(
            pieces
              .map(({ slot, name }) => `${slotLabel(slot, language)} (${name})`)
              .join(', '),
          ),
          ...caveats,
        ].join(' '),
        evidence: 'needs-verification',
        sourceIds: ['forever-api', 'forever-loot'],
        groups: [{
          title: t.collectedGroup,
          entries: pieces.map(({ id, slot }) => {
            const wanted = goals.get(id);
            return itemEntry(
              wanted
                ? { ...goalItem(wanted, catalogs, character), slot }
                : lootItem({ item: id, slot }, character),
              language,
            );
          }),
        }],
        note: [...caveats, t.collectedNote].join(' '),
        links: [
          { tab: 'dungeons' },
          ...(pieces.some(({ id }) => goals.has(id)) ? [{ tab: 'character' as const }] : []),
        ],
      }),
    }],
  };
}

function gearSteps(
  character: Character,
  language: Language,
  planned: ReadonlySet<string>,
  style: Playstyle | undefined,
): ComputedStep[] {
  if (!character.equipment.length) return [];
  const t = text[language];
  const { unenchanted, ...review } = reviewGear(character.equipment);
  const emptySlots = review.emptySlots.filter((slot) => !planned.has(slot));
  const upgradeFirst = review.upgradeFirst.filter(({ slot }) => !planned.has(slot));
  const slotName = (slot: string) => slotLabel(slot, language);
  const list = (items: { slot: string; name: string }[]) =>
    items.map(({ slot, name }) => `${slotName(slot)} (${name})`).join(', ');
  const weak = new Set(review.upgradeFirst.map(({ slot }) => slot));
  const picks = new Map(
    unenchanted.map(({ slot }) => [slot, style && enchantFor(character, style, slot)]),
  );
  const helped = style ? unenchanted.filter(({ slot }) => picks.get(slot)) : unenchanted;
  const keep = helped.filter(({ slot }) => !weak.has(slot));
  const later = helped.filter(({ slot }) => weak.has(slot));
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
        ...(style
          ? {
              evidence: 'needs-verification' as const,
              sourceIds: ['forever-api', 'forever-loot'],
              note: t.enchantNote,
            }
          : {}),
        nextStep: [t.enchant(list(keep)), later.length && t.enchantLater(list(later))]
          .filter(Boolean)
          .join(' '),
        groups: listed(
          {
            title: t.unenchantedGroup,
            entries: wornEntries(keep, character, language).map((entry, index) => {
              const pick = picks.get(keep[index].slot);
              return pick ? { ...entry, detail: `${pick.name}: ${pick.text}` } : entry;
            }),
          },
          { title: t.enchantLaterGroup, entries: wornEntries(later, character, language) },
        ),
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
        groups: listed(
          {
            title: t.emptyGroup,
            entries: emptySlots.map((slot) => emptyEntry(slot, language)),
          },
          {
            title: t.weakGroup,
            entries: wornEntries(
              upgradeFirst.map(({ slot }) => ({ slot })), character, language,
            ),
          },
        ),
        ...(upgradeFirst.length ? { note: t.compare } : {}),
        links: [{ tab: 'dungeons' }],
      }),
    });
  return steps;
}

function professionStep(character: Character, language: Language): ComputedStep[] {
  const open = character.professions.flatMap((profession) => {
    const next = nextRankOf(profession, character);
    return next && !next.unlocksAtLevel ? [next] : [];
  });
  const capped = open.filter((next) => next.capped);
  const close = open.filter((next) => !next.capped);
  if (!capped.length) return [];
  const t = text[language];
  const entries = (list: NextRank[]): PlanEntry[] =>
    list.map((next) => ({
      name: next.profession.name,
      label: t.skillOf(next.skill.level, next.skill.max),
      icon: next.profession.icon,
      detail: lessonText(next, language),
    }));
  const names = (list: NextRank[], title: string) =>
    list.some(({ profession }) =>
      new RegExp(professionPattern(profession.name), 'iu').test(title));
  return [{
    id: 'profession-rank',
    covers: ({ title, category }) =>
      category !== 'gear' &&
      (names(capped, title) || (RANK_TOPIC.test(title) && names(close, title))),
    settles: null,
    action: action({
      title: t.rankTitle(capped.length, capped[0].profession.name),
      category: 'route',
      priority: 'medium',
      reason: t.rankReason,
      nextStep: [
        ...capped.map((next) =>
          t.rankLine(
            next.profession.name, next.skill.level, next.skill.max, lessonText(next, language),
          ),
        ),
        close.length && t.rankCanLearn(close.map(({ profession }) => profession.name).join(', ')),
      ]
        .filter(Boolean)
        .join(' '),
      evidence: 'needs-verification',
      sourceIds: ['forever-api', 'forever-professions'],
      groups: listed(
        { title: t.rankGroup, entries: entries(capped) },
        { title: t.canLearnGroup, entries: entries(close) },
      ),
      links: [{ tab: 'professions' }],
    }),
  }];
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

function firstRaidStep(
  character: Character,
  language: Language,
  playstyle: string | null | undefined,
  collected: number[],
): ComputedStep[] {
  const raid = RAIDS.filter(({ requires }) => !requires).reduce<RaidReference | null>(
    (smallest, entry) => (smallest && smallest.players <= entry.players ? smallest : entry),
    null,
  );
  if (!raid) return [];
  const t = text[language];
  const place = raidNamed(raid.name);
  const style = character.equipment.length ? plannedPlaystyle(character, playstyle) : undefined;
  const groups =
    place && style
      ? listed(
          lootGroup(
            raidLoot(place, character, style, collected), style, character, language,
          ),
        )
      : [];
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
      sourceIds: ['blizzard-raids', ...(groups.length ? ['forever-loot'] : [])],
      ...(groups.length ? { groups } : {}),
      links: lootLink(place),
    }),
  }];
}

export function computedSteps(
  character: Character,
  goal: Goal,
  language: Language,
  reported: SelectedSpell[] = [],
  playstyle?: string | null,
  collected: number[] = [],
  wanted: WantedGear = { goals: [], catalogs: new Map() },
): ComputedStep[] {
  const { catalogs } = wanted;
  const style = plannedPlaystyle(character, playstyle) ?? likelyPlaystyle(character);
  const { trip, later, done } =
    style && wanted.goals.length
      ? reviewGoals(wanted, character, style, collected)
      : { trip: null, later: [], done: [] };
  const planned = trip
    ? [...trip.goals, ...trip.next.filter((entry) => !isForLater(entry))].map(
        ({ upgrade }) => upgrade.rating,
      )
    : [];
  const plannedSlots = new Set(planned.map(({ slot }) => slot));
  const spokenFor = [...collected, ...planned.map(({ item }) => item)];
  const goalSteps = (extras: StepExtra[]) =>
    trip
      ? [goalStep(trip, extras, wanted, character, language)]
      : later.length
        ? [laterGoalStep(later, catalogs, character, language)]
        : [];
  const { step: equipStep, dressed } = collectedStep(
    character, language, playstyle, collected, done, catalogs,
  );
  if (!isMaxLevel(character.level)) {
    const { steps, goalExtras } = placeSteps(
      character, goal, language, playstyle, spokenFor, trip?.dungeon,
    );
    return [
      ...talentStep(character.specialization, language),
      ...trainingStep(character, goal, language, reported, playstyle),
      ...equipStep,
      ...goalSteps(goalExtras),
      ...levelingGearStep(dressed, language, plannedSlots),
      ...steps,
      ...professionStep(character, language),
    ];
  }
  const { loot, rewards, goalExtras } = dungeonSteps(
    character, goal, language, playstyle, spokenFor, null, trip?.dungeon,
  );
  return [
    ...talentStep(character.specialization, language),
    ...equipStep,
    ...goalSteps(goalExtras),
    ...gearSteps(dressed, language, plannedSlots, style),
    ...loot,
    ...rewards,
    ...trainingStep(character, goal, language, reported, playstyle),
    ...(goal === 'raids'
      ? [
          ...attunementStep(character.endgame?.attunement, language),
          ...firstRaidStep(character, language, playstyle, spokenFor),
        ]
      : []),
    ...professionStep(character, language),
  ];
}
