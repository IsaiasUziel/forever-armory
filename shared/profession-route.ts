/**
 * Leatherworking skill-up reference data and remaining-route planner.
 *
 * Source: ForeverDB leveling guide (build 1.60.1.70938, extracted 2026-11-17)
 * and Forever client static prices. Route counts, trainer locations and prices
 * are reference data: they are not a live auction house or trainer feed.
 */

export type ReagentSource = 'farm' | 'vendor' | 'market';

export interface ReagentPrice {
  source: ReagentSource;
  unitPriceCopper: number | null;
}

export interface ProfessionReagent {
  name: string;
  quantity: number;
}

export interface ProfessionStep {
  startSkill: number;
  endSkill: number;
  recipe: string;
  minCrafts: number;
  expectedCrafts: number;
  maxCrafts: number;
  reagents: ProfessionReagent[];
}

export interface ProfessionGate {
  tier: string;
  cap: number;
  requiredSkill: number;
  requiredLevel: number;
  costCopper: number;
  trainer: string | null;
  location: string | null;
  /** Faction that can reach the trainer. */
  faction: 'Alliance' | 'Horde' | null;
}

export interface SkinningBand {
  startSkill: number;
  endSkill: number;
  beastLevel: number;
  zones: Record<'Alliance' | 'Horde', string[]>;
}

export interface NotableCraft {
  name: string;
  profession: 'leatherworking' | 'skinning';
  skill: number;
  effect: string;
}

export interface PlannedStep {
  startSkill: number;
  endSkill: number;
  recipe: string;
  minCrafts: number;
  expectedCrafts: number;
  maxCrafts: number;
  reagents: ProfessionReagent[];
}

export interface PlannedReagent {
  name: string;
  quantity: number;
  minQuantity: number;
  maxQuantity: number;
  source: ReagentSource;
  unitPriceCopper: number | null;
  costCopper: number | null;
}

export interface ProfessionPlan {
  fromSkill: number;
  toSkill: number;
  steps: PlannedStep[];
  reagents: PlannedReagent[];
  vendorCopper: number;
  marketCopper: number;
  totalCopper: number;
  gates: ProfessionGate[];
}

export const LEATHERWORKING_ROUTE_END = 150;
export const LEATHERWORKING_MAX_SKILL = 300;

/* -------------------------------------------------------------------------- */
/* Reference tables                                                            */
/* -------------------------------------------------------------------------- */

export const REAGENT_PRICES = {
  'Light Leather': { source: 'farm', unitPriceCopper: null },
  'Light Hide': { source: 'farm', unitPriceCopper: null },
  'Medium Leather': { source: 'farm', unitPriceCopper: null },
  'Medium Hide': { source: 'farm', unitPriceCopper: null },
  'Heavy Leather': { source: 'farm', unitPriceCopper: null },
  'Heavy Hide': { source: 'farm', unitPriceCopper: null },
  'Coarse Thread': { source: 'vendor', unitPriceCopper: 10 },
  'Fine Thread': { source: 'vendor', unitPriceCopper: 100 },
  Salt: { source: 'vendor', unitPriceCopper: 50 },
  'Gray Dye': { source: 'vendor', unitPriceCopper: 350 },
  'Elixir of Minor Agility': { source: 'market', unitPriceCopper: 500 },
} as const satisfies Record<string, ReagentPrice>;

type ReagentName = keyof typeof REAGENT_PRICES;

type DerivedReagentName =
  | 'Cured Light Hide'
  | 'Cured Medium Hide'
  | 'Fine Leather Belt';

type RouteReagentName = ReagentName | DerivedReagentName;

type RouteStep = Omit<ProfessionStep, 'reagents'> & {
  reagents: { name: RouteReagentName; quantity: number }[];
};

