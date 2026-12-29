import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { characterPath, parseCharacterPath } from '../shared/character-path';
import { createApp } from './app';
import { BlizzardClient } from './blizzard';
import { NO_POINTS } from '../shared/talent-plan';
import { branchSplit, linkPreview, wantsLinkPreview } from './link-preview';

test('character paths round-trip and reject anything that is not a character', () => {
  const uzgar = { region: 'us' as const, name: 'Uzgar', surname: 'Ashhammer' };
  assert.equal(characterPath(uzgar), '/us/uzgar-ashhammer');
  assert.equal(characterPath(uzgar, 'guide'), '/us/uzgar-ashhammer/guide');
  assert.equal(parseCharacterPath('/us/uzgar-ashhammer/talents')?.tab, 'talents');
  assert.deepEqual(parseCharacterPath('/us/uzgar-ashhammer/guide'), {
    region: 'us', name: 'uzgar', surname: 'ashhammer', tab: 'guide',
  });
  const accented = characterPath({ region: 'eu', name: 'Éowyn', surname: "O'Dell" });
  assert.deepEqual(parseCharacterPath(accented), {
    region: 'eu', name: 'éowyn', surname: "o'dell", tab: 'character',
  });
  for (const path of ['/', '/us', '/xx/a-b', '/us/noseparator', '/us/a-b-c', '/us/a-b/nope', '/us/a-b/guide/x', '/us/%zz-b', '/us/..%2F-b'])
    assert.equal(parseCharacterPath(path), null, path);
});

test('link previews escape profile text', () => {
  const html = linkPreview({
    name: '"><script>', surname: 'B', level: 1, race: 'Orc', class: 'Mage', faction: 'Horde',
  });
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&quot;&gt;&lt;script&gt;'));
  assert.ok(linkPreview(null).includes('Forever Armory'));
});

