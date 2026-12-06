import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { characterPath, parseCharacterPath } from '../shared/character-path';
import { createApp } from './app';
import { BlizzardClient } from './blizzard';
import { linkPreview, wantsLinkPreview } from './link-preview';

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
