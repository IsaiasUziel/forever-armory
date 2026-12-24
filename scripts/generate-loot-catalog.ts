import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LOOT_SLOTS, type Dungeon, type LootItem } from '../shared/dungeon-loot';
import {
  addStat,
  RATING_PER_PERCENT,
  SCHOOLS,
  type ItemStats,
  type StatKey,
} from '../shared/item-stats';

const SITE = 'https://wowforever.wclbox.com';
const ITEMS = `${SITE}/api/open/v1/items`;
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
    new RegExp(`^\\+${N} ${stat}$`, 'i'), stat,
  ]),
  ...SCHOOLS.map((school): Rule => [
    new RegExp(`^\\+${N} ${school} Resistance$`, 'i'), `${school}Resistance`,
  ]),
  [new RegExp(`^${N} Armor$`), 'armor'],
  [new RegExp(`^${N} Block$`), 'blockValue'],
  [new RegExp(`^\\(${N} damage per second\\)$`), 'dps'],
];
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

function readTooltip(lines: string[]) {
  const stats: ItemStats = {};
  const effects: string[] = [];
  for (const line of lines) {
    const [, trigger, text] = EFFECT.exec(line) ?? [];
    if (!trigger) apply(PLAIN, line, stats);
    else if (trigger !== 'Equip' || !apply(RULES, text, stats)) effects.push(line);
  }
  return { stats, effects };
}

const { release } = await need<{ release: string }>(`${SITE}/site-version.json`);
const data = `${SITE}/_shuju/${release}/en`;
const { foreverBuild: build } = await need<{ foreverBuild: string }>(`${data}/meta.json`);
const listed = await need<{ d: Record<string, unknown> }>(`${data}/dungeon-loot.json`);
const sources = await need<Record<string, { s: string; d: string }[]>>(`${data}/item-drops.json`);
const names = new Map(Object.values(sources).flat().map(({ s, d }) => [s, d]));

const items: Record<string, LootItem> = {};
const rejected = new Set<number>();
async function keep(id: number): Promise<boolean> {
  if (items[id]) return true;
  if (rejected.has(id)) return false;
  const item = await read<SiteItem>(`${ITEMS}/${id}`);
  if (!item?.slot || !LOOT_SLOTS.has(item.slot) || item.type === 'Cosmetic') {
    rejected.add(id);
    return false;
  }
  const { stats, effects } = readTooltip(item.tooltipEn);
  items[id] = {
    name: item.nameEn,
    quality: QUALITIES[item.quality],
    itemLevel: item.itemLevel,
    requiredLevel: item.requiredLevel,
    slot: item.slot,
    type: item.type,
    icon: item.icon.split('/').at(-1)!,
    stats,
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

const target = join(import.meta.dir, '..', 'shared', 'loot-catalog.json');
await writeFile(
  target,
  `${JSON.stringify({
    source: 'WCLBox WoW Forever Database',
    build,
    generatedAt: new Date().toISOString(),
    dungeons,
    items,
  })}\n`,
);
console.log(
  `Wrote ${target} (Forever ${build}): ${dungeons.length} dungeons, ${Object.keys(items).length} items`,
);
