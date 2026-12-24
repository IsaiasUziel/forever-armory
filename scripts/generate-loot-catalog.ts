import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readClientWeapons } from './client-weapons';
import {
  LOOT_SLOTS,
  type Dungeon,
  type LootDetails,
  type LootItem,
  type LootSet,
} from '../shared/dungeon-loot';
import {
  addStat,
  RATING_PER_PERCENT,
  SCHOOLS,
  type ItemStats,
  type StatKey,
} from '../shared/item-stats';

const SITE = 'https://wowforever.wclbox.com';
const ITEMS = `${SITE}/api/open/v1/items`;
const TABLES = 'https://wago.tools/db2';
const REQUEST_GAP_MS = 125;
const ATTEMPTS = 4;
const QUALITIES: LootItem['quality'][] = [
  'POOR', 'COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY',
];
const UNNAMED_SOURCE = 'Trash mobs';

const DUNGEON_NAMES: Record<string, string> = {
  'the-stockade': 'The Stockade', 'the-drowned-city': 'The Drowned City',
  'dire-maul-east': 'Dire Maul East', 'dire-maul-north': 'Dire Maul North',
  'dire-maul-west': 'Dire Maul West', 'kroldok-stronghold': "Krol'dok Stronghold",
  'alcaz-prison': 'Alcaz Prison', 'blackmaw-hold': 'Blackmaw Hold',
  'shapers-terrace': "Shaper's Terrace", 'stratholme-main-gate': 'Stratholme Main Gate',
  'stratholme-service-gate': 'Stratholme Service Gate',
};
const UNLISTED_LEVELS: Record<string, [number, number]> = {
  'city-of-dalaran': [28, 35], 'the-drowned-city': [35, 40],
};

interface SiteDungeon {
  qianzhi?: { levels?: [number, number] };
  bosses?: { n: string; items: { i: number; d?: string }[] }[];
}

interface SiteItem {
  nameEn: string;
  quality: number;
  itemLevel: number;
  requiredLevel: number;
  slot: string | null;
  type: string;
  classId: number;
  icon: string;
  classes: string[];
  set: { id: number } | null;
  tooltipEn: string[];
}

async function read<T>(url: string, attempt = 1): Promise<T | null> {
  await Bun.sleep(REQUEST_GAP_MS * attempt ** 2);
  const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (response.status === 404) return null;
  if (response.ok) return (await response.json()) as T;
  if (attempt === ATTEMPTS) throw new Error(`${url} -> HTTP ${response.status}`);
  return read(url, attempt + 1);
}

async function need<T>(url: string): Promise<T> {
  const value = await read<T>(url);
  if (value === null) throw new Error(`${url} -> HTTP 404`);
  return value;
}

type Rule = [RegExp, ...StatKey[]];
const N = String.raw`(\d+(?:\.\d+)?)`;
const RULES: Rule[] = [
  [new RegExp(`damage and healing (?:of|from) all spells and magic effects by up to ${N}\\.?$`), 'spellDamage', 'healing'],
  [new RegExp(`healing effect of all spells and magic effects by up to ${N}(?: points)?,? and (?:the )?damage(?: effect)? by up to ${N}(?: points)?\\.?$`), 'healing', 'spellDamage'],
  [new RegExp(`healing effect of spells by up to ${N}\\.?$`), 'healing'],
  [new RegExp(`damage dealt by all spells and magic effects by up to ${N}\\.?$`), 'spellDamage'],
  ...SCHOOLS.map((school): Rule => [
    new RegExp(`damage (?:dealt|caused) by ${school} spells and effects by up to ${N}(?: points)?\\.?$`, 'i'),
    `${school}Damage`,
  ]),
  [new RegExp(`^\\+ ?${N} attack power\\.?$`), 'attackPower'],
  [new RegExp(`chances? of hitting your target by ${N}%\\.?$`), 'hit'],
  [new RegExp(`chance to hit with ranged weapons by ${N}%\\.?$`), 'rangedHit'],
  [new RegExp(`your critical strike chance by ${N}%\\.?$`), 'crit'],
  [new RegExp(`critical strike chance of your spells by ${N}%\\.?$`), 'spellCrit'],
  [new RegExp(`^Regenerates ${N} mana every 5 seconds\\.?$`), 'mana5'],
  [new RegExp(`^Restores ${N} HP every 5 seconds\\.?$`), 'health5'],
  [new RegExp(`magic resistance of your spell target by ${N}\\.?$`), 'spellPiercing'],
  [new RegExp(`your spell target's magic resistance by ${N}\\.?$`), 'spellPiercing'],
  [new RegExp(`^Defense(?: skills?)? increased by ${N} points\\.?$`), 'defense'],
  [new RegExp(`your chance to dodge attacks by ${N}%\\.?$`), 'dodge'],
  [new RegExp(`your chance to parry attacks by ${N}%\\.?$`), 'parry'],
  [new RegExp(`your chance to block attacks with your shield by ${N}%\\.?$`), 'block'],
  [new RegExp(`your shield's block by ${N}\\.?$`), 'blockValue'],
];
const PLAIN: Rule[] = [
  ...(['strength', 'agility', 'stamina', 'intellect', 'spirit'] as const).map((stat): Rule => [
    new RegExp(`^\\+?(-?\\d+) ${stat === 'intellect' ? 'intell(?:ect|igence)' : stat}$`, 'i'), stat,
  ]),
  ...SCHOOLS.map((school): Rule => [
    new RegExp(`^\\+${N} ${school} Resistance$`, 'i'), `${school}Resistance`,
  ]),
  [new RegExp(`^${N} Armor$`), 'armor'],
  [new RegExp(`^${N} Block$`), 'blockValue'],
  [new RegExp(`^Block Value ${N}$`), 'blockValue'],
  [new RegExp(`^\\(${N} damage per second\\)$`), 'dps'],
];
const HIT_CHANCE = /^\[?(?:There is a chance (?:of hitting|to hit)|Chance(?: to hit)?): (.+?)\]?$/;
const EFFECT = /^(Equip|Use|Chance on hit): (.+)$/i;