const ROUTE_SPEC: RouteStep[] = [
  {
    startSkill: 1,
    endSkill: 48,
    recipe: 'Light Armor Kit',
    minCrafts: 50,
    expectedCrafts: 56,
    maxCrafts: 61,
    reagents: [{ name: 'Light Leather', quantity: 1 }],
  },
  {
    startSkill: 48,
    endSkill: 55,
    recipe: 'Cured Light Hide',
    minCrafts: 7,
    expectedCrafts: 8,
    maxCrafts: 9,
    reagents: [
      { name: 'Light Hide', quantity: 1 },
      { name: 'Salt', quantity: 1 },
    ],
  },
  {
    startSkill: 55,
    endSkill: 84,
    recipe: 'Embossed Leather Gloves',
    minCrafts: 30,
    expectedCrafts: 33,
    maxCrafts: 37,
    reagents: [
      { name: 'Light Leather', quantity: 3 },
      { name: 'Coarse Thread', quantity: 2 },
    ],
  },
  {
    startSkill: 84,
    endSkill: 103,
    recipe: 'Fine Leather Belt',
    minCrafts: 22,
    expectedCrafts: 28,
    maxCrafts: 33,
    reagents: [
      { name: 'Light Leather', quantity: 6 },
      { name: 'Coarse Thread', quantity: 2 },
    ],
  },
  {
    startSkill: 103,
    endSkill: 120,
    recipe: 'Light Leather Pants',
    minCrafts: 22,
    expectedCrafts: 29,
    maxCrafts: 36,
    reagents: [
      { name: 'Light Leather', quantity: 10 },
      { name: 'Cured Light Hide', quantity: 1 },
      { name: 'Fine Thread', quantity: 1 },
    ],
  },
  {
    startSkill: 120,
    endSkill: 125,
    recipe: 'Nimble Leather Gloves',
    minCrafts: 5,
    expectedCrafts: 5,
    maxCrafts: 7,
    reagents: [
      { name: 'Medium Leather', quantity: 6 },
      { name: 'Fine Thread', quantity: 1 },
      { name: 'Elixir of Minor Agility', quantity: 1 },
    ],
  },
  {
    startSkill: 125,
    endSkill: 135,
    recipe: 'Dark Leather Belt',
    minCrafts: 10,
    expectedCrafts: 12,
    maxCrafts: 15,
    reagents: [
      { name: 'Fine Leather Belt', quantity: 1 },
      { name: 'Cured Medium Hide', quantity: 1 },
      { name: 'Fine Thread', quantity: 2 },
      { name: 'Gray Dye', quantity: 1 },
    ],
  },
  {
    startSkill: 135,
    endSkill: 145,
    recipe: 'Cured Heavy Hide',
    minCrafts: 14,
    expectedCrafts: 29,
    maxCrafts: 44,
    reagents: [
      { name: 'Heavy Hide', quantity: 1 },
      { name: 'Salt', quantity: 3 },
    ],
  },
  {
    startSkill: 145,
    endSkill: 150,
    recipe: 'Heavy Armor Kit',
    minCrafts: 5,
    expectedCrafts: 6,
    maxCrafts: 7,
    reagents: [
      { name: 'Heavy Leather', quantity: 5 },
      { name: 'Fine Thread', quantity: 1 },
    ],
  },
];

export const LEATHERWORKING_ROUTE: ProfessionStep[] = ROUTE_SPEC;

/** Derived reagents expand to their base materials during aggregation. */
const DERIVED_RECIPES = new Map<string, readonly ProfessionReagent[]>([
  [
    'Cured Light Hide',
    [
      { name: 'Light Hide', quantity: 1 },
      { name: 'Salt', quantity: 1 },
    ],
  ],
  [
    'Cured Medium Hide',
    [
      { name: 'Medium Hide', quantity: 1 },
      { name: 'Salt', quantity: 1 },
    ],
  ],
  [
    'Fine Leather Belt',
    [
      { name: 'Light Leather', quantity: 6 },
      { name: 'Coarse Thread', quantity: 2 },
    ],
  ],
]);

export const LEATHERWORKING_GATES: ProfessionGate[] = [
  {
    tier: 'Apprentice',
    cap: 75,
    requiredSkill: 1,
    requiredLevel: 5,
    costCopper: 0,
    trainer: 'Gretta Finespindle',
    location: 'Ironforge 39.2, 33.4',
    faction: 'Alliance',
  },
  {
    tier: 'Journeyman',
    cap: 150,
    requiredSkill: 50,
    requiredLevel: 10,
    costCopper: 500,
    trainer: 'Gretta Finespindle',
    location: 'Ironforge 39.2, 33.4',
    faction: 'Alliance',
  },
  {
    tier: 'Expert',
    cap: 225,
    requiredSkill: 125,
    requiredLevel: 20,
    costCopper: 5000,
    trainer: 'Fimble Finespindle',
    location: 'Ironforge 39.8, 33.5',
    faction: 'Alliance',
  },
  {
    tier: 'Artisan',
    cap: 300,
    requiredSkill: 200,
    requiredLevel: 35,
    costCopper: 50000,
    trainer: null,
    location: null,
    faction: null,
  },
];

