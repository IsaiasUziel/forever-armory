# Profession Planner panel

## Objective

Add a "Skill-up plan" panel to the armory that turns the character's live profession skill into an
actionable route: which recipe to craft at each skill band, how many crafts are left, the aggregated
material shopping list (farm vs vendor vs market) and the gold cost of the vendor half.

## Problem

The Professions block only shows `level/max` and a flat chip list of known recipes. A player at
Leatherworking 23/75 cannot tell what to craft next, how much leather the rest of the route needs, or
which mats must be bought from a vendor. That information lives in a guide page, not in the app.

## Why

The armory already has the ground truth (live profession tiers). The route data is static and small,
so the panel can compute "what is left" deterministically without new API calls.

## Scope

In scope:

- Leatherworking route data for skill 1-150, sourced from ForeverDB's leveling guide (2026-11-17).
- Skinning skill bands, tier gates and trainer locations.
- Remaining-route calculation from the character's current Leatherworking skill.
- Material aggregation with three sources: `farm`, `vendor`, `market`.
- Vendor gold total (only `vendor` and `market` priced reagents).
- A compact list of notable utility crafts.

Out of scope:

- Other professions (Alchemy, Blacksmithing, ...) - data model stays generic, only Leatherworking ships.
- Live auction house prices (no API; ForeverDB scans are per-realm and non-authoritative).
- Any new HTTP endpoint or external request.
- Persistence.

## Constraints

- No new dependencies.
- UI copy in English (project convention). Code comments in English.
- Follow existing patterns: plain CSS classes in `src/styles.css`, `<details>` accordion like
  `src/components/SpellPicker.tsx`, no component library.
- The panel is hidden when the character has no Leatherworking tier.
- Numbers are reference data: label the panel as such, never present gold totals as authoritative.

## Data (verified 2026-11-17 against the Forever client and ForeverDB)

### Tier gates - Leatherworking

| Tier | Cap | Required skill | Required level | Cost | Trainer | Where |
| --- | --- | --- | --- | --- | --- | --- |
| Apprentice | 75 | 1 | 5 | 0 | Gretta Finespindle | Ironforge 39.2, 33.4 |
| Journeyman | 150 | 50 | 10 | 5s | Gretta Finespindle | Ironforge 39.2, 33.4 |
| Expert | 225 | 125 | 20 | 50s | Fimble Finespindle | Ironforge 39.8, 33.5 |
| Artisan | 300 | 200 | 35 | 5g | (not modelled) | - |

### Tier gates - Skinning

Apprentice 75 (level 5) - Journeyman 150 (level 10) - Expert 225 (level 20) - Artisan 300 (level 35).
Trainer: Balthus Stoneflayer, Ironforge 39.6, 32.4.

### Recipe route 1-150 (expected crafts, min-max in parentheses)

| Start | End | Recipe | Crafts | Reagents per craft |
| --- | --- | --- | --- | --- |
| 1 | 48 | Light Armor Kit | 56 (50-61) | 1 Light Leather |
| 48 | 55 | Cured Light Hide | 8 (7-9) | 1 Light Hide, 1 Salt |
| 55 | 84 | Embossed Leather Gloves | 33 (30-37) | 3 Light Leather, 2 Coarse Thread |
| 84 | 103 | Fine Leather Belt | 28 (22-33) | 6 Light Leather, 2 Coarse Thread |
| 103 | 120 | Light Leather Pants | 29 (22-36) | 10 Light Leather, 1 Cured Light Hide, 1 Fine Thread |
| 120 | 125 | Nimble Leather Gloves | 5 (5-7) | 6 Medium Leather, 1 Fine Thread, 1 Elixir of Minor Agility |
| 125 | 135 | Dark Leather Belt | 12 (10-15) | 1 Fine Leather Belt, 1 Cured Medium Hide, 2 Fine Thread, 1 Gray Dye |
| 135 | 145 | Cured Heavy Hide | 29 (14-44) | 1 Heavy Hide, 3 Salt |
| 145 | 150 | Heavy Armor Kit | 6 (5-7) | 5 Heavy Leather, 1 Fine Thread |

Derived reagents must be expanded to base materials when aggregating:

- `Cured Light Hide` = 1 Light Hide + 1 Salt.
- `Cured Medium Hide` = 1 Medium Hide + 1 Salt.
- `Fine Leather Belt` = 6 Light Leather + 2 Coarse Thread.

### Reagent sources and unit prices (copper, verified from the client)

| Reagent | Source | Unit price |
| --- | --- | --- |
| Light Leather | farm | - |
| Light Hide | farm | - |
| Medium Leather | farm | - |
| Medium Hide | farm | - |
| Heavy Leather | farm | - |
| Heavy Hide | farm | - |
| Coarse Thread | vendor | 10 |
| Fine Thread | vendor | 100 |
| Salt | vendor | 50 |
| Gray Dye | vendor | 350 |
| Elixir of Minor Agility | market (estimate) | 500 |

