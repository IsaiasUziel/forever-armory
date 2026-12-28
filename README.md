# Forever Armory

A WoW: Forever character companion, live at **https://forever-armory.vercel.app**: look up a public character, inspect equipment and attributes, load an experimental interactive model, and request a progression plan through TanStack AI and OpenRouter.

## Run locally

Requires Bun 1.4.3+. Bun manages dependencies, runs the API and tests, and executes Vite. Type checking uses `tsrs`.

```sh
bun install --frozen-lockfile
cp .env.example .env
bun run dev
```

Open **http://127.0.0.1:5173**. The app starts empty: it needs a character lookup, which in turn needs Blizzard credentials on the server. Recent lookups are remembered in your browser so you can reload a character with one click.

For live lookup, set `BLIZZARD_CLIENT_ID` and `BLIZZARD_CLIENT_SECRET` in `.env`. Create an application at the [Battle.net developer portal](https://develop.battle.net/access/clients). For live plans, also set `OPENROUTER_API_KEY`; without `OPENROUTER_MODEL` the server uses the free models in `server/ai-models.ts`, one after another, and never falls back to a paid one. Free models allow 50 requests a day per OpenRouter account. Restart the app after editing `.env`.

The most searched list, stored plans and accounts need Convex. Without it the armory works the same, with an empty list, plans kept for 30 minutes and no sign-in. To use it, run `bunx convex dev --once`, which creates a dev deployment and writes `CONVEX_DEPLOYMENT` and `VITE_CONVEX_URL` to `.env.local`. The first run stops until the deployment has `AUTH_DISCORD_CLIENT_ID` and `AUTH_DISCORD_CLIENT_SECRET`, from an application in the [Discord developer portal](https://discord.com/developers/applications) with `<deployment>.convex.site/oauth/discord/callback` as a redirect; set them with `bunx convex env set`, and `SITE_ORIGIN` to the address you open the app at. Run it again afterwards. Then add `CONVEX_URL` (the deployment's `.convex.cloud` address) and a random `ARMORY_SERVER_SECRET` to `.env.local`, and set the same secret on the deployment with `bunx convex env set ARMORY_SERVER_SECRET <secret>`.

1. Enter its region, first name, and surname, or pick a recent or most searched character. Every character and tab has its own address, such as `/us/name-surname/guide`.
2. **Character**: the official render over the leading talent tree's art, gear with the game's empty-slot icons, attributes, a specialization summary, and an optional 3D view that loads only on request. In 3D, drag to rotate, right-drag (or Ctrl/Shift-drag, or two fingers) to move, and scroll or pinch to zoom towards the pointer; **Focus on the face** frames the head.
3. **Talents**: the class's three trees as laid out in game, with the character's ranks, prerequisite arrows, and, when points are unspent, the talents that can take one now. Hover or tap a talent for its current and next rank. **Plan** switches the trees to a plan: each talent you choose takes the next free level, and a list under the trees shows what to take at every level up to 60. Its arrows move a point to an earlier or later level. The plan starts from the current talents, or from level 10 to prepare a reset. While it has points left, **Character** shows the next one, and **Guide** lists the next six and names, in its talents step, the ones to take now.
4. **Guide**: choose a goal (raids replace leveling at 60) and **Build my plan**. **Refine my plan** is optional: a question, current zone, gold, and the spell ranks you have learned, grouped as Core, Situational, and Can wait. The plan follows the playstyle chosen here or in **Dungeons**, except for PvP, or else the leading talent branch; without either, no build guidance is shown. Plans are saved in the browser with their ticked steps. **Coming up** lists core ranks that unlock in the next six levels. At level 60, **Level 60 preparation** shows open raids, the Onyxia attunement, gear to prepare, PvP rank and reputations.
5. **Professions** and **Quests**: skills, recipes, the Leatherworking route, and the active log grouped by zone.

The **Dungeons** tab shows, for the chosen dungeon and playstyle, the loot the character can use, with its stats, compared with the piece worn in that slot or marked as filling an empty one. Tick **Collected** on a piece you already have: it leaves the suggestions, pieces it beats are no longer recommended, and the next plan skips it.

The interface and the plans are available in English and Spanish. In-game names stay in English because Blizzard data, the spell catalog, and the policies all match on it.

Credentials stay on the Bun server. Bun loads `.env` automatically. Live guides send the fetched character data and the context you enter to the configured OpenRouter model. With Convex configured, the server stores:
- the public profile line of each character it finds (name, region, level, class, race, faction, avatar) and how many people searched for it;
- for each search, a salted hash of the visitor, character, and day, so a visitor counts once a day; these are deleted after two days;
- generated plans for 30 days, under a hash of the full request, to answer an identical request without a new model call;
- for each account, the Discord ID and name, the saved characters and the talent plans, until the player deletes the account. The email Discord shares at sign-in is not kept;
- daily totals of how often a plan failed or the server had to correct the model, by model, goal, and whether the character is level 60. They hold no character, visitor, or text, and are deleted after 180 days.

The list on the landing page comes through the CDN and can trail by up to a minute; whoever just searched sees the live list. Only the server can write the list, plans and totals, with a shared secret; the browser talks to Convex only for the account, where each player reaches just their own data. Made-up names never reach the list because a character must first be found on Blizzard. Saved characters and talent plans live in the browser's `localStorage` and, after signing in with Discord, also in the account, which keeps every device up to date. If two devices have different talent plans for one character, the player chooses which to keep. Recent searches, spell selections, collected loot, guide plans, and the language still live only in the browser. It supports public character lookup; Battle.net account sign-in and listing your account's characters are not implemented.

## Mac app

A small Mac window for the live site, to keep the plan next to the game. Building it needs macOS 14+, [Rust](https://rustup.rs), and Xcode's command line tools:

```sh
companion/build.sh
```

Open `companion/dist/Forever Armory.app`, or drag it to Applications first. **Window > Always on Top** keeps it above the game, and Control-Option-Command-A shows or hides it from any app. Sign in with Discord inside it to get your characters and talent plans. The app is not notarized, so a copy sent to another Mac must be allowed once in System Settings > Privacy & Security.

## What is real, and what needs validation

| Feature | Behavior |
| --- | --- |
| Character lookup | Server uses OAuth client credentials and realmless `/profile/wow/character/{name}-{surname}` with `profile-forever-{region}`. Live operation requires your Blizzard credentials. |
| Equipment and attributes | Read from Blizzard. Partial endpoint failures are disclosed, and an answer cut short by a Blizzard outage says so and is never cached; missing live data is never filled with invented values. Each piece carries the in-game tooltip from `/equipment`: binding, slot and type, armor or weapon damage, stats (equip bonuses in green), enchantments, durability, requirements, on-use and on-hit effects, set pieces and bonuses, and sell price. Pointers that hover show it beside the piece; touch and keyboard open it as a card. Forever caster weapons deal less damage and carry spell damage and healing that the API does not list; the server adds the missing part from `shared/weapon-power.json`, and the tooltip says so. Tooltip fields Blizzard reshapes are dropped instead of failing the equipment. The guide receives stats and enchantments only. |
| Professions | Read from `/professions`: primary and secondary professions (cooking, fishing, first aid) with skill level, cap, and known recipes, plus each profession's icon from `/data/wow/media/profession/{id}`. Recipe icons come from `/data/wow/media/recipe/{id}` through `/api/recipe-icons`, only when a recipe list is opened, at most 80 per call, and are cached as static data. |
| Profession planner | When the character has Leatherworking, the Professions tab adds a Leatherworking skill-up plan: the remaining route from the character's current skill, Farm/Vendor/Market material totals, tier gates, skinning bands and notable crafts. The route data ends at skill 150, and the panel says so for characters past it. Characters without Leatherworking do not see the panel, Skinning bands need Skinning, and trainers appear only for their faction (currently Alliance). Route, craft counts, trainer locations and prices are static reference data, not a live auction house or trainer feed. |
| Talents | Includes all branches of the explicitly active `/specializations` group; inactive layouts are excluded. The primary branch is inferred from the most spent points. Available points are estimated as `max(0, level - 9)`, with unspent points derived by subtracting all active branches. A missing active group or spending above that budget leaves the balance unknown. Bonus points and profile delays may affect the estimate. Each talent rank is completed with `/data/wow/talent/{id}` when available. The API does not provide the historical allocation order. |
| Quest log | Active quests from `/quests`, with zone, text, and rewards from `/data/wow/quest/{id}` when available. Each quest links to its page on WCLBox, a community reference for Forever. Completed quests are read only at level 60, to place the character in the Onyxia attunement chain; the list itself is not kept. |
| Link previews | Crawlers such as Discord get a head-only page with the character's name, level, and avatar from two profile calls. The user-agent list lives in `vercel.json` and `server/link-preview.ts`. |
| Talent trees | `/data/wow/talent-tree/index` names the class tree; each `/data/wow/talent-tree/{class}/playable-specialization/{spec}` supplies rows, columns, every rank's tooltip, and prerequisites, and `/data/wow/media/spell/{id}` the icon. Columns count across the whole class (trees start at 1, 7 and 14) and are rebased to 1–4; a few retired or duplicate talents parked far off the grid are dropped. Points per row follow the Classic five-point gate, which is assumed rather than published. Responses are static per patch and cached for a day. |
| Talent plans | Built on the talent trees above; no other source is used (`src/lib/talent-plan.ts`). The first point is at level 10 and each level gives one, up to 51. Every point must be legal at its own level: five points in the tree per earlier row, and prerequisites at maximum rank. A point that a later one needs cannot be removed first, and a point only moves to a level where the game allows it. Because the API does not return the allocation order, talents the character already has count as spent without a level. When the profile changes, planned points already learned are marked, and the rest take the next free levels. If the talents no longer match, the plan stays as saved until the player updates it, and Character and Guide say so instead of naming a talent. Plans are saved per character in `localStorage` (`forever-armory.talent-plans.v1`) and in the account. |
| Game art | Tree backgrounds and empty-slot icons come from Wowhead's image CDN through `/api/game-art/…`, which accepts only the known files, so browsers never contact that host. The art belongs to Blizzard Entertainment. |
| Official appearance | `character-media` supplies a static image, not an interactive 3D model. The image is scaled and cropped in the UI so the character fills the panel instead of shrinking to fit. Blizzard uses one camera for every race, so the browser reads the render's opaque rows and shrinks tall races (Tauren, Troll) until the head clears the panel; short races keep the default scale. Missing media preserves the rest of the profile. |
| Interactive 3D | Experimental `wow-model-viewer` loaded only on request. Customization is mapped by appearance **choice ID** against the viewer's own race/gender table, so eye color, beard, mustache, eyebrows and hair match the game. Equipment uses display IDs validated against the viewer's model catalog, and the camera framing reserves margin so long robes and boots stay clear of the controls. Forever fidelity is still an approximation. |
| Model identifiers | The equipped appearance supplies the display ID. The server checks the viewer's model catalog for that ID in the item's viewer slot (robes render from slot 20, not the chest slot). When the ID is absent, it walks the item's other Forever appearances and icon-verified retail appearances and keeps the first display ID the viewer can render. No item ID or lookalike model is substituted. Items with no renderable model are left out of the 3D scene and named in the panel disclaimer (for example the Forever-only Flamescarred Spellbook). Forever-only items may still be missing, and the viewer catalog can lag the game. |
| Recent searches | Stored in `localStorage` (`forever-armory.recent.v1`), eight entries, deduplicated by region plus name. The most recent one loads automatically. |
| Spell ranks | A static WCLBox Forever spellbook covers all nine classes, levels 1–60, filtered by race. Training policies cover all 27 talent branches and distinguish solo leveling, dungeons, and PvP: core tools get suggested ranks, situational abilities stay manual, and off-role spells can wait. Racial spells apply only to races that have them. Rank 1 resurrection is suggested for group utility rather than its maximum rank. The playstyle chosen in **Guide** or **Dungeons** picks the branch, except for PvP; without that choice the leading branch does, and characters with no points or tied branches get no build guidance. The policies are heuristics from the usual role of each branch and the Forever spell list; only Holy Paladin was reviewed with a player. Suggestions are **Assumed**; clicking a rank marks it **Player-reported**, and a second click clears it. Manual ranks are preserved, including lower ranks and choices in other branches. Changing goals removes irrelevant assumptions without deleting reported spells. Choices and provenance persist in `localStorage` (`forever-armory.spells.v1`). The server validates the same policy before sending assumptions separately from reported knowledge. |
| Spell tooltips | Each rank carries its own reference description, mana/resource cost, range, cast time, and cooldown when supplied by WCLBox. Hovering or focusing a rank shows that rank; the icon shows the selected rank or highest level-eligible reference. Tapping also opens the details. Escape dismisses them, and above-level ranks remain inspectable without being selectable. Tooltips use plain React text, never external HTML. Missing descriptions are disclosed. These are community reference values, not calculated with the character's gear and talents; mana cost is not the price to train. Regenerate with `bun run catalog:spells`; viewing tooltips makes no external requests. |
| AI plan | Real server-side `chat()` from `@tanstack/ai` with `createOpenRouterText()` and validated Zod structured output. There is no live web retrieval or simulation. |
| Training advice | The API exposes no spellbook. Only explicitly confirmed ranks are player-reported; suggestions do not prove a spell is learned, unlearned, trainable, or quest-unlocked. The guide receives the full active build, current goal, and training priorities as reference heuristics. Priorities are not a price-aware optimizer: trainer prices, prerequisites, and learned ranks still need confirmation. Spellbook tabs do not restrict which abilities a build should learn. Trainers come from Warcraft Tavern's list for Forever (`shared/trainers.ts`), filtered by class and faction, with the home city first. It includes the new pairs, such as Dwarf Shaman or Undead Paladin. NPC names outside that list are removed from plans unless the player supplied them. |
| Level 60 | Raids, resets, the Onyxia chain and PvP rewards come from Blizzard's Forever articles, kept by hand in `shared/endgame.ts` with the date they were checked (`ENDGAME_CHECKED_AT`). Personal progress comes from `/reputations`, `/pvp-summary` and `/quests/completed`, requested only at the cap; anything Blizzard does not return is shown as unknown. Blizzard's raid and dungeon encounter endpoints returned nothing for Forever in December 2026, so boss kills are not shown. |
| Dungeon loot | The Forever drop list of each dungeon comes from [wowsims/forever](https://github.com/wowsims/forever) (MIT) and the item details from WCLBox (`shared/loot-catalog.json`). Forever drop chances are not known, so none are shown. The source does not say the wing of some trash drops in Scarlet Monastery, Dire Maul, Stratholme and Blackrock Spire; `bun run catalog:loot` lists them and leaves them out. `shared/dungeon-loot.ts` keeps the pieces the class can use and compares them with the equipped ones by the approximate stat weights of each playstyle (`shared/playstyles.ts`); those of Enhancement, Retribution, warrior tanks, bears and priest healers, and the weapon damage of druid forms, follow the presets of wowsims/forever. It has no weights for paladin tanks or for paladin, shaman and druid healers, so those start from the warrior and priest ones and follow the stat order of the Method guides for Forever. Warrior and paladin tanks are never told to take a two-hander. Stats stop counting in full at the caps wowsims/forever uses against raid bosses (`shared/stat-caps.ts`): 8% hit for attacks (up to 27% at a reduced weight with two weapons) and 17% for spells, matching the Method guide, and 140 Defense above the level's base, where bosses can no longer crit. The rest of the worn gear and the hit and Defense talents are counted first; enchantments, set bonuses and weapon skill are not. The playstyle starts from the leading talent branch and the player's choice is saved in the browser. Drops and worn pieces open the same item card as the armory; set names and members come from the client's `ItemSet` table on Wago Tools. The card leaves out the sell price, and weapon damage and spell power come from the game data that wowsims/forever reads, because WCLBox still has the Classic values. A piece counts as better only with at least 10% more value; special effects, enchantments and set bonuses are not scored. The rewards of dungeon quests are rated the same way in the dungeon sheet, but do not count for how long a piece lasts. Blizzard exposes only equipped gear, so collected pieces are the ones the player ticks, saved per character in `localStorage` (`forever-armory.collected.v1`) and sent with a plan request; drops are then also compared with the best outfit those pieces allow. |
| Computed plan steps | The app works out part of every plan (`shared/computed-steps.ts`); the model only orders and explains those steps, and steps it skips are added. At 60: free talent points, gear, the dungeon with the most upgrades, attunement, and first raid. Below 60: free talent points, the main spell ranks to check at the trainer (from the spell reference, minus ranks the player confirmed), the gear furthest behind (item level suited to a character 10 or more levels lower, plus empty slots once pieces for them are common) with the known armor recipes that beat it by 5 item levels, and, when leveling, the zone and the dungeon where the active quests give the most experience (the dungeon also for the dungeons goal). Blizzard's quest data as read here has no quest level, so level and place come from the quest reference: quests that are grey or five or more levels above the character do not count, experience drops for quests more than five levels below by the amounts Forever players measured, and elite and grey quests in the chosen place are named but not added up. For every goal but PvP, the dungeon at the character's level whose loot improves the most slots (at least two) is a step, with the best drop per slot for the chosen playstyle or the one given by a clear talent lead; dungeons inside a capital of the other faction are left out, and loot of the quest dungeon is added to the quest step. Quest rewards from the dungeon sheet that improve a slot are added to the step of their dungeon (`shared/dungeon-rewards.ts`): only quests in the log or ready to pick up, and one piece per choice. When no step has any, the dungeon at the character's level with the most useful rewards becomes its own step. When every talent point is spent and the player asks no question, talent advice from the model is dropped. A tip whose title names the dungeon of a step is dropped as a repetition, except for errands such as another quest there. Unless the player asks a question, a model reason that names two or more of the pieces, slots, spells or quests its step already lists gives way to the app's own reason, and a tip about quests in another zone is dropped when it claims to come first or placed after the chosen zone otherwise (`server/plan-review.ts`). |
| Evidence | Advice that Blizzard or the profile does not back is labeled as something to check in game. Links are contextual reference metadata, not claims of retrieved proof. Unknown model-generated source IDs are removed. |

The [linked community investigation](https://us.forums.blizzard.com/en/blizzard/t/wow-forever-api-what-works-so-far-plus-a-ts-client/60334) and [its TypeScript client](https://github.com/Pinta365/blizzard_api) describe this still-undocumented API. Community testing reports profiles from level 10 after logout and delayed media generation. Treat these as observations, not Blizzard guarantees.

The viewer loads third-party jQuery and a pinned `wow-model-viewer@1.5.3` module, under a Content-Security-Policy with an integrity hash on jQuery. A fixed-host relay under `/api/viewer-assets/` supplies public model assets because the CDN does not accept local browser origins. The server also queries Wowhead's public model metadata (`wow.zamimg.com/modelviewer/live/`) to verify display IDs; those answers are cached with a bounded cache. The relay rejects arbitrary URLs and traversal, forwards no credentials, limits asset sizes, and streams files so large textures fit Vercel's response limits. External availability and asset compatibility remain dependencies. Assets belong to their respective owners; review provider terms before wider distribution. The package declares an old Node engine range; its renderer executes in the browser.

For dependable advice about exactly **what to train, where, and at what price**, trainer locations, training costs, and a spellbook export remain missing. The spell reference is a community catalog: it lists class abilities and ranks per class, not the character's learned ranks, and it excludes talent abilities. Some class abilities are quest-granted rather than trained, so confirm how each spell is learned in game. Talents and profession recipes are already covered by the profile API. This is separate from rendering the armory.

## Checks and production build

```sh
bun run typecheck
bun run test
bun run build
bun run start
```

GitHub Actions runs the type check, the tests and the build on every pull request and on `main`.

`bun.lock` is the dependency lockfile. Use `bun install --frozen-lockfile` for reproducible installs. The `tsrs` version is pinned because it is currently a beta.

`bun run catalog:spells` regenerates `shared/spell-catalog.json` from the current WCLBox Forever spellbook (all nine classes, levels 1–60). The generated file is committed so the app and tests work offline. WCLBox's English spell names are machine-translated for a few entries; the generator corrects those against Wowhead Classic tooltips and Blizzard's Forever static spell data.

`bun run catalog:gear` regenerates `shared/gear-catalog.json`: item levels from WCLBox's open item API, because Blizzard's Forever equipment has none, and the armor each profession recipe makes, from the game client tables on Wago Tools. It reads each crafted piece separately to respect the API's rate limit, so it takes about 15 minutes.

`bun run catalog:quests` regenerates `shared/quest-catalog.json` from the WCLBox Forever quest database: level, experience, whether it needs a group, and the place where the work happens, which is not always the zone of the quest log. It reads each quest separately, so it takes about 30 minutes.

`bun run catalog:loot` regenerates `shared/loot-catalog.json` from the drop lists, weapon damage and spell power of wowsims/forever, the WCLBox item API and the item sets of the game client. It reads each item separately, so it takes about 15 minutes.

`bun run catalog:dungeons` regenerates `shared/dungeon-catalog.json`: the bosses, entrance, quests and quest rewards of each dungeon sheet, from the WCLBox dungeon pages and item API plus the encounter names of the game client. Run it after the loot and quest catalogs, because it reads both.

`bun run catalog:weapons` regenerates `shared/weapon-power.json`: the spell damage and healing of caster weapons, which Forever trades for weapon damage and Blizzard's API leaves out.

The production server serves `dist/` and the API at **http://127.0.0.1:3001**. Both servers bind to loopback. If changing `PORT`, also update the development proxy target in `vite.config.ts`.

## Deployment

Vercel serves `dist/` from its CDN and runs `api/index.ts` (the same Express app) as one Bun function. Settings live in `vercel.json`; `BLIZZARD_CLIENT_ID`, `BLIZZARD_CLIENT_SECRET`, and `OPENROUTER_API_KEY` are sensitive production variables, as are `CONVEX_URL` and `ARMORY_SERVER_SECRET` when Convex is used. Production builds (`build:vercel`) also push the functions in `convex/` to the production Convex deployment, using a deploy key in `CONVEX_DEPLOY_KEY`; they fail if the deployment lacks the two Discord variables. `vercel.json` names the Convex deployment the browser may connect to. Previews have no Convex variables, so they run without the list, stored plans or accounts. Deploy with `vercel deploy --prod`. `includeFiles` ships `@openrouter/sdk` explicitly because Vercel's file tracing misses its subpath imports.

Traffic limits, from the outside in:

| Layer | Limit |
| --- | --- |
| Vercel WAF, all `/api/*` | 300 requests per minute per IP. Configured in the project firewall, not in this repo. |
| CDN cache | Characters and the most searched list 60 s, spells and viewer assets 1 day, status 5 min. Hits never reach the function. |
| Character lookup | 20 per minute and 200 per hour per client; 600 per hour for everyone |
| AI plans | 4 per 10 minutes and 15 per day per client, counting only plans that were delivered; 20 model calls per day per client, failed ones included; 150 model calls per day for everyone (`GUIDE_DAILY_LIMIT`); 2 at a time per instance. Each request also counts as a character lookup |
| Recipe icons | 30 per minute and 40 per hour per client; 120 per hour for everyone, at most 80 Blizzard calls each |
| Spells, status, most searched | 60 per minute per client |
| Counting a search | 20 per minute per client; once per character a day |
| Viewer assets | 600 per minute per client |
| Link previews | 30 per minute per client |

Identical plan requests are reused for 30 minutes (30 days with Convex) and do not spend any plan allowance. Function-level counters combine an exact in-process count with Vercel Runtime Cache, which has no atomic increment and can evict entries: treat them as strong best effort, and keep a credit limit on the OpenRouter key as the hard spending cap. Client addresses are stored only as salted hashes, with IPv6 grouped by /64.

To compare plan quality by model, run `bunx convex run guideStats:summary '{"days":30}' --prod`. `stepsSkipped` against `stepsExpected` shows how often the model ignored a step the app worked out; `actionsDropped` counts its own versions of those steps. Reused plans are not counted again.

## Tests

Tests cover Forever paths/namespaces, OAuth refresh/cache, partial endpoint failures, appearance conversion, profession and talent normalization, input validation, credential-free failure behavior, output validation, and relay path restrictions. Mocked API responses do not prove live Blizzard/OpenRouter compatibility; validate those with your credentials.

## Source layout

- `src/App.tsx`, `src/components/`: routing, lookup, and one component per tab.
- `src/lib/`: API requests, browser storage, hooks.
- `src/locales/`, `src/i18n.tsx`: English and Spanish text. `shared/training-policies.es.ts` translates the policy reasons.
- `public/viewer.html`: external 3D renderer isolated in a removable iframe.
- `server/blizzard.ts`: OAuth, cached API reads, character and spell-catalog normalization.
- `server/guide.ts`: grounded prompt, TanStack AI/OpenRouter, output validation.
- `server/app.ts`: API routes, request limits, errors, production files.
- `server/rate-limit.ts`, `server/shared-store.ts`: rate limiter and its Vercel Runtime Cache store.
- `server/persistence.ts`, `convex/`: lasting storage for the most searched list and plans, which only the server calls, and for accounts (`convex/auth.ts`, `convex/users.ts`, `convex/saves.ts`), which the browser calls.
- `src/lib/account-sync.ts`: decides what each device sends to and takes from the account.
- `companion/`: the Mac app, a Rust window around the system web view. It adds nothing to the web build.
- `api/index.ts`, `vercel.json`: Vercel entrypoint, routing, and security headers.
- `shared/`: client/server contracts, displayed reference sources, and the generated spell, gear, quest, and loot catalogs.
- `shared/endgame.ts`: level 60 reference and progress rules.
- `shared/training-policies.ts`, `shared/trainers.ts`: per-branch priorities and trainer references, as data.