const eitherFaction = (...zones: string[]) => ({ Alliance: zones, Horde: zones });

export const SKINNING_BANDS: SkinningBand[] = [
  {
    startSkill: 1,
    endSkill: 51,
    beastLevel: 15,
    zones: {
      Alliance: ['Elwynn Forest', 'Dun Morogh'],
      Horde: ['Mulgore', 'Durotar'],
    },
  },
  {
    startSkill: 51,
    endSkill: 151,
    beastLevel: 30,
    zones: {
      Alliance: ['Loch Modan', 'Darkshore', 'Wetlands'],
      Horde: ['The Barrens', 'Mulgore', 'Durotar'],
    },
  },
  {
    startSkill: 151,
    endSkill: 181,
    beastLevel: 36,
    zones: {
      Alliance: ['Ashenvale', 'Wetlands'],
      Horde: ['Ashenvale', 'The Barrens', 'Wetlands'],
    },
  },
  {
    startSkill: 181,
    endSkill: 206,
    beastLevel: 41,
    zones: eitherFaction('Desolace', 'Thousand Needles', 'Ashenvale'),
  },
  {
    startSkill: 206,
    endSkill: 236,
    beastLevel: 47,
    zones: eitherFaction('Dustwallow Marsh', 'Desolace', 'Stranglethorn Vale'),
  },
  {
    startSkill: 236,
    endSkill: 300,
    beastLevel: 60,
    zones: eitherFaction('Tanaris', 'Dustwallow Marsh', 'Feralas'),
  },
];

export const SKINNING_SKILL_RULE = {
  fromSkill: 100,
  divisor: 5,
} as const;

export const NOTABLE_CRAFTS: NotableCraft[] = [
  {
    name: 'Light Armor Kit',
    profession: 'leatherworking',
    skill: 1,
    effect:
      '+8 armor, +1 Stamina permanently on chest, legs, hands or feet',
  },
  {
    name: 'Camp Tent',
    profession: 'leatherworking',
    skill: 20,
    effect: '5% rested experience for nearby players (needs a campfire)',
  },
  {
    name: 'Camp Chair',
    profession: 'skinning',
    skill: 20,
    effect:
      '+2% critical strike with spells and attacks (needs a campfire)',
  },
  {
    name: 'Light Leather Reagent Bag',
    profession: 'leatherworking',
    skill: 30,
    effect: '6-slot reagent bag',
  },
  {
    name: 'Light Leather Quiver',
    profession: 'leatherworking',
    skill: 30,
    effect: '8-slot quiver, +10% ranged attack speed',
  },
  {
    name: 'Small Leather Ammo Pouch',
    profession: 'leatherworking',
    skill: 30,
    effect: '8-slot ammo pouch, +10% ranged attack speed',
  },
  {
    name: 'Fine Leather Gloves',
    profession: 'leatherworking',
    skill: 50,
    effect: 'Item level 15 gloves, +2 Intellect, +2 Spell Power',
  },
  {
    name: 'Field Guide',
    profession: 'skinning',
    skill: 140,
    effect: 'Track Beasts, plus Camp Chair benefits',
  },
];

/* -------------------------------------------------------------------------- */
/* Remaining-route computation                                                 */
/* -------------------------------------------------------------------------- */

const SOURCE_ORDER: Record<ReagentSource, number> = {
  farm: 0,
  vendor: 1,
  market: 2,
};

const MAX_DERIVED_DEPTH = 4;

