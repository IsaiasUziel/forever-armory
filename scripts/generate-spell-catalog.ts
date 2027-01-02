import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { CatalogSpellRank } from '../shared/types';
import { readTable } from './client-tables';
import { spellBooks } from './spell-books';

const SITE = 'https://wowforever.wclbox.com';
const CLASSES = [
  'druid',
  'hunter',
  'mage',
  'paladin',
  'priest',
  'rogue',
  'shaman',
  'warlock',
  'warrior',
] as const;

type ClassKey = (typeof CLASSES)[number];

const TAB_LABELS: Record<string, string> = {
  balance: 'Balance',
  'feral-combat': 'Feral Combat',
  restoration: 'Restoration',
  'beast-mastery': 'Beast Mastery',
  marksmanship: 'Marksmanship',
  survival: 'Survival',
  'beast-training': 'Beast Training',
  arcane: 'Arcane',
  fire: 'Fire',
  frost: 'Frost',
  comprehension: 'Comprehension',
  holy: 'Holy',
  protection: 'Protection',
  retribution: 'Retribution',
  discipline: 'Discipline',
  'shadow-magic': 'Shadow',
  assassination: 'Assassination',
  combat: 'Combat',
  subtlety: 'Subtlety',
  lockpicking: 'Lockpicking',
  poisons: 'Poisons',
  'elemental-combat': 'Elemental',
  enhancement: 'Enhancement',
  affliction: 'Affliction',
  demonology: 'Demonology',
  destruction: 'Destruction',
  arms: 'Arms',
  fury: 'Fury',
  utility: 'Utility',
};

const NAME_OVERRIDES: Record<string, string> = {
  'paladin-judgement': 'Judgement',
  'druid-innervate': 'Innervate',
  'hunter-track-undead': 'Track Undead',
  'hunter-track-elementals': 'Track Elementals',
  'hunter-track-demons': 'Track Demons',
  'hunter-track-giants': 'Track Giants',
  'hunter-track-dragonkin': 'Track Dragonkin',
  'mage-mage-armor': 'Mage Armor',
  'mage-study': 'Study',
  'priest-chastise': 'Chastise',
  'rogue-evasion': 'Evasion',
  'rogue-stealth': 'Stealth',
  'rogue-pick-pocket': 'Pick Pocket',
  'rogue-pick-lock': 'Pick Lock',
  'rogue-poisons': 'Poisons',
  'shaman-reincarnation': 'Reincarnation',
  'warlock-portal-of-summoning': 'Portal of Summoning',
  'warrior-rend': 'Rend',
  'warrior-bloodrage': 'Bloodrage',
  'warrior-revenge': 'Revenge',
  'warrior-shield-block': 'Shield Block',
};

const RACE_OVERRIDES: Record<string, string[]> = {
  'priest-fear-ward': ['Dwarf'],
  'priest-devouring-plague': ['Undead'],
};

const EXCLUDED_TABS = new Set(['mounts']);

const EXCLUDED_STATUSES = new Set(['talent']);

type RawRank = {
  rank?: number | null;
  forever?: {
    spell_id?: number | null;
    level?: number | null;
    text?: string | null;
    cost?: string | null;
    range?: string | null;
    cast?: string | null;
    cooldown?: string | null;
  } | null;
};

type RawSpell = {
  id: string;
  name: string;
  icon?: string | null;
  status?: string | null;
  races?: string[] | null;
  ranks?: RawRank[] | null;
};

type RawTab = {
  name: string;
  slug: string;
  spells?: RawSpell[] | null;
};

type RawSpellbook = {
  tabs?: RawTab[] | null;
};

type GeneratedTab = { id: string; label: string };

type GeneratedSpell = {
  key: string;
  name: string;
  category: string;
  icon?: string;
  races?: string[];
  ranks: CatalogSpellRank[];
};