test('crawlers get character metadata from two calls and people do not', async () => {
  const paths: string[] = [];
  const client = new BlizzardClient({ clientId: 'a', clientSecret: 'b' }, (async (input: unknown) => {
    const url = new URL(String(input));
    if (url.hostname.includes('oauth')) return Response.json({ access_token: 't', expires_in: 3600 });
    paths.push(url.pathname);
    if (url.pathname.endsWith('/character-media'))
      return Response.json({ assets: [{ key: 'avatar', value: 'https://render.worldofwarcraft.com/a.jpg' }] });
    return Response.json({
      id: 1, name: 'Uzgar', surname: 'Ashhammer', level: 32,
      race: { name: 'Dwarf' }, character_class: { name: 'Paladin' }, faction: { name: 'Alliance' },
    });
  }) as unknown as typeof fetch);
  const server = createApp({}, client).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.on('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}/us/uzgar-ashhammer/guide`;
  try {
    const bot = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Discordbot/2.0)' } });
    const html = await bot.text();
    assert.ok(html.includes('Uzgar Ashhammer · Level 32 Dwarf Paladin'));
    assert.ok(html.includes('https://render.worldofwarcraft.com/a.jpg'));
    assert.equal(bot.headers.get('cache-control'), 'no-store');
    assert.equal(paths.length, 2);
    await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 Safari' } });
    assert.equal(paths.length, 2);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

const uzgar = {
  name: 'Uzgar', surname: 'Ashhammer', level: 32, race: 'Dwarf', class: 'Paladin', faction: 'Alliance',
};
const branches = [{ name: 'Holy', nodes: [1, 2] }, { name: 'Protection', nodes: [3] }, { name: 'Retribution', nodes: [4] }];

test('the preview of a shared plan says its class, points and name', () => {
  const plan = {
    start: 'current' as const, base: { ranks: { 1: 5 }, trees: { 382: 5 }, total: 5 },
    order: [2, 4, 4], name: 'Raid <b>',
  };
  const html = linkPreview(uzgar, { plan, branches });
  assert.ok(html.includes('&quot;Raid &lt;b&gt;&quot; · Paladin talent plan · Holy 6 / Retribution 2'));
  assert.ok(html.includes('8 points, up to level 17. Made for Uzgar Ashhammer, level 32 Dwarf Paladin.'));
  const unnamed = { start: 'empty' as const, base: NO_POINTS, order: [1] };
  const single = linkPreview(uzgar, { plan: unnamed, branches: [] });
  assert.ok(single.includes('content="Paladin talent plan"') && single.includes('1 point, up to level 10.'));
  const withoutCharacter = linkPreview(null, { plan, branches: [] });
  assert.ok(withoutCharacter.includes('&quot;Raid &lt;b&gt;&quot; · Talent plan"'));
  assert.ok(withoutCharacter.includes('8 points, up to level 17. Open it to see'));
  assert.equal(branchSplit({ plan: { ...unnamed, order: [1, 99] }, branches }), '');
});

test('crawlers read a shared plan without loading its icons', async () => {
  const paths: string[] = [];
  const href = (path: string) => ({ key: { href: `https://us.api.blizzard.com/data/wow/talent-tree/${path}` } });
  const spec = (name: string, id: number) => ({
    name, spec_talent_nodes: [{ id, display_row: 1, display_col: 1, ranks: [] }],
  });
  const answers: Record<string, unknown> = {
    '/data/wow/talent-tree/index': {
      class_talent_trees: [{ name: 'Paladin', ...href('1100') }],
      spec_talent_trees: [
        { name: 'Holy', ...href('1100/playable-specialization/1') },
        { name: 'Retribution', ...href('1100/playable-specialization/2') },
      ],
    },
    '/data/wow/talent-tree/1100/playable-specialization/1': spec('Holy', 105335),
    '/data/wow/talent-tree/1100/playable-specialization/2': spec('Retribution', 113630),
  };
  const client = new BlizzardClient({ clientId: 'a', clientSecret: 'b' }, (async (input: unknown) => {
    const url = new URL(String(input));
    if (url.hostname.includes('oauth')) return Response.json({ access_token: 't', expires_in: 3600 });
    paths.push(url.pathname);
    if (url.pathname.endsWith('/character-media')) return Response.json({ assets: [] });
    return Response.json(answers[url.pathname] ?? {
      id: 1, name: 'Uzgar', surname: 'Ashhammer', level: 32,
      race: { name: 'Dwarf' }, character_class: { name: 'Paladin' }, faction: { name: 'Alliance' },
    });
  }) as unknown as typeof fetch);
  const server = createApp({}, client).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.on('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const read = async (path: string) =>
    (await fetch(`http://127.0.0.1:${address.port}${path}`, { headers: { 'User-Agent': 'Discordbot/2.0' } })).text();
  try {
    const talents = '/us/uzgar-ashhammer/talents';
    const shared = await read(`${talents}?plan=1-empty-3-105335x2.113630&name=Raid`);
    assert.ok(shared.includes('&quot;Raid&quot; · Paladin talent plan · Holy 2 / Retribution 1'));
    assert.equal(paths.length, 5);
    for (const path of [`${talents}?plan=broken`, '/us/uzgar-ashhammer?plan=1-empty-1-105335', talents])
      assert.ok((await read(path)).includes('Uzgar Ashhammer · Level 32 Dwarf Paladin'), path);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('the deployment rewrite matches the crawlers the server recognizes', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const rule = config.rewrites.find((entry: { has?: unknown }) => entry.has);
  const pattern = new RegExp(`^${rule.has[0].value}$`);
  for (const agent of ['Discordbot/2.0', 'Twitterbot/1.0', 'Slackbot-LinkExpanding 1.0', 'facebookexternalhit/1.1', 'WhatsApp/2.2', 'TelegramBot (like TwitterBot)', 'LinkedInBot/1.0', 'redditbot/1.0']) {
    assert.ok(wantsLinkPreview(agent), agent);
    assert.match(agent, pattern);
  }
  assert.ok(!wantsLinkPreview('Mozilla/5.0 (Macintosh) Safari/605'));
  assert.doesNotMatch('Mozilla/5.0 (Macintosh) Safari/605', pattern);
});