function apply(rules: Rule[], text: string, stats: ItemStats): boolean {
  for (const [pattern, ...keys] of rules) {
    const match = pattern.exec(text);
    if (!match) continue;
    keys.forEach((key, index) => {
      const ratio = RATING_PER_PERCENT[key as keyof typeof RATING_PER_PERCENT] ?? 1;
      addStat(stats, key, Math.round(Number(match[index + 1] ?? match[1]) * ratio * 10) / 10);
    });
    return true;
  }
  return false;
}

const SINGULAR: Record<string, string> = {
  Maces: 'Mace', Guns: 'Gun', Totems: 'Totem', Idols: 'Idol', 'Fist Weapons': 'Fist Weapon',
};
const DETAILS: [RegExp, (details: LootDetails, match: RegExpExecArray) => void][] = [
  [/^Binds when .+$/, (details, [line]) => { details.binding = line; }],
  [/^Unique.*$/, (details, [line]) => { details.unique = line; }],
  [/^(\d.* damage)\tSpeed (.+)$/i, (details, [, damage, speed]) => {
    details.damage = damage
      .replace('points of ', '')
      .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
    details.speed = `Speed ${speed}`;
  }],
  [/^(?!Requires Level \d+$)(?:Requires|Classes|Races)\b.+$/, (details, [line]) => {
    (details.requirements ??= []).push(line);
  }],
  [/^".+"$/, (details, [line]) => { details.description = line.slice(1, -1); }],
  [/^[^\t]+\t[^\t]+$/, (details, [line]) => { 
    const [slot, subclass] = line.split('\t');
    if (slot !== 'Back') details.subclass = SINGULAR[subclass] ?? subclass;
  }],
];
const SET_TITLE = /^.+ \(0\/\d+\)$/;
const SET_EFFECT = /^\(\d+\) Set: .+$/;
const LEVEL = /^Requires Level \d+$/;
const PRICE = /^Sell Price: /;
const unread = new Set<string>();

function readTooltip(lines: string[], slot: string) {
  const stats: ItemStats = {};
  const effects: string[] = [];
  const setEffects: string[] = [];
  const details: LootDetails = {};
  for (const line of lines) {
    const [, trigger, text] = EFFECT.exec(line) ?? [];
    if (trigger) {
      if (trigger !== 'Equip' || !apply(RULES, text, stats)) effects.push(line);
      continue;
    }
    const [, onHit] = HIT_CHANCE.exec(line) ?? [];
    if (onHit) {
      effects.push(`Chance on hit: ${onHit}`);
      continue;
    }
    if (apply(PLAIN, line, stats)) continue;
    const [pattern, keep] = DETAILS.find(([entry]) => entry.test(line)) ?? [];
    if (pattern && keep) keep(details, pattern.exec(line)!);
    else if (SET_EFFECT.test(line)) setEffects.push(line);
    else if (line !== slot && ![SET_TITLE, LEVEL, PRICE].some((known) => known.test(line)))
      unread.add(line);
  }
  return { stats, effects, details, setEffects };
}