type GeneratedClass = {
  name: string;
  tabs: GeneratedTab[];
  spells: GeneratedSpell[];
};

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`);
  return (await response.json()) as T;
}

function transformClass(
  key: ClassKey,
  raw: RawSpellbook,
  books: ReadonlyMap<number, string>,
): GeneratedClass {
  const tabs: GeneratedTab[] = [];
  const spells: GeneratedSpell[] = [];
  const seen = new Set<string>();

  for (const tab of raw.tabs ?? []) {
    if (EXCLUDED_TABS.has(tab.slug)) continue;

    const tabSpells: GeneratedSpell[] = [];
    for (const spell of tab.spells ?? []) {
      if (EXCLUDED_STATUSES.has(spell.status ?? '')) continue;
      if (seen.has(spell.id)) continue;

      const ranks = (spell.ranks ?? [])
        .map((rank) => ({
          level: rank.forever?.level,
          spellId: rank.forever?.spell_id,
          description: rank.forever?.text ?? undefined,
          cost: rank.forever?.cost ?? undefined,
          range: rank.forever?.range ?? undefined,
          castTime: rank.forever?.cast ?? undefined,
          cooldown: rank.forever?.cooldown ?? undefined,
        }))
        .filter(
          (rank): rank is Omit<CatalogSpellRank, 'rank'> =>
            typeof rank.level === 'number' && typeof rank.spellId === 'number',
        )
        .map((rank, index) => {
          const book = books.get(rank.spellId);
          return { rank: index + 1, ...rank, ...(book ? { book } : {}) };
        });

      if (!ranks.length) continue;

      const icon = spell.icon
        ? `https://render.worldofwarcraft.com/us/icons/56/${spell.icon}.jpg`
        : undefined;
      const races = RACE_OVERRIDES[spell.id] ?? spell.races;

      tabSpells.push({
        key: spell.id,
        name: NAME_OVERRIDES[spell.id] ?? spell.name,
        category: tab.slug,
        ...(icon ? { icon } : {}),
        ...(races?.length ? { races } : {}),
        ranks,
      });
      seen.add(spell.id);
    }

    if (!tabSpells.length) continue;
    tabs.push({ id: tab.slug, label: TAB_LABELS[tab.slug] ?? tab.name });
    spells.push(...tabSpells);
  }

  return {
    name: key[0].toUpperCase() + key.slice(1),
    tabs,
    spells,
  };
}

function addPaladinManualSpells(classes: Record<string, GeneratedClass>) {
  const paladin = classes.paladin;
  if (!paladin) return;
  if (paladin.spells.some((spell) => spell.key === 'voice-of-truth')) return;

  if (!paladin.tabs.some((tab) => tab.id === 'utility')) {
    paladin.tabs.push({ id: 'utility', label: 'Utility' });
  }
  paladin.spells.push({
    key: 'voice-of-truth',
    name: 'Voice of Truth',
    category: 'utility',
    icon: 'https://render.worldofwarcraft.com/us/icons/56/134229.jpg',
    ranks: [{ rank: 1, level: 20, spellId: 1310897 }],
  });
}

const version = await fetchJson<{ release?: string }>(
  `${SITE}/site-version.json`,
);
if (!version.release) throw new Error('WCLBox did not return a release id');
const meta = await fetchJson<{ foreverBuild?: string }>(
  `${SITE}/_shuju/${version.release}/en/meta.json`,
);

if (!meta.foreverBuild) throw new Error('WCLBox did not return a build');
const build = meta.foreverBuild;
const books = spellBooks(
  ...(await Promise.all([
    readTable('ItemSparse', build),
    readTable('ItemEffect', build),
    readTable('ItemXItemEffect', build),
    readTable('SpellEffect', build),
  ])),
);

const classes: Record<string, GeneratedClass> = {};
for (const key of CLASSES) {
  const raw = await fetchJson<RawSpellbook>(
    `${SITE}/_shuju/${version.release}/en/spellbook/${key}.json`,
  );
  classes[key] = transformClass(key, raw, books);
}
addPaladinManualSpells(classes);

const output = {
  source: 'WCLBox WoW Forever Database',
  sourceUrl: SITE,
  build,
  generatedAt: new Date().toISOString(),
  classes,
};

const target = join(import.meta.dir, '..', 'shared', 'spell-catalog.json');
await mkdir(dirname(target), { recursive: true });
await writeFile(target, `${JSON.stringify(output, null, 2)}\n`);

console.log(`Wrote ${target} (Forever ${output.build})`);
for (const key of CLASSES) {
  const entry = classes[key];
  const ranks = entry.spells.reduce(
    (total, spell) => total + spell.ranks.length,
    0,
  );
  console.log(
    `${entry.name}: ${entry.tabs.length} tabs, ${entry.spells.length} spells, ${ranks} ranks`,
  );
}