### Skinning bands

| Skill | Beasts up to | Zones |
| --- | --- | --- |
| 1-51 | level 15 | Mulgore, Durotar, Dun Morogh |
| 51-151 | level 30 | The Barrens, Mulgore, Durotar |
| 151-181 | level 36 | Ashenvale, The Barrens, Wetlands |
| 181-206 | level 41 | Desolace, Thousand Needles, Ashenvale |
| 206-236 | level 47 | Dustwallow Marsh, Desolace, Stranglethorn Vale |
| 236-300 | level 60 | Tanaris, Dustwallow Marsh, Feralas |

Above skill 100, `skill / 5` is the highest beast level that can be skinned.

### Notable utility crafts

| Item | Skill | Effect |
| --- | --- | --- |
| Light Armor Kit | 1 | +8 armor, +1 Stamina permanently on chest, legs, hands or feet |
| Camp Tent | 20 | 5% rested experience for nearby players (needs a campfire) |
| Camp Chair | Skinning 20 | +2% critical strike with spells and attacks (needs a campfire) |
| Light Leather Reagent Bag | 30 | 6-slot reagent bag |
| Light Leather Quiver | 30 | 8-slot quiver, +10% ranged attack speed |
| Small Leather Ammo Pouch | 30 | 8-slot ammo pouch, +10% ranged attack speed |
| Fine Leather Gloves | 50 | Item level 15 gloves, +2 Intellect, +2 Spell Power |
| Field Guide | Skinning 140 | Track Beasts, plus Camp Chair benefits |

## Tasks

- [x] 1. `shared/profession-route.ts`: types, Leatherworking gates, route steps, reagent prices,
      skinning bands, notable crafts, `planLeatherworking(fromSkill, toSkill = 150)`.
      The planner must clip partial bands, scale expected/min/max crafts by the remaining skill span,
      aggregate reagents across steps, expand derived reagents, and return vendor/market copper totals.
- [x] 2. `server/profession-route.test.ts`: cover full route totals, partial route from 23, clipping
      below a band start, aggregation of derived reagents, and that no step leaks below `fromSkill`.
- [x] 3. `src/components/ProfessionPlanner.tsx`: `<details>` accordion with a count badge, a number
      input seeded from the character's Leatherworking tier, the step table, the materials summary
      split by source, the vendor total, tier gates and skinning bands.
- [x] 4. `src/App.tsx`: render the planner inside the Professions block of `Panorama`, seeded with the
      Leatherworking tier level.
- [x] 5. `src/styles.css`: styles consistent with the existing armory (section labels, chips, tables,
      collapsed/expanded states). Mobile-safe.
- [x] 6. `README.md`: one short entry describing the panel and its reference-data caveat.

## Acceptance criteria

- With Leatherworking 23, the panel reports only the 23-150 remainder and the material list reflects
  that remainder, not the full 1-150 route.
- Changing the skill input recomputes steps, materials and gold without a reload.
- Materials are grouped as Farm / Vendor / Market; only priced sources contribute to the gold total.
- Derived reagents never appear as raw materials in the summary.
- Gates show the level requirement, so a level 17 character sees that Expert is blocked until 20.
- No new dependency, no new server route, no network call from the panel.
- `bun run typecheck`, `bun test server` and `bun run build` pass.

## Verification

```
bun run typecheck
bun test server
bun run build
```

## Notes

- This feature was developed in a scratch workspace without Git, so verification evidence replaces
  work-unit commit identity.
- Data provenance: ForeverDB profession guide (build 1.60.1.70938, extracted 2026-11-17) and the
  Forever client static API for unit prices.

## Progress

Status: implemented and verified.

- `shared/profession-route.ts`, `server/profession-route.test.ts`, `src/components/ProfessionPlanner.tsx`,
  `src/App.tsx`, `src/styles.css`, `README.md`.
- Planner is cap-aware: gates are the tiers above the character's current cap, so a character capped at
  75 still sees the Journeyman trainer instead of losing that row exactly when it matters.
- Verified at skill 23: 9 remaining steps, 659 Light Leather, 2g 13s 60c total buy cost, Expert and
  Artisan flagged `needs level 20` / `needs level 35` at character level 17. At skill 150 the panel
  reports `Complete`.
- The planner now renders only when the character has a Leatherworking tier. Characters without the
  profession no longer see an empty plan starting at skill 1.
- Browser check (`.atl/evidence/verify-profession-planner.cjs`): Uzgar (Leatherworking 57/150)
  renders one planner; Brutaltruth Eliezer (Skinning/Herbalism, no Leatherworking) renders none.
  No console errors.
- Checks: `bun run typecheck` pass; `bun test server` 45 pass / 0 fail; `bun run build` pass.

Not verified: mobile layout.
