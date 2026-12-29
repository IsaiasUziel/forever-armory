import type { AttunementProgress } from './endgame';

export type Region = 'us' | 'eu' | 'kr' | 'tw';
export type Goal = 'leveling' | 'raids' | 'dungeons' | 'pvp';
export type Language = 'en' | 'es';

/** One line of an item's stats; `bonus` lines show in green, as in game. */
export interface ItemStatLine {
  text: string;
  bonus?: boolean;
}

export interface ItemSetInfo {
  name: string;
  equipped: number;
  items: { name: string; equipped: boolean }[];
  effects: { text: string; active: boolean }[];
}

/** What the in-game tooltip shows, in the order the game shows it. */
export interface ItemDetails {
  binding?: string;
  unique?: string;
  slotType?: string;
  subclass?: string;
  armor?: string;
  damage?: string;
  speed?: string;
  dps?: string;
  lines: ItemStatLine[];
  addedWeaponPower?: boolean;
  spells: string[];
  requirements: string[];
  set?: ItemSetInfo;
  durability?: string;
  /** In copper. */
  sellPrice?: number;
  description?: string;
}

export interface EquipmentItem {
  id: number;
  slot: string;
  slotName: string;
  name: string;
  quality: 'POOR' | 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';
  itemLevel: number | null;
  icon?: string;
  displayId?: number;
  // Inventory slot the model viewer must use for this item. Robes live under
  // slot 20 in the viewer catalog, not the chest slot 5.
  modelSlot?: number;
  // True when the viewer's model catalog has no entry for this item's display
  // ID in every candidate slot. The item is still worn; it just cannot render.
  modelMissing?: boolean;
  // Occupies the off hand too, so an empty off hand is expected.
  twoHanded?: boolean;
  stats: string[];
  /** Permanent and temporary enchantments, as the game words them. */
  enchantments: string[];
  details?: ItemDetails;
}

export interface ProfessionRecipe {
  id: number | null;
  name: string;
}

export interface ProfessionTier {
  name: string;
  level: number;
  max: number;
  recipes: ProfessionRecipe[];
}

export interface Profession {
  id: number | null;
  name: string;
  kind: 'primary' | 'secondary';
  icon?: string;
  tiers: ProfessionTier[];
}

export interface Talent {
  id: number | null;
  name: string;
  rank: number;
  maxRank: number;
  description?: string;
  icon?: string;
}

export interface TalentBranch {
  name: string;
  spentPoints: number;
  talents: Talent[];
}

export interface TalentRankDetail {
  description: string;
  castTime?: string;
  powerCost?: string;
  range?: string;
  cooldown?: string;
}

/** One talent of a tree, at its in-game row and column (both from 1). */
export interface TalentNode {
  id: number;
  talentId: number;
  name: string;
  row: number;
  col: number;
  icon?: string;
  ranks: TalentRankDetail[];
  /** Node ids that must be maxed first. */
  requires: number[];
}

export interface TalentTree {
  id: number;
  name: string;
  nodes: TalentNode[];
}

export interface ClassTalentTrees {
  className: string;
  trees: TalentTree[];
  incomplete?: boolean;
}

export interface Specialization extends TalentBranch {
  branches: TalentBranch[];
  // Inferred from one point per level starting at level 10, not an API balance.
  totalPoints: number;
  // Null when the profile exceeds the level-based budget.
  unspentPoints: number | null;
}

export interface QuestSummary {
  id: number;
  name: string;
  area?: string;
  level?: number;
  description?: string;
  experience?: number;
  moneyCopper?: number;
}

export interface Reputation {
  name: string;
  standing: string;
  value: number;
  max: number;
}

export interface EndgameProgress {
  reputations: Reputation[] | null;
  pvp: { rank: number; honorableKills: number } | null;
  attunement: AttunementProgress | null;
}

