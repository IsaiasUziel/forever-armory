import { AsyncLocalStorage } from 'node:async_hooks';
import { z } from 'zod';
import type {
  ItemDetails,
  Character,
  CharacterSummary,
  EndgameProgress,
  EquipmentItem,
  Profession,
  QuestSummary,
  Region,
  ClassTalentTrees,
  Specialization,
  SpellCatalogResponse,
  TalentNode,
} from '../shared/types';
import { attunementFromLog, attunementProgress, isMaxLevel } from '../shared/endgame';
import { spellCatalogBuild, spellCatalogDate, spellCatalogFor } from '../shared/spell-catalog';
import { withQuestReference } from '../shared/quest-catalog';
import { piecesNeeded } from '../shared/set-bonuses';
import { withWeaponPower } from '../shared/weapon-power';
import { AppError } from './errors';

const label = z.object({
  name: z.string().optional(),
  id: z.number().optional(),
  type: z.string().optional(),
});
const profileSchema = z.object({
  id: z.number(),
  name: z.string(),
  surname: z.string().optional(),
  level: z.number(),
  race: label,
  character_class: label,
  gender: label.optional(),
  faction: label.optional(),
  ruleset: label.optional(),
  guild: label.optional(),
  average_item_level: z.number().optional(),
  equipped_item_level: z.number().optional(),
});
// Tooltip fields are optional extras: a shape Blizzard changes must not cost
// the character its equipment, so each one falls back to nothing.
const shown = z.object({ display_string: z.string() });
const tooltipFields = {
  binding: label.optional().catch(undefined),
  unique_equipped: z.string().optional().catch(undefined),
  item_subclass: label.optional().catch(undefined),
  is_subclass_hidden: z.boolean().optional().catch(undefined),
  enchantments: z.array(shown).optional().catch(undefined),
  spells: z
    .array(z.object({ description: z.string().optional() }))
    .optional()
    .catch(undefined),
  requirements: z.record(z.string(), z.unknown()).optional().catch(undefined),
  set: z
    .object({
      item_set: label.optional(),
      items: z
        .array(
          z.object({
            item: label,
            is_equipped: z.boolean().optional(),
          }),
        )
        .default([]),
      effects: z
        .array(
          z.object({
            display_string: z.string(),
            required_count: z.number().optional(),
            is_active: z.boolean().optional(),
          }),
        )
        .default([]),
    })
    .optional()
    .catch(undefined),
  durability: shown.optional().catch(undefined),
  sell_price: z.object({ value: z.number() }).optional().catch(undefined),
  description: z.string().optional().catch(undefined),
};
const equippedSchema = z.object({
  ...tooltipFields,
  item: z.object({ id: z.number().int().positive() }),
  name: z.string().optional(),
  slot: z.object({ type: z.string(), name: z.string().optional() }),
  inventory_type: z
    .object({ type: z.string(), name: z.string().optional() })
    .optional(),
  quality: label.optional(),
  level: z.object({ value: z.number() }).optional(),
  stats: z
    .array(
      z.object({
        display: z.object({ display_string: z.string().optional() }).optional(),
        type: label.optional(),
        value: z.number().optional(),
        is_equip_bonus: z.boolean().optional(),
      }),
    )
    .optional(),
  armor: z
    .object({
      display: z.object({ display_string: z.string().optional() }).optional(),
    })
    .optional(),
  media: z.object({ id: z.number().int().positive().optional() }).optional(),
  weapon: z
    .object({
      damage: z.object({ display_string: z.string() }).optional(),
      attack_speed: z.object({ display_string: z.string() }).optional(),
      dps: z.object({ display_string: z.string() }).optional(),
    })
    .optional(),
});
const equipmentSchema = z.object({
  equipped_items: z.array(equippedSchema).default([]),
});
const assetsSchema = z.object({
  assets: z.array(z.object({ key: z.string(), value: z.string() })).default([]),
});
const itemAppearancesSchema = z.object({
  appearances: z
    .array(z.object({ id: z.number().int().positive() }))
    .optional(),
});
const appearanceSchema = z.object({
  items: z
    .array(
      z.object({
        slot: z.object({ type: z.string() }),
        item_appearance_id: z.number().int().positive().optional(),
        display_id: z.number().int().positive().optional(),
      }),
    )
    .optional(),
  customizations: z
    .array(
      z.object({
        option: z.object({ name: z.string().optional() }),
        choice: z.object({
          id: z.number().int().positive(),
          display_order: z.number().int().min(0).optional(),
        }),
      }),
    )
    .optional(),
});
const qualitySchema = z.enum([
  'POOR',
  'COMMON',
  'UNCOMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
]);
const recipeRefSchema = z.object({
  name: z.string().optional(),
  id: z.number().optional(),
});
const professionEntrySchema = z.object({
  profession: label,
  tiers: z
    .array(
      z.object({
        skill_points: z.number().optional(),
        max_skill_points: z.number().optional(),
        tier: label.optional(),
        known_recipes: z.array(recipeRefSchema).default([]),
      }),
    )
    .default([]),
});
const professionsSchema = z.object({
  primaries: z.array(professionEntrySchema).default([]),
  secondaries: z.array(professionEntrySchema).default([]),
});
const specializationsSchema = z.object({
  specialization_groups: z
    .array(
      z.object({
        is_active: z.boolean().optional(),
        specializations: z
          .array(
            z.object({
              specialization: label,
              spent_points: z.number().optional(),
              talents: z
                .array(
                  z.object({
                    talent: label,
                    talent_rank: z.number().optional(),
                    spell_tooltip: z
                      .object({
                        description: z.string().optional(),
                        spell: label.optional(),
                      })
                      .optional(),
                  }),
                )
                .default([]),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});
const talentSchema = z.object({
  spell: label.optional(),
  rank_descriptions: z
    .array(z.object({ rank: z.number(), description: z.string() }))
    .default([]),
});
const talentTreeIndexSchema = z.object({
  class_talent_trees: z
    .array(z.object({ key: z.object({ href: z.string() }), name: z.string().optional() }))
    .default([]),
  spec_talent_trees: z
    .array(z.object({ key: z.object({ href: z.string() }), name: z.string().optional() }))
    .default([]),
});
const specTalentTreeSchema = z.object({
  name: z.string().optional(),
  playable_specialization: label.optional(),
  spec_talent_nodes: z
    .array(
      z.object({
        id: z.number(),
        display_row: z.number().int().positive(),
        display_col: z.number().int().positive(),
        locked_by: z.array(z.number()).nullish(),
        ranks: z
          .array(
            z.object({
              rank: z.number(),
              tooltip: z
                .object({
                  talent: label,
                  spell_tooltip: z
                    .object({
                      spell: label.optional(),
                      description: z.string().nullish(),
                      cast_time: z.string().nullish(),
                      power_cost: z.string().nullish(),
                      range: z.string().nullish(),
                      cooldown: z.string().nullish(),
                    })
                    .optional(),
                })
                .optional(),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});
const questLogSchema = z.object({
  in_progress: z
    .array(
      z.object({
        id: z.number().optional(),
        name: z.string().optional(),
        quest: label.nullable().optional(),
      }),
    )
    .default([]),
});
const reputationsSchema = z.object({
  reputations: z.array(
    z.object({
      faction: label,
      standing: z.object({
        name: z.string(),
        value: z.number().default(0),
        max: z.number().default(0),
      }),
    }),
  ),
});
const pvpSchema = z.object({
  pvp_rank: z.number().int().min(0).max(14),
  honorable_kills: z.number().int().min(0),
});
const completedQuestsSchema = z.object({
  quests: z.array(z.object({ id: z.number().optional(), name: z.string() })).min(1),
});
const questSchema = z.object({
  area: label.optional(),
  description: z.string().optional(),
  rewards: z
    .object({
      experience: z.number().optional(),
      money: z.object({ value: z.number().optional() }).optional(),
    })
    .optional(),
});
type Fetcher = typeof fetch;
const MAX_CACHE_ENTRIES = 3000;
// Game data only changes with a patch, and every deployment starts empty.
const STATIC_TTL_MS = 86_400_000;
const MAX_CONCURRENT_CALLS = 24;
const NOT_FOUND_TTL_MS = 900_000;
type Config = { clientId?: string; clientSecret?: string };

class BlizzardOutage extends AppError {}

const lookupGaps = new AsyncLocalStorage<{ incomplete: boolean }>();

const isTransient = (error: unknown) =>
  !(error instanceof AppError) || error instanceof BlizzardOutage;

async function trackGaps<T>(
  work: () => Promise<T>,
): Promise<{ value: T; incomplete: boolean }> {
  const gaps = { incomplete: false };
  const value = await lookupGaps.run(gaps, work);
  return { value, incomplete: gaps.incomplete };
}

export function characterSlug(name: string, surname: string) {
  return `${name.trim().normalize('NFC')}-${surname.trim().normalize('NFC')}`.toLowerCase();
}

export function trustedAsset(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      (url.hostname === 'render.worldofwarcraft.com' ||
        url.hostname.endsWith('.blizzard.com') ||
        url.hostname.endsWith('.blizzardstatic.com') ||
        url.hostname.endsWith('.blzstatic.com'))
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

// The bundled Wowhead model viewer reads armor metadata from
// meta/armor/{inventorySlot}/ and everything else from meta/item/.
const VIEWER_ARMOR_SLOTS = new Set([1, 3, 4, 5, 6, 7, 8, 9, 10, 16, 19, 20]);
const VIEWER_SLOT_BY_EQUIPMENT: Record<string, number> = {
  HEAD: 1,
  SHOULDER: 3,
  SHIRT: 4,
  CHEST: 5,
  WAIST: 6,
  LEGS: 7,
  FEET: 8,
  WRIST: 9,
  HANDS: 10,
  BACK: 16,
  TABARD: 19,
  MAIN_HAND: 21,
  OFF_HAND: 22,
};

// Robes are chest items whose model lives in the viewer's robe slot (20).
export function viewerSlotsFor(
  slot: string,
  inventoryType?: string,
): number[] {
  const primary = VIEWER_SLOT_BY_EQUIPMENT[slot];
  if (!primary) return [];
  if (slot === 'CHEST')
    return inventoryType === 'ROBE' ? [20, 5] : [5, 20];
  return [primary];
}

// Columns count across the whole class: every class starts its trees at
// columns 1, 7 and 14. A tree may leave its first column empty, so its start
// snaps to those. A few retired or duplicate talents are parked far outside
// the grid, where the game never shows them; they are dropped.
const TREE_COLUMNS = 4;
const TREE_ROWS = 9;
const TREE_STARTS = [1, 7, 14];
export function placeOnGrid(nodes: TalentNode[]): TalentNode[] {
  const leftmost = Math.min(...nodes.map((node) => node.col));
  const firstColumn =
    TREE_STARTS.filter(
      (start) => start <= leftmost && leftmost - start < TREE_COLUMNS,
    ).pop() ?? leftmost;
  return nodes
    .map((node) => ({ ...node, col: node.col - firstColumn + 1 }))
    .filter((node) => node.col <= TREE_COLUMNS && node.row <= TREE_ROWS)
    .sort((a, b) => a.row - b.row || a.col - b.col);
}

type EquippedEntry = z.infer<typeof equippedSchema>;

/** The requirement lines Blizzard words for an item, such as its level. */
function requirementLines(requirements: Record<string, unknown> | undefined) {
  return Object.values(requirements ?? {}).flatMap((value) => {
    const parsed = shown.safeParse(value);
    return parsed.success ? [parsed.data.display_string] : [];
  });
}

export function itemDetails(entry: EquippedEntry): ItemDetails {
  const set = entry.set;
  const equipped = set?.items.filter((item) => item.is_equipped).length ?? 0;
  const text = (value: string | undefined) => value || undefined;
  return {
    binding: text(entry.binding?.name),
    unique: text(entry.unique_equipped),
    slotType: text(entry.inventory_type?.name),
    subclass: entry.is_subclass_hidden ? undefined : text(entry.item_subclass?.name),
    armor: text(entry.armor?.display?.display_string),
    damage: text(entry.weapon?.damage?.display_string),
    speed: text(entry.weapon?.attack_speed?.display_string),
    dps: text(entry.weapon?.dps?.display_string),
    lines: (entry.stats ?? []).flatMap((stat) => {
      const line =
        stat.display?.display_string ??
        (stat.type?.name && stat.value !== undefined
          ? `+${stat.value} ${stat.type.name}`
          : '');
      return line ? [{ text: line, ...(stat.is_equip_bonus ? { bonus: true } : {}) }] : [];
    }),
    spells: (entry.spells ?? []).flatMap((spell) =>
      spell.description ? [spell.description] : [],
    ),
    requirements: requirementLines(entry.requirements),
    set:
      set && set.item_set?.name
        ? {
            name: set.item_set.name,
            equipped,
            items: set.items.map((item) => ({
              name: item.item.name ?? `Item ${item.item.id ?? ''}`.trim(),
              equipped: item.is_equipped === true,
            })),
            effects: set.effects.map(({ display_string, required_count, is_active }) => {
              const pieces = required_count ?? piecesNeeded(display_string);
              return {
                text: display_string,
                active: is_active ?? equipped >= (pieces ?? Infinity),
                ...(pieces === undefined ? {} : { pieces }),
              };
            }),
          }
        : undefined,
    durability: text(entry.durability?.display_string),
    sellPrice: entry.sell_price?.value || undefined,
    description: text(entry.description),
  };
}

const treeName = (tree: z.infer<typeof specTalentTreeSchema>) =>
  tree.name ?? tree.playable_specialization?.name ?? 'Talents';

export interface TalentBranchNodes {
  name: string;
  nodes: number[];
}

export class BlizzardClient {
  private token?: { value: string; expiresAt: number };
  private tokenPending?: Promise<string>;
  private cache = new Map<
    string,
    { value?: unknown; error?: AppError; expiresAt: number }
  >();
  private pending = new Map<string, Promise<unknown>>();
  private active = 0;
  private waiting: (() => void)[] = [];
  private catalogCache = new Map<
    string,
    { value: boolean | undefined; expiresAt: number }
  >();
  constructor(
    private config: Config,
    private fetcher: Fetcher = fetch,
  ) {}

  private async accessToken(): Promise<string> {
    if (!this.config.clientId || !this.config.clientSecret) {
      throw new AppError(
        503,
        'BLIZZARD_NOT_CONFIGURED',
        'Character lookup is not configured on this server.',
      );
    }
    if (this.token && this.token.expiresAt > Date.now())
      return this.token.value;
    if (this.tokenPending) return this.tokenPending;
    this.tokenPending = (async () => {
      const response = await this.fetcher('https://oauth.battle.net/token', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
      });
      if (!response.ok)
        throw new AppError(
          502,
          'BLIZZARD_AUTH_FAILED',
          'Blizzard authentication failed. Check the server-side client credentials.',
        );
      const data = z
        .object({
          access_token: z.string().min(1),
          expires_in: z.number().positive(),
        })
        .parse(await response.json());
      this.token = {
        value: data.access_token,
        expiresAt: Date.now() + Math.max(0, data.expires_in - 60) * 1000,
      };
      return data.access_token;
    })();
    try {
      return await this.tokenPending;
    } finally {
      this.tokenPending = undefined;
    }
  }

  private async requestNamespace(
    region: Region,
    path: string,
    namespace: string,
    ttlMs: number,
  ): Promise<unknown> {
    const url = new URL(`https://${region}.api.blizzard.com${path}`);
    url.searchParams.set('namespace', namespace);
    // The UI, spell catalog, talent policy, and customization table all match
    // on English names; a localized profile would silently disable them.
    url.searchParams.set('locale', 'en_US');
    const key = url.href;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      if (cached.error) throw cached.error;
      return cached.value;
    }
    const pending = this.pending.get(key);
    const work = pending ?? this.fetchJson(url, ttlMs);
    if (!pending) this.pending.set(key, work);
    try {
      return await work;
    } catch (error) {
      const gaps = lookupGaps.getStore();
      if (gaps && isTransient(error)) gaps.incomplete = true;
      throw error;
    } finally {
      if (!pending) this.pending.delete(key);
    }
  }

  private remember(
    key: string,
    entry: { value?: unknown; error?: AppError; expiresAt: number },
  ) {
    if (entry.expiresAt <= Date.now()) return;
    this.cache.delete(key);
    if (this.cache.size >= MAX_CACHE_ENTRIES)
      this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, entry);
  }

  // One lookup fans out to dozens of calls; Blizzard allows 100 per second.
  private async withSlot<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= MAX_CONCURRENT_CALLS)
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.active++;
    try {
      return await task();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }

  private async fetchJson(
    url: URL,
    ttlMs: number,
    refresh = false,
  ): Promise<unknown> {
    const key = url.href;
    const token = await this.accessToken();
    const response = await this.withSlot(() =>
      this.fetcher(url, {
        redirect: 'error',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15000),
      }),
    );
    if (response.status === 401 && !refresh) {
      // A parallel call may already have replaced the rejected token.
      if (this.token?.value === token) this.token = undefined;
      return this.fetchJson(url, ttlMs, true);
    }
    if (!response.ok) {
      if (response.status === 404) {
        const error = new AppError(
          404,
          'BLIZZARD_NOT_FOUND',
          'Blizzard has no data for this character or resource yet. Check the region, first name, and surname. Community testing reports profiles from level 10 after logout; media may appear later.',
        );
        // Forever static data has many permanent gaps: do not ask again.
        this.remember(key, {
          error,
          expiresAt: Date.now() + Math.min(ttlMs, NOT_FOUND_TTL_MS),
        });
        throw error;
      }
      if (response.status === 429)
        throw new BlizzardOutage(
          429,
          'BLIZZARD_RATE_LIMIT',
          'Blizzard is rate limiting requests. Wait a moment and try again.',
        );
      const Failure = response.status >= 500 ? BlizzardOutage : AppError;
      throw new Failure(
        502,
        'BLIZZARD_UNAVAILABLE',
        'Blizzard could not complete this request. Please try again later.',
      );
    }
    const value: unknown = await response.json();
    this.remember(key, { value, expiresAt: Date.now() + ttlMs });
    return value;
  }

  async request(
    region: Region,
    path: string,
    namespace: 'profile' | 'static' = 'profile',
    ttlMs = namespace === 'static' ? STATIC_TTL_MS : 60000,
  ): Promise<unknown> {
    return this.requestNamespace(
      region,
      path,
      `${namespace}-forever-${region}`,
      ttlMs,
    );
  }

  // Retail static data keeps classic item appearances that Forever static data
  // still hides. Callers must verify the item identity before trusting it.
  private requestRetailStatic(
    region: Region,
    path: string,
  ): Promise<unknown> {
    return this.requestNamespace(region, path, `static-${region}`, STATIC_TTL_MS);
  }

  private async displayInfoForAppearance(
    region: Region,
    appearanceId: number,
    source: 'forever' | 'retail' = 'forever',
  ): Promise<number | undefined> {
    try {
      const data = z
        .object({ item_display_info_id: z.number().int().positive() })
        .parse(
          source === 'retail'
            ? await this.requestRetailStatic(
                region,
                `/data/wow/item-appearance/${appearanceId}`,
              )
            : await this.request(
                region,
                `/data/wow/item-appearance/${appearanceId}`,
                'static',
              ),
        );
      return data.item_display_info_id;
    } catch {
      return undefined;
    }
  }

  private async retailAppearanceIds(
    region: Region,
    itemId: number,
    icon: string | undefined,
  ): Promise<number[]> {
    const iconFile = icon?.split('/').pop();
    if (!iconFile) return [];
    const media = assetsSchema.parse(
      await this.requestRetailStatic(
        region,
        `/data/wow/media/item/${itemId}`,
      ),
    );
    const retailIconFile = media.assets
      .find((asset) => asset.key === 'icon')
      ?.value.split('/')
      .pop();
    if (!retailIconFile || retailIconFile !== iconFile) return [];
    const item = itemAppearancesSchema.parse(
      await this.requestRetailStatic(region, `/data/wow/item/${itemId}`),
    );
    return item.appearances?.map((appearance) => appearance.id) ?? [];
  }

  private async retailDisplayId(
    region: Region,
    itemId: number,
    icon: string | undefined,
  ): Promise<number | undefined> {
    try {
      const appearances = await this.retailAppearanceIds(region, itemId, icon);
      // A single appearance is unambiguous. Variants are only considered when
      // the equipped appearance has no model, so a different tint is the last
      // resort instead of the default.
      if (appearances.length !== 1) return undefined;
      return this.displayInfoForAppearance(region, appearances[0], 'retail');
    } catch {
      return undefined;
    }
  }

  // Verifies the display ID against the same metadata the bundled Wowhead
  // viewer fetches. `undefined` means the catalog could not be read, so the
  // caller must keep the ID instead of discarding a possibly valid model.
  private async viewerModelKnown(
    slot: number,
    displayId: number,
  ): Promise<boolean | undefined> {
    const path = VIEWER_ARMOR_SLOTS.has(slot) ? `armor/${slot}` : 'item';
    const url = `https://wow.zamimg.com/modelviewer/live/meta/${path}/${displayId}.json`;
    const cached = this.catalogCache.get(url);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    let value: boolean | undefined;
    try {
      const response = await this.fetcher(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(4000),
      });
      if (response.status === 404) value = false;
      else if (response.ok) value = true;
    } catch {
      value = undefined;
    }
    if (this.catalogCache.size >= 512)
      this.catalogCache.delete(this.catalogCache.keys().next().value!);
    this.catalogCache.set(url, {
      value,
      expiresAt: Date.now() + (value === undefined ? 60000 : 21600000),
    });
    return value;
  }

  private async verifyModel(
    slots: number[],
    displayId: number,
  ): Promise<{ slot?: number; status: 'known' | 'unknown' | 'unavailable' }> {
    let unknown = false;
    let unavailable = false;
    for (const slot of slots) {
      const known = await this.viewerModelKnown(slot, displayId);
      if (known === true) return { slot, status: 'known' };
      if (known === false) unknown = true;
      else unavailable = true;
    }
    return { status: unknown && !unavailable ? 'unknown' : 'unavailable' };
  }

  // Last resort for a display ID the viewer does not know: walk every
  // appearance of the same item (Forever and icon-verified retail data) and
  // keep the first model the viewer can actually render.
  private async alternativeModel(
    region: Region,
    itemId: number,
    icon: string | undefined,
    slots: number[],
    appearanceId: number | undefined,
    exclude: number | undefined,
  ): Promise<{ displayId: number; modelSlot: number } | undefined> {
    if (!slots.length) return undefined;
    const appearanceIds = new Set<number>();
    if (appearanceId) appearanceIds.add(appearanceId);
    try {
      const item = itemAppearancesSchema.parse(
        await this.request(region, `/data/wow/item/${itemId}`, 'static'),
      );
      for (const appearance of item.appearances ?? [])
        appearanceIds.add(appearance.id);
    } catch {
      /* Forever static item coverage is incomplete. */
    }
    try {
      const retail = await this.retailAppearanceIds(region, itemId, icon);
      for (const id of retail) appearanceIds.add(id);
    } catch {
      /* Retail static data may reject Forever-only items. */
    }
    let checked = 0;
    for (const id of appearanceIds) {
      if (checked++ >= 10) break;
      for (const source of ['forever', 'retail'] as const) {
        const displayId = await this.displayInfoForAppearance(
          region,
          id,
          source,
        );
        if (!displayId || displayId === exclude) continue;
        const verified = await this.verifyModel(slots, displayId);
        if (verified.status === 'known' && verified.slot !== undefined)
          return { displayId, modelSlot: verified.slot };
      }
    }
    return undefined;
  }

  private async resolveItemModel(
    region: Region,
    entry: z.infer<typeof equippedSchema>,
    icon: string | undefined,
    slotAppearance:
      | { display_id?: number; item_appearance_id?: number }
      | undefined,
  ): Promise<{
    displayId?: number;
    modelSlot?: number;
    modelMissing?: boolean;
  }> {
    const slots = viewerSlotsFor(
      entry.slot.type,
      entry.inventory_type?.type,
    );
    let displayId = slotAppearance?.display_id;
    const appearanceId = slotAppearance?.item_appearance_id;
    if (!displayId && !appearanceId) {
      try {
        const itemData = itemAppearancesSchema.parse(
          await this.request(region, `/data/wow/item/${entry.item.id}`, 'static'),
        );
        // A single appearance is unambiguous. Multiple variants need a
        // verified modifier mapping.
        if (itemData.appearances?.length === 1)
          displayId = await this.displayInfoForAppearance(
            region,
            itemData.appearances[0].id,
          );
      } catch {
        /* Static Forever item coverage is incomplete. */
      }
    }
    if (!displayId && appearanceId)
      displayId = await this.displayInfoForAppearance(region, appearanceId);
    if (!displayId)
      displayId = await this.retailDisplayId(region, entry.item.id, icon);

    if (!displayId) {
      const alternative = await this.alternativeModel(
        region,
        entry.item.id,
        icon,
        slots,
        appearanceId,
        undefined,
      );
      // Pieces that exist only in Forever have no model in any catalog. The
      // viewer leaves them off, so the card names them instead.
      return alternative ?? (slots.length ? { modelMissing: true } : {});
    }
    if (!slots.length) return { displayId };

    const verified = await this.verifyModel(slots, displayId);
    if (verified.status === 'known' && verified.slot !== undefined)
      return { displayId, modelSlot: verified.slot };
    if (verified.status === 'unavailable')
      return { displayId, modelSlot: slots[0] };

    const alternative = await this.alternativeModel(
      region,
      entry.item.id,
      icon,
      slots,
      appearanceId,
      displayId,
    );
    if (alternative) return alternative;
    return { displayId, modelSlot: slots[0], modelMissing: true };
  }

  private spellIcon(
    region: Region,
    spellId: number | undefined,
  ): Promise<string | undefined> {
    return this.mediaIcon(region, 'spell', spellId);
  }

  private async mediaIcon(
    region: Region,
    kind: 'spell' | 'profession' | 'recipe',
    id: number | null | undefined,
  ): Promise<string | undefined> {
    if (!id) return undefined;
    try {
      const media = assetsSchema.parse(
        await this.request(region, `/data/wow/media/${kind}/${id}`, 'static'),
      );
      return trustedAsset(
        media.assets.find((asset) => asset.key === 'icon')?.value,
      );
    } catch {
      return undefined;
    }
  }

  async recipeIcons(
    region: Region,
    ids: number[],
  ): Promise<{ icons: Record<number, string>; incomplete: boolean }> {
    const { value: icons, incomplete } = await trackGaps(() =>
      this.readRecipeIcons(region, ids),
    );
    return { icons, incomplete };
  }

  private async readRecipeIcons(
    region: Region,
    ids: number[],
  ): Promise<Record<number, string>> {
    const icons: Record<number, string> = {};
    const results = await Promise.allSettled(
      ids.map(async (id) => {
        const media = assetsSchema.parse(
          await this.request(region, `/data/wow/media/recipe/${id}`, 'static'),
        );
        const icon = trustedAsset(
          media.assets.find((asset) => asset.key === 'icon')?.value,
        );
        if (icon) icons[id] = icon;
      }),
    );
    const failure = results.find(
      (result): result is PromiseRejectedResult =>
        result.status === 'rejected' &&
        !(result.reason instanceof AppError && result.reason.status === 404),
    );
    if (failure && Object.keys(icons).length === 0) throw failure.reason;
    return icons;
  }

  async talentTrees(
    region: Region,
    characterClass: string,
  ): Promise<ClassTalentTrees> {
    const { value, incomplete } = await trackGaps(() =>
      this.readTalentTrees(region, characterClass),
    );
    return incomplete ? { ...value, incomplete } : value;
  }

  private async readClassTrees(
    region: Region,
    characterClass: string,
  ) {
    const index = talentTreeIndexSchema.parse(
      await this.request(region, '/data/wow/talent-tree/index', 'static'),
    );
    const treeId = (href: string) => /\/talent-tree\/(\d+)/.exec(href)?.[1];
    const classEntry = index.class_talent_trees.find(
      (entry) => entry.name?.toLowerCase() === characterClass.toLowerCase(),
    );
    const classTree = classEntry && treeId(classEntry.key.href);
    if (!classEntry || !classTree)
      throw new AppError(404, 'TALENTS_NOT_FOUND', 'Blizzard has no talent trees for this class.');
    const specPaths = index.spec_talent_trees
      .map((entry) =>
        /\/talent-tree\/(\d+)\/playable-specialization\/(\d+)/.exec(entry.key.href),
      )
      .filter((match): match is RegExpExecArray => match?.[1] === classTree)
      .map((match) => `/data/wow/talent-tree/${match[1]}/playable-specialization/${match[2]}`);
    const trees = await Promise.all(
      specPaths.map(async (path) =>
        specTalentTreeSchema.parse(await this.request(region, path, 'static')),
      ),
    );
    return { className: classEntry.name ?? characterClass, trees };
  }

  async talentBranches(region: Region, characterClass: string): Promise<TalentBranchNodes[]> {
    const { trees } = await this.readClassTrees(region, characterClass);
    return trees.map((tree) => ({
      name: treeName(tree),
      nodes: tree.spec_talent_nodes.map(({ id }) => id),
    }));
  }

  private async readTalentTrees(
    region: Region,
    characterClass: string,
  ): Promise<ClassTalentTrees> {
    const { className, trees: classTrees } = await this.readClassTrees(region, characterClass);
    const trees = await Promise.all(
      classTrees.map(async (tree) => {
        const nodes = await Promise.all(
          tree.spec_talent_nodes.map(async (node): Promise<TalentNode | null> => {
            const ranks = [...node.ranks].sort((a, b) => a.rank - b.rank);
            const first = ranks[0]?.tooltip;
            if (!first?.talent.id) return null;
            return {
              id: node.id,
              talentId: first.talent.id,
              name: first.talent.name ?? first.spell_tooltip?.spell?.name ?? 'Talent',
              row: node.display_row,
              col: node.display_col,
              icon: await this.spellIcon(region, first.spell_tooltip?.spell?.id),
              ranks: ranks.map((rank) => {
                const tip = rank.tooltip?.spell_tooltip;
                return {
                  description: tip?.description ?? '',
                  castTime: tip?.cast_time ?? undefined,
                  powerCost: tip?.power_cost ?? undefined,
                  range: tip?.range ?? undefined,
                  cooldown: tip?.cooldown ?? undefined,
                };
              }),
              requires: node.locked_by ?? [],
            };
          }),
        );
        return {
          id: tree.playable_specialization?.id ?? 0,
          name: treeName(tree),
          nodes: placeOnGrid(
            nodes.filter((node): node is TalentNode => node !== null),
          ),
        };
      }),
    );
    return { className, trees };
  }

  private async questSummary(
    region: Region,
    quest: { id: number; name: string },
  ): Promise<QuestSummary> {
    try {
      const detail = questSchema.parse(
        await this.request(region, `/data/wow/quest/${quest.id}`, 'static'),
      );
      return {
        ...quest,
        area: detail.area?.name,
        description: detail.description,
        experience: detail.rewards?.experience,
        moneyCopper: detail.rewards?.money?.value,
      };
    } catch {
      /* The quest log itself is enough when static data is missing. */
      return quest;
    }
  }

  private async endgame(
    region: Region,
    base: string,
    faction: string,
    active: string[],
    completed: string[] | null,
  ): Promise<EndgameProgress> {
    const [reputations, pvp] = await Promise.allSettled([
      this.request(region, `${base}/reputations`).then((value) =>
        reputationsSchema.parse(value),
      ),
      this.request(region, `${base}/pvp-summary`).then((value) =>
        pvpSchema.parse(value),
      ),
    ]);
    return {
      reputations:
        reputations.status === 'fulfilled'
          ? reputations.value.reputations.flatMap(({ faction: entry, standing }) =>
              entry.name
                ? [{
                    name: entry.name,
                    standing: standing.name,
                    value: standing.value,
                    max: standing.max,
                  }]
                : [],
            )
          : null,
      pvp:
        pvp.status === 'fulfilled'
          ? { rank: pvp.value.pvp_rank, honorableKills: pvp.value.honorable_kills }
          : null,
      attunement:
        completed
          ? attunementProgress(faction, completed, active)
          : attunementFromLog(faction, active),
    };
  }

  async summary(
    region: Region,
    name: string,
    surname: string,
  ): Promise<CharacterSummary> {
    const base = `/profile/wow/character/${encodeURIComponent(characterSlug(name, surname))}`;
    const profile = profileSchema.parse(await this.request(region, base));
    const media = await this.request(region, `${base}/character-media`)
      .then((value) => assetsSchema.parse(value).assets)
      .catch(() => []);
    return {
      name: profile.name,
      surname: profile.surname ?? surname,
      level: profile.level,
      race: profile.race.name ?? '',
      class: profile.character_class.name ?? '',
      faction: profile.faction?.name ?? '',
      avatar: trustedAsset(media.find((asset) => asset.key === 'avatar')?.value),
    };
  }

  async spellCatalog(
    _region: Region,
    characterClass: string,
    race?: string,
  ): Promise<SpellCatalogResponse> {
    const catalog = spellCatalogFor(characterClass, race);
    if (!catalog)
      return {
        available: false,
        characterClass,
        note: `No Forever spell catalog exists for ${characterClass} yet. Describe your spells in the question field instead.`,
        tabs: [],
        spells: [],
      };
    const spells = catalog.spells.map((spell) => ({
      ...spell,
      icon:
        spell.icon ??
        (spell.iconId
          ? `https://render.worldofwarcraft.com/us/icons/56/${spell.iconId}.jpg`
          : undefined),
      ranks: spell.ranks.map((rank) => ({ ...rank })),
    }));
    return {
      available: true,
      build: spellCatalogBuild,
      updatedAt: spellCatalogDate,
      characterClass: catalog.name,
      note: catalog.note,
      tabs: catalog.tabs,
      spells,
    };
  }

  async character(
    region: Region,
    name: string,
    surname: string,
  ): Promise<Character> {
    const { value, incomplete } = await trackGaps(() =>
      this.readCharacter(region, name, surname),
    );
    return incomplete ? { ...value, incomplete } : value;
  }

  private async readCharacter(
    region: Region,
    name: string,
    surname: string,
  ): Promise<Character> {
    const slug = characterSlug(name, surname);
    const base = `/profile/wow/character/${encodeURIComponent(slug)}`;
    const profile = profileSchema.parse(await this.request(region, base));
    const [
      equipmentResult,
      statsResult,
      mediaResult,
      appearanceResult,
      professionsResult,
      specializationsResult,
      questsResult,
      completedResult,
    ] = await Promise.allSettled([
      this.request(region, `${base}/equipment`).then((value) =>
        equipmentSchema.parse(value),
      ),
      this.request(region, `${base}/statistics`).then((value) =>
        z.record(z.string(), z.unknown()).parse(value),
      ),
      this.request(region, `${base}/character-media`).then((value) =>
        assetsSchema.parse(value),
      ),
      this.request(region, `${base}/appearance`).then((value) =>
        appearanceSchema.parse(value),
      ),
      this.request(region, `${base}/professions`).then((value) =>
        professionsSchema.parse(value),
      ),
      this.request(region, `${base}/specializations`).then((value) =>
        specializationsSchema.parse(value),
      ),
      this.request(region, `${base}/quests`).then((value) =>
        questLogSchema.parse(value),
      ),
      this.request(region, `${base}/quests/completed`, 'profile', 0).then((value) =>
        completedQuestsSchema.parse(value),
      ),
    ]);
    const warnings: string[] = [];
    if (equipmentResult.status === 'rejected')
      warnings.push(
        'Equipment is unavailable. No equipment has been inferred.',
      );
    if (statsResult.status === 'rejected')
      warnings.push('Character statistics are unavailable.');
    if (mediaResult.status === 'rejected')
      warnings.push(
        'The character render is not available yet. Media can appear later than the profile.',
      );
    if (professionsResult.status === 'rejected')
      warnings.push('Professions are unavailable for this character.');
    if (specializationsResult.status === 'rejected')
      warnings.push('Talent information is unavailable for this character.');
    if (questsResult.status === 'rejected')
      warnings.push('The quest log is unavailable for this character.');
    warnings.push(
      'Learned spells and spell ranks are not exposed by the Blizzard API.',
    );

    const appearanceItems =
      appearanceResult.status === 'fulfilled'
        ? (appearanceResult.value.items ?? [])
        : [];
    const appearance: Character['appearance'] = {};
    const customizationKeys: Record<
      string,
      Exclude<keyof Character['appearance'], 'choices'>
    > = {
      'Skin Color': 'skin',
      Face: 'face',
      'Hair Style': 'hairStyle',
      'Hair Color': 'hairColor',
      'Facial Hair': 'facialStyle',
      Beard: 'facialStyle',
      'Eye Color': 'eyeColor',
      Mustache: 'mustache',
      Eyebrows: 'eyebrows',
    };
    if (appearanceResult.status === 'fulfilled') {
      for (const customization of appearanceResult.value.customizations ?? []) {
        const key = customizationKeys[customization.option.name ?? ''];
        if (key) appearance[key] = customization.choice.id;
      }
      appearance.choices = (appearanceResult.value.customizations ?? []).map(
        (customization) => customization.choice.id,
      );
    }
    const equipment: EquipmentItem[] = await Promise.all(
      (equipmentResult.status === 'fulfilled'
        ? equipmentResult.value.equipped_items
        : []
      ).map(async (entry) => {
        let icon: string | undefined;
        try {
          const itemMedia = assetsSchema.parse(
            await this.request(
              region,
              `/data/wow/media/item/${entry.media?.id ?? entry.item.id}`,
              'static',
            ),
          );
          icon = trustedAsset(
            itemMedia.assets.find((a) => a.key === 'icon')?.value,
          );
        } catch {
          /* An absent icon must not prevent the armory from loading. */
        }
        const slotAppearance = appearanceItems.find(
          (item) => item.slot.type === entry.slot.type,
        );
        const model = await this.resolveItemModel(
          region,
          entry,
          icon,
          slotAppearance,
        );
        return withWeaponPower({
          id: entry.item.id,
          slot: entry.slot.type,
          slotName: entry.slot.name ?? entry.slot.type,
          name: entry.name ?? `Item ${entry.item.id}`,
          quality: qualitySchema.catch('COMMON').parse(entry.quality?.type),
          itemLevel: entry.level?.value ?? null,
          icon,
          displayId: model.displayId,
          ...(model.modelSlot === undefined
            ? {}
            : { modelSlot: model.modelSlot }),
          ...(model.modelMissing ? { modelMissing: true } : {}),
          ...(entry.inventory_type?.type === 'TWOHWEAPON'
            ? { twoHanded: true }
            : {}),
          enchantments: (entry.enchantments ?? []).map(
            (enchantment) => enchantment.display_string,
          ),
          details: itemDetails(entry),
          stats: [
            ...(entry.stats ?? [])
              .map(
                (s) =>
                  s.display?.display_string ??
                  (s.type?.name && s.value !== undefined
                    ? `${s.type.name}: ${s.value}`
                    : ''),
              )
              .filter(Boolean),
            ...(entry.armor?.display?.display_string
              ? [entry.armor.display.display_string]
              : []),
            ...[
              entry.weapon?.damage?.display_string,
              entry.weapon?.attack_speed?.display_string,
              entry.weapon?.dps?.display_string,
            ].filter((value): value is string => Boolean(value)),
          ],
        });
      }),
    );
    const rawStats =
      statsResult.status === 'fulfilled' ? statsResult.value : {};
    const stats: Character['stats'] = [];
    for (const [key, title] of Object.entries({
      health: 'Health',
      power: 'Mana',
      strength: 'Strength',
      stamina: 'Stamina',
      intellect: 'Intellect',
      spirit: 'Spirit',
      armor: 'Armor',
      agility: 'Agility',
      attack_power: 'Attack power',
      spell_power: 'Spell power',
      melee_crit: 'Melee crit',
      spell_crit: 'Spell crit',
    })) {
      const value = rawStats[key];
      const numeric =
        typeof value === 'number'
          ? value
          : value && typeof value === 'object'
            ? ((value as Record<string, unknown>).effective ??
              (value as Record<string, unknown>).value)
            : undefined;
      if (typeof numeric === 'number' && Number.isFinite(numeric)) {
        const powerName = label.safeParse(rawStats.power_type);
        stats.push({
          label: key === 'power' ? (powerName.data?.name ?? 'Power') : title,
          value: numeric,
          unit: key.endsWith('_crit') ? '%' : undefined,
        });
      }
    }
    const professionEntries =
      professionsResult.status === 'fulfilled'
        ? [
            ...professionsResult.value.primaries.map((entry) => ({
              entry,
              kind: 'primary' as const,
            })),
            ...professionsResult.value.secondaries.map((entry) => ({
              entry,
              kind: 'secondary' as const,
            })),
          ]
        : [];
    const professions: Profession[] = await Promise.all(
      professionEntries.map(async ({ entry, kind }) => ({
          id: entry.profession.id ?? null,
          name: entry.profession.name ?? 'Profession',
          kind,
          icon: await this.mediaIcon(region, 'profession', entry.profession.id),
          tiers: entry.tiers.map((tier) => ({
            name: tier.tier?.name ?? entry.profession.name ?? 'Tier',
            level: tier.skill_points ?? 0,
            max: tier.max_skill_points ?? 0,
            recipes: tier.known_recipes.map((recipe) => ({
              id: recipe.id ?? null,
              name: recipe.name ?? 'Recipe',
            })),
          })),
      })),
    );

    let specialization: Specialization | null = null;
    if (specializationsResult.status === 'fulfilled') {
      const groups = specializationsResult.value.specialization_groups;
      const group = groups.find((entry) => entry.is_active === true);
      if (group) {
        const branches = await Promise.all(
          group.specializations.map(async (current) => {
            const talents = await Promise.all(
              current.talents.map(async (entry) => {
                const rank = entry.talent_rank ?? 0;
                let maxRank = rank;
                let description = entry.spell_tooltip?.description;
                let spellId = entry.spell_tooltip?.spell?.id;
                if (entry.talent.id) {
                  try {
                    const detail = talentSchema.parse(
                      await this.request(
                        region,
                        `/data/wow/talent/${entry.talent.id}`,
                        'static',
                      ),
                    );
                    spellId = detail.spell?.id ?? spellId;
                    maxRank = Math.max(detail.rank_descriptions.length, rank, 1);
                    description =
                      detail.rank_descriptions.find((r) => r.rank === rank)
                        ?.description ?? description;
                  } catch {
                    /* The profile rank is authoritative when static data is missing. */
                  }
                }
                return {
                  id: entry.talent.id ?? null,
                  name: entry.talent.name ?? 'Talent',
                  rank,
                  maxRank: Math.max(maxRank, 1),
                  description,
                  icon: await this.spellIcon(region, spellId),
                };
              }),
            );
            return {
              name: current.specialization.name ?? 'Specialization',
              spentPoints:
                current.spent_points ??
                talents.reduce((total, talent) => total + talent.rank, 0),
              talents,
            };
          }),
        );
        const spentPoints = branches.reduce(
          (total, branch) => total + branch.spentPoints, 0,
        );
        const totalPoints = Math.max(0, profile.level - 9);
        const dominant = branches.reduce<(typeof branches)[number] | null>(
          (best, branch) =>
            !best || branch.spentPoints > best.spentPoints ? branch : best,
          null,
        );
        specialization = {
          name: spentPoints && dominant ? dominant.name : 'No talents spent',
          spentPoints,
          totalPoints,
          unspentPoints:
            spentPoints <= totalPoints ? totalPoints - spentPoints : null,
          branches,
          talents: branches.flatMap((branch) => branch.talents),
        };
        if (spentPoints > totalPoints)
          warnings.push(
            'Spent points exceed the level-based talent budget. Unspent points are unknown; check for bonus points or a delayed profile update.',
          );
      } else {
        warnings.push(
          'No active talent group was returned. The active build and unspent points are unknown.',
        );
      }
    }

    const questsInProgress = await Promise.all(
      (questsResult.status === 'fulfilled'
        ? questsResult.value.in_progress
        : []
      )
        .map((entry) => ({
          id: entry.id ?? entry.quest?.id ?? 0,
          name: entry.name ?? entry.quest?.name ?? 'Unknown quest',
        }))
        .filter((entry) => entry.id > 0)
        .map(async (entry) => withQuestReference(await this.questSummary(region, entry))),
    );

    const completed =
      completedResult.status === 'fulfilled' ? completedResult.value.quests : null;
    const endgame = isMaxLevel(profile.level)
      ? await this.endgame(
          region,
          base,
          profile.faction?.name ?? '',
          questsInProgress.map((quest) => quest.name),
          completed?.map((quest) => quest.name) ?? null,
        )
      : undefined;

    const assets =
      mediaResult.status === 'fulfilled' ? mediaResult.value.assets : [];
    return {
      id: profile.id,
      slug,
      name: profile.name,
      surname: profile.surname ?? surname,
      region,
      level: profile.level,
      race: profile.race.name ?? 'Unknown',
      raceId: profile.race.id ?? 0,
      class: profile.character_class.name ?? 'Unknown',
      classId: profile.character_class.id ?? 0,
      gender: profile.gender?.type === 'FEMALE' ? 'FEMALE' : 'MALE',
      faction: profile.faction?.name ?? 'Unknown',
      ruleset: profile.ruleset?.name ?? 'Unknown',
      guild: profile.guild?.name,
      averageItemLevel:
        profile.equipped_item_level ?? profile.average_item_level ?? null,
      equipment,
      stats,
      professions,
      specialization,
      questsInProgress,
      ...(completed
        ? {
            completedQuests: completed.flatMap(({ id, name }) =>
              id ? [{ id, name }] : [],
            ),
          }
        : {}),
      ...(endgame ? { endgame } : {}),
      media: {
        render: trustedAsset(
          assets.find((a) => a.key === 'main-raw')?.value ??
            assets.find((a) => a.key === 'main')?.value,
        ),
        avatar: trustedAsset(assets.find((a) => a.key === 'avatar')?.value),
      },
      appearance,
      source: 'blizzard',
      fetchedAt: new Date().toISOString(),
      warnings,
    };
  }
}