interface CraftRange {
  min: number;
  expected: number;
  max: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function scaleCrafts(crafts: number, fraction: number): number {
  if (fraction >= 1) return crafts;
  return Math.max(1, Math.round(crafts * fraction));
}

function isReagentName(name: string): name is ReagentName {
  return Object.hasOwn(REAGENT_PRICES, name);
}

function aggregateReagent(
  name: string,
  perCraft: number,
  crafts: CraftRange,
  totals: Map<ReagentName, CraftRange>,
  depth = 0,
): void {
  const components = DERIVED_RECIPES.get(name);
  if (!components || depth >= MAX_DERIVED_DEPTH) {
    if (!isReagentName(name)) return;
    const current = totals.get(name) ?? { min: 0, expected: 0, max: 0 };
    totals.set(name, {
      min: current.min + perCraft * crafts.min,
      expected: current.expected + perCraft * crafts.expected,
      max: current.max + perCraft * crafts.max,
    });
    return;
  }
  for (const component of components) {
    aggregateReagent(
      component.name,
      perCraft * component.quantity,
      crafts,
      totals,
      depth + 1,
    );
  }
}

/**
 * Plans the remaining Leatherworking route between two skill values.
 *
 * Each route band is clipped to [fromSkill, toSkill]. A partially covered band
 * scales its craft counts by the covered fraction, rounded to whole crafts and
 * never below one. Reagent totals are aggregated from expected craft counts,
 * with crafted intermediates expanded into base materials.
 *
 * When `currentCap` is known, gates are the tiers above that cap, so a capped
 * character still sees the trainer they need next. Without it, gates fall back
 * to every tier whose required skill is still ahead.
 */
export function planLeatherworking(
  fromSkill: number,
  toSkill = LEATHERWORKING_ROUTE_END,
  currentCap?: number,
): ProfessionPlan {
  const from = clamp(
    Math.round(fromSkill),
    1,
    LEATHERWORKING_MAX_SKILL,
  );
  const to = clamp(Math.round(toSkill), 1, LEATHERWORKING_ROUTE_END);
  const gates = LEATHERWORKING_GATES.filter((gate) =>
    currentCap === undefined
      ? gate.requiredSkill > from
      : gate.cap > currentCap,
  );

  if (from >= to) {
    return {
      fromSkill: from,
      toSkill: to,
      steps: [],
      reagents: [],
      vendorCopper: 0,
      marketCopper: 0,
      totalCopper: 0,
      gates,
    };
  }

  const steps: PlannedStep[] = [];
  for (const step of LEATHERWORKING_ROUTE) {
    const startSkill = Math.max(step.startSkill, from);
    const endSkill = Math.min(step.endSkill, to);
    if (endSkill <= startSkill) continue;

    const span = step.endSkill - step.startSkill;
    const fraction = span > 0 ? (endSkill - startSkill) / span : 1;
    steps.push({
      startSkill,
      endSkill,
      recipe: step.recipe,
      minCrafts: scaleCrafts(step.minCrafts, fraction),
      expectedCrafts: scaleCrafts(step.expectedCrafts, fraction),
      maxCrafts: scaleCrafts(step.maxCrafts, fraction),
      reagents: step.reagents,
    });
  }

  const totals = new Map<ReagentName, CraftRange>();
  for (const step of steps) {
    const crafts: CraftRange = {
      min: step.minCrafts,
      expected: step.expectedCrafts,
      max: step.maxCrafts,
    };
    for (const reagent of step.reagents) {
      aggregateReagent(reagent.name, reagent.quantity, crafts, totals);
    }
  }

  const reagents: PlannedReagent[] = [...totals.entries()]
    .map(([name, quantities]) => {
      const price = REAGENT_PRICES[name];
      return {
        name,
        quantity: quantities.expected,
        minQuantity: quantities.min,
        maxQuantity: quantities.max,
        source: price.source,
        unitPriceCopper: price.unitPriceCopper,
        costCopper:
          price.unitPriceCopper === null
            ? null
            : price.unitPriceCopper * quantities.expected,
      };
    })
    .sort(
      (a, b) =>
        SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source] ||
        a.name.localeCompare(b.name),
    );

  let vendorCopper = 0;
  let marketCopper = 0;
  for (const reagent of reagents) {
    if (reagent.costCopper === null) continue;
    if (reagent.source === 'vendor') vendorCopper += reagent.costCopper;
    if (reagent.source === 'market') marketCopper += reagent.costCopper;
  }

  return {
    fromSkill: from,
    toSkill: to,
    steps,
    reagents,
    vendorCopper,
    marketCopper,
    totalCopper: vendorCopper + marketCopper,
    gates,
  };
}