export interface Character {
  id: number;
  slug: string;
  name: string;
  surname: string;
  region: Region;
  level: number;
  race: string;
  raceId: number;
  class: string;
  classId: number;
  gender: 'MALE' | 'FEMALE';
  faction: string;
  ruleset: string;
  guild?: string;
  averageItemLevel: number | null;
  equipment: EquipmentItem[];
  stats: { label: string; value: number; unit?: string }[];
  professions: Profession[];
  specialization: Specialization | null;
  questsInProgress: QuestSummary[];
  completedQuests?: { id: number; name: string }[];
  media: { render?: string; avatar?: string };
  // Customization choice IDs from the appearance endpoint. The model viewer
  // matches them against its own choice table, so they must never be treated
  // as display order indices.
  appearance: {
    skin?: number;
    face?: number;
    hairStyle?: number;
    hairColor?: number;
    facialStyle?: number;
    eyeColor?: number;
    mustache?: number;
    eyebrows?: number;
    /** Every chosen option, including race-specific ones like eye glow. */
    choices?: number[];
  };
  source: 'blizzard';
  fetchedAt: string;
  incomplete?: boolean;
  endgame?: EndgameProgress;
  warnings: string[];
}

export interface PlanEntry {
  name: string;
  label?: string;
  detail?: string;
  icon?: string;
  emptySlot?: true;
  item?: EquipmentItem;
  spell?: { key: string; rank: number };
}

export interface PlanGroup {
  title: string;
  entries: PlanEntry[];
}

export interface PlanLink {
  tab: 'talents' | 'dungeons' | 'quests' | 'professions';
  dungeon?: { id: string; name: string };
}

export interface GuideAction {
  title: string;
  category: 'training' | 'talents' | 'gear' | 'route';
  priority: 'high' | 'medium' | 'low';
  reason: string;
  nextStep: string;
  trainer: string | null;
  location: string | null;
  evidence:
    | 'blizzard-reference'
    | 'character-data'
    | 'needs-verification';
  sourceIds: string[];
  computed?: boolean;
  stepId?: string;
  keptFrom?: { level: number; language: Language };
  groups?: PlanGroup[];
  note?: string;
  links?: PlanLink[];
}

/** A row of the most searched characters. */
export interface TopSearch {
  region: Region;
  name: string;
  surname: string;
  level: number;
  className: string;
  race: string;
  faction: string;
  avatar?: string;
  searches: number;
}

export interface Guide {
  summary: string;
  actions: GuideAction[];
  missingInformation: string[];
  source: 'openrouter';
  model?: string;
  generatedAt: string;
  sources: { id: string; title: string; url: string; note: string }[];
}

export interface SpellTab {
  id: string;
  label: string;
}

export interface CatalogSpellRank {
  rank: number;
  level: number;
  spellId: number;
  description?: string;
  cost?: string;
  range?: string;
  castTime?: string;
  cooldown?: string;
}

export interface SpellTrainingPriority {
  key: string;
  priority: 'core' | 'situational' | 'defer';
  reason: string;
  suggestedRank: number | null;
}

export interface SpellTrainingPlan {
  available: boolean;
  build: string | null;
  goal: Goal;
  note: string;
  talentSpells: { name: string; replaces: string }[];
  spells: SpellTrainingPriority[];
}

export interface CatalogSpell {
  key: string;
  name: string;
  category: string;
  iconId?: number;
  icon?: string;
  ranks: CatalogSpellRank[];
}

export interface SpellCatalogResponse {
  available: boolean;
  build?: string;
  updatedAt?: string;
  characterClass: string;
  note: string;
  tabs: SpellTab[];
  spells: CatalogSpell[];
}

export interface SelectedSpell {
  key: string;
  name: string;
  rank: number;
  source: 'player-reported' | 'level-suggestion';
}

export interface GuideRequest {
  character: { region: Region; name: string; surname: string };
  goal: Goal;
  spellRanks: SelectedSpell[];
  location: string;
  budgetGold: number | null;
  question: string;
  playstyle?: string | null;
  collectedLoot?: number[];
  pinnedTips?: string[];
  dismissedTips?: string[];
  dismissedSteps?: string[];
  language: Language;
}

export interface UpcomingRank {
  key: string;
  name: string;
  rank: number;
  unlocksAtLevel: number;
}

/** Link-preview data: the two cheapest profile calls, nothing else. */
export interface CharacterSummary {
  name: string;
  surname: string;
  level: number;
  race: string;
  class: string;
  faction: string;
  avatar?: string;
}

export interface AppStatus {
  blizzardConfigured: boolean;
  aiConfigured: boolean;
  model: string;
}
