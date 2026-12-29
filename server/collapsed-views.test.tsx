import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { computedSteps } from '../shared/computed-steps';
import type { LootCatalog } from '../shared/dungeon-loot';
import type { DungeonCatalog } from '../shared/dungeon-sheet';
import dungeonData from '../shared/dungeon-catalog.json';
import lootData from '../shared/loot-catalog.json';
import { GEAR_FILES } from '../shared/gear-upgrades';
import { playstylesFor } from '../shared/playstyles';
import type { Character, GuideAction, PlanEntry } from '../shared/types';
import { DungeonLoot } from '../src/components/DungeonsTab';
import { PlanView } from '../src/components/PlanView';
import { splitLead, stepLine } from '../src/lib/step-line';
import type { SavedPlan } from '../src/lib/storage';
import { en } from '../src/locales/en';
import { es } from '../src/locales/es';
import { guidePromptFor } from './guide';

const loot = lootData as unknown as LootCatalog;
const sheets = dungeonData as unknown as DungeonCatalog;
const known = new Set(
  GEAR_FILES.flatMap((file) => {
    const url = new URL(`../shared/gear-upgrades/${file}.json`, import.meta.url);
    return Object.keys(JSON.parse(readFileSync(url, 'utf8')).items);
  }),
);
const { andMore } = en.guide;

function visibleText(html: string): string {
  const stack: { open: boolean; inSummary: boolean }[] = [];
  let text = '';
  for (const [token] of html.matchAll(/<[^>]+>|[^<]+/g)) {
    if (token.startsWith('<details')) stack.push({ open: / open=/.test(token), inSummary: false });
    else if (token === '</details>') stack.pop();
    else if (token.startsWith('<summary')) stack.at(-1)!.inSummary = true;
    else if (token === '</summary>') stack.at(-1)!.inSummary = false;
    else if (!token.startsWith('<') && stack.every(({ open, inSummary }) => open || inSummary))
      text += ` ${token}`;
  }
  return text;
}
const opened = (html: string) => visibleText(html.replaceAll('<details', '<details open=""'));
const wordCount = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\d]/u.test(word)).length;

const hero = (extra: Partial<Character> = {}): Character => ({
  id: 1, slug: 'test-hero', name: 'Test', surname: 'Hero', region: 'us', level: 20,
  race: 'Dwarf', raceId: 3, class: 'Shaman', classId: 7, gender: 'MALE', faction: 'Alliance',
  ruleset: 'Normal', averageItemLevel: null, stats: [], professions: [], equipment: [],
  specialization: {
    name: 'Elemental Combat', spentPoints: 11, totalPoints: 11, unspentPoints: 0, talents: [],
    branches: [{ name: 'Elemental Combat', spentPoints: 11, talents: [] }],
  },
  questsInProgress: [
    { id: 166, name: 'The Defias Brotherhood', area: 'The Deadmines', experience: 6200 },
  ],
  completedQuests: [], media: {}, appearance: {}, source: 'blizzard', fetchedAt: '', warnings: [],
  ...extra,
});
const written = (extra: Partial<GuideAction> = {}): GuideAction => ({
  title: 'Raise First Aid', category: 'route', priority: 'low', reason: 'Bandages save mana.',
  nextStep: 'Make bandages from the cloth you loot. Then ask a trainer in Ironforge.',
  trainer: null, location: null, evidence: 'needs-verification', sourceIds: ['wiki'], ...extra,
});
const saved = (extra: Partial<SavedPlan> = {}): SavedPlan => ({
  guide: {
    summary: 'Check your spells first. Then go to the dungeon.',
    actions: [
      ...computedSteps(hero(), 'leveling', 'en').map(({ action }) => action), written(),
    ],
    missingInformation: ['Your learned spells'], source: 'openrouter', generatedAt: '',
    sources: [{ id: 'wiki', title: 'Wiki', url: 'https://example.com', note: 'Community note' }],
  },
  goal: 'leveling', language: 'en', level: 20, done: [], savedAt: 0, ...extra,
});
const planHtml = (plan: SavedPlan) =>
  renderToStaticMarkup(
    <PlanView
      plan={plan}
      character={hero()}
      talents={null}
      catalog={null}
      headingRef={{ current: null }}
      onChange={() => undefined}
    />,
  );

test('a closed step shows its title and one line, and keeps the rest behind a tap', () => {
  const html = planHtml(saved());
  const closed = visibleText(html);
  assert.ok(!html.includes('<details class="step" open'));
  assert.match(closed, /Raise First Aid.*Make bandages from the cloth you loot\./);
  assert.match(closed, /Start here/);
  const hidden = [
    'Then go to the dungeon.', 'Then ask a trainer in Ironforge.', 'Bandages save mana.',
    'Dismiss', 'Check in game', 'When ready', 'Community note', 'Your learned spells',
    en.guide.trust, en.guide.computedTrust,
  ];
  for (const text of hidden) {
    assert.ok(!closed.includes(text), text);
    assert.ok(opened(html).includes(text), text);
  }
  assert.ok(wordCount(closed) * 2 < wordCount(opened(html)));
});

test('a step can be ticked off without opening it', () => {
  const html = planHtml(saved({ done: [0] }));
  const [step] = html.match(/<li class="action is-done".*?<details/s)!;
  assert.match(step, /<input type="checkbox" aria-label="Mark as done: [^"]+" checked=""\/>/);
});