const { release } = await need<{ release: string }>(`${SITE}/site-version.json`);
const data = `${SITE}/_shuju/${release}/en`;
const { foreverBuild: build } = await need<{ foreverBuild: string }>(`${data}/meta.json`);
const listed = await need<{ d: Record<string, unknown> }>(`${data}/dungeon-loot.json`);
const sources = await need<Record<string, { s: string; d: string }[]>>(`${data}/item-drops.json`);
const names = new Map(Object.values(sources).flat().map(({ s, d }) => [s, d]));

const { weapons } = await readClientWeapons();
const items: Record<string, LootItem> = {};
const rejected = new Set<number>();
const setTexts = new Map<number, string[]>();
async function keep(id: number): Promise<boolean> {
  if (items[id]) return true;
  if (rejected.has(id)) return false;
  const item = await read<SiteItem>(`${ITEMS}/${id}`);
  if (!item?.slot || !LOOT_SLOTS.has(item.slot) || item.type === 'Cosmetic') {
    rejected.add(id);
    return false;
  }
  const { stats, effects, details, setEffects } = readTooltip(item.tooltipEn, item.slot);
  const weapon = weapons.get(id);
  if (weapon) {
    stats.dps = weapon.dps;
    details.damage = weapon.damage;
    if (weapon.spellDamage) stats.spellDamage = weapon.spellDamage;
    if (weapon.healing) stats.healing = weapon.healing;
  }
  if (item.set) setTexts.set(item.set.id, setEffects);
  items[id] = {
    name: item.nameEn,
    quality: QUALITIES[item.quality],
    itemLevel: item.itemLevel,
    requiredLevel: item.requiredLevel,
    slot: item.slot,
    type: item.type,
    icon: item.icon.split('/').at(-1)!,
    stats,
    details,
    ...(item.set ? { set: item.set.id } : {}),
    ...(effects.length ? { effects } : {}),
    ...(item.classes.length ? { classes: item.classes } : {}),
  };
  return true;
}

const dungeons: Dungeon[] = [];
for (const id of Object.keys(listed.d)) {
  const { qianzhi, bosses = [] } = await need<SiteDungeon>(`${data}/dungeons/${id}.json`);
  const name = DUNGEON_NAMES[id] ?? names.get(id);
  const levels = qianzhi?.levels ?? UNLISTED_LEVELS[id];
  if (!name || !levels) throw new Error(`${id} has no name or level range`);
  const drops: Dungeon['drops'] = [];
  for (const { n: boss, items: loot } of bosses)
    for (const { i: item, d: chance } of loot)
      if (await keep(item))
        drops.push({
          item,
          boss: boss === UNNAMED_SOURCE ? null : boss,
          ...(chance ? { chance } : {}),
        });
  dungeons.push({ id, name, levels, drops });
}
dungeons.sort((a, b) => a.levels[0] - b.levels[0] || a.levels[1] - b.levels[1]);

const sets: Record<string, LootSet> = {};
const setRows = await (await fetch(`${TABLES}/ItemSet/csv?version=${build}`)).text();
for (const row of setRows.trim().split(/\r?\n/).slice(1)) {
  const [, id, name, rest] = /^(\d+),(?:"([^"]*)"|[^,]*),(.+)$/.exec(row) ?? [];
  const effects = setTexts.get(Number(id));
  if (!effects) continue;
  if (!name) throw new Error(`Set ${id} has no readable name: ${row}`);
  const pieces: LootSet['pieces'] = [];
  for (const piece of rest.split(',').slice(3).map(Number).filter(Boolean)) {
    const found = items[piece]?.name ?? (await read<SiteItem>(`${ITEMS}/${piece}`))?.nameEn;
    if (found) pieces.push({ id: piece, name: found });
  }
  sets[id] = { name, pieces, effects };
}
for (const id of setTexts.keys()) if (!sets[id]) throw new Error(`Set ${id} is not in the client`);

const target = join(import.meta.dir, '..', 'shared', 'loot-catalog.json');
await writeFile(
  target,
  `${JSON.stringify({
    source: 'WCLBox WoW Forever Database; weapon damage and spell power from wowsims/forever (MIT)',
    build,
    generatedAt: new Date().toISOString(),
    dungeons,
    items,
    sets,
  })}\n`,
);
console.log(
  `Wrote ${target} (Forever ${build}): ${dungeons.length} dungeons, ${Object.keys(items).length} items, ${setTexts.size} sets`,
);
if (unread.size) console.warn(`Tooltip lines left out:\n${[...unread].join('\n')}`);