test('the line of a step names what its lists hold', () => {
  const entries = (...names: string[]): PlanEntry[] => names.map((name) => ({ name }));
  const line = (extra: Partial<GuideAction>) => stepLine(written(extra), andMore);
  const group = (list: PlanEntry[]) => ({ title: 'Group', entries: list });
  assert.equal(line({ groups: [group(entries('A', 'B'))] }), 'A, B');
  assert.equal(line({ groups: [group(entries('A', 'B', 'C', 'D', 'E'))] }), 'A, B, C and more');
  assert.equal(
    line({ groups: [group(entries('The Green Hills of Stranglethorn', 'Venture Company Mining'))] }),
    'The Green Hills of Stranglethorn and more',
  );
  assert.equal(line({ groups: [group(entries('A')), group(entries('Locked'))] }), 'A');
  assert.equal(
    line({
      groups: [
        group([{ name: 'Head', emptySlot: true }]),
        group([{ name: 'Old Boots', label: 'Feet' }, { name: 'New Boots', label: 'Feet' }]),
      ],
    }),
    'Head, Feet',
  );
});

test('text without lists is cut to its first sentence without losing any of it', () => {
  assert.equal(stepLine(written(), andMore), 'Make bandages from the cloth you loot.');
  assert.deepEqual(splitLead('Kill Mr. Smite. Then leave.'), {
    lead: 'Kill Mr. Smite.', rest: 'Then leave.',
  });
  assert.deepEqual(splitLead('Just go'), { lead: 'Just go', rest: '' });
  assert.deepEqual(splitLead('Look for these: one, two, three', 24), {
    lead: 'Look for these: one…', rest: '…two, three',
  });
  assert.equal(splitLead('x'.repeat(30), 10).lead.length, 10);
});

test('the prompt asks for a first sentence that stands on its own', () => {
  assert.match(guidePromptFor('en'), /Start nextStep with one sentence of at most 14 words/);
  assert.match(guidePromptFor('es'), /A reason has one sentence of at most 25 words/);
});

const style = playstylesFor('Shaman').find(({ id }) => id === 'elemental')!;
const dungeonHtml = (collected: number[] = [], character = hero(), goals: string[] = []) =>
  renderToStaticMarkup(
    <DungeonLoot
      data={{ loot, sheets }}
      style={style}
      character={character}
      collected={new Set(collected)}
      goals={goals}
      onGoals={() => undefined}
      onCollected={() => undefined}
      onPlaystyle={() => undefined}
    />,
  );

test('the best pieces show as short rows and the rest waits behind a control', () => {
  const quest = { id: 0, name: 'Lost in the Cave', area: 'Wailing Caverns' };
  const html = dungeonHtml([], hero({ questsInProgress: [quest] }));
  const [best] = html.match(/<ul class="loot-list">.*?<details class="disclosure loot-more"/s)!;
  assert.equal(best.split('<li class="loot-row').length - 1, 5);
  const closed = visibleText(html);
  assert.match(closed, /Show \d+ more upgrades/);
  assert.match(closed, /\d+ other pieces you can use/);
  assert.match(closed, /Your quests there +1 in your log/);
  assert.match(closed, /\+[\d.]+ [A-Z]/);
  assert.ok(!closed.includes(quest.name));
  assert.ok(opened(html).includes(quest.name));
  assert.ok(wordCount(closed) * 4 < wordCount(opened(html)));
});

test('an open row compares the piece and leads to its details', () => {
  const html = dungeonHtml();
  const [row] = html.match(/<li class="loot-row.*?<\/details><\/li>/s)!;
  const details = opened(row);
  assert.match(details, /Fills an empty slot/);
  assert.match(details, /Item details/);
  assert.match(row, /<input type="checkbox" aria-label="Collected: [^"]+"\/>/);
  assert.match(row, /<button class="button quiet" aria-label="Item details: [^"]+"/);
  assert.ok(!/<summary>(?:(?!<\/summary>).)*<(?:button|input|a) /s.test(row));
});

test('a collected piece stays ticked and says to equip it', () => {
  const [, first] = dungeonHtml().match(/aria-label="Collected: ([^"]+)"/)!;
  const id = Number(
    Object.entries(loot.items).find(([, { name }]) => name.replaceAll("'", '&#x27;') === first)![0],
  );
  const html = dungeonHtml([id]);
  assert.ok(html.includes(`aria-label="Collected: ${first}" checked=""`));
  assert.match(visibleText(html), /Equip it, it beats what you wear/);
  assert.match(visibleText(html), /What you already collected \( ?1 ?\)/);
});

test('every drop can be saved as a gear goal until it is collected', () => {
  assert.deepEqual(Object.keys(loot.items).filter((id) => !known.has(id)), []);
  const [, first] = dungeonHtml().match(/aria-pressed="false" aria-label="Add to my goals: ([^"]+)"/)!;
  const id = Object.entries(loot.items).find(
    ([, { name }]) => name.replaceAll("'", '&#x27;') === first,
  )![0];
  const button = `aria-pressed="true" aria-label="Add to my goals: ${first}"`;
  assert.ok(dungeonHtml([], hero(), [`HEAD:${id}`]).includes(button));
  assert.ok(!dungeonHtml([Number(id)]).includes(`Add to my goals: ${first}"`));
});

test('the notes about the data sit behind one control in both languages', () => {
  const html = dungeonHtml().replaceAll('&#x27;', "'");
  for (const note of en.dungeons.notes) {
    assert.ok(!visibleText(html).includes(note), note);
    assert.ok(opened(html).includes(note), note);
  }
  assert.equal(en.dungeons.notes.length, es.dungeons.notes.length);
});
