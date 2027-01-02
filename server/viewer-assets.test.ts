import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import {
  createGameArtHandler,
  createViewerAssetHandler,
  gameArtUrl,
  viewerAssetPath,
} from './viewer-assets';

test('viewer relay only accepts bounded static paths on its fixed upstream', () => {
  assert.equal(
    viewerAssetPath('meta/charactercustomization/5.json'),
    'meta/charactercustomization/5.json',
  );
  assert.equal(viewerAssetPath('viewer/viewer.min.js'), 'viewer/viewer.min.js');
  assert.equal(viewerAssetPath('m2/878772.m2'), 'm2/878772.m2');
  assert.equal(viewerAssetPath('bone/1054895.bone'), 'bone/1054895.bone');
  for (const path of [
    'https://attacker.test/x',
    '//attacker.test/x',
    'meta/../token',
    'meta/%2e%2e/token',
    'meta/./5.json',
    'meta//5.json',
    'token',
    'meta/test?url=evil',
    'meta/a#evil',
  ]) {
    assert.throws(() => viewerAssetPath(path));
  }
});

test('viewer relay streams assets above the 4.5 MB buffered limit and lets the CDN cache them', async () => {
  const big = new Uint8Array(6 * 1024 * 1024).fill(7);
  const app = express();
  app.get(
    '/{*assetPath}',
    createViewerAssetHandler((async (input: unknown) =>
      String(input).endsWith('missing.json')
        ? new Response(null, { status: 404 })
        : new Response(big)) as unknown as typeof fetch),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.on('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/textures/1.webp`);
    assert.equal(response.headers.get('content-type'), 'image/webp');
    assert.match(response.headers.get('cache-control') ?? '', /s-maxage=86400/);
    assert.equal((await response.arrayBuffer()).byteLength, big.byteLength);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('viewer relay describes a piece from the game client only when the CDN does not list it', async () => {
  const app = express();
  let status = 404;
  app.get(
    '/{*assetPath}',
    createViewerAssetHandler((async () =>
      status === 200
        ? Response.json({ listed: true })
        : new Response(null, { status })) as unknown as typeof fetch),
  );
  app.use(((error, _req, res, _next) => res.status(error.status ?? 500).end()) as express.ErrorRequestHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.on('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const ask = (path: string) => fetch(`http://127.0.0.1:${address.port}/${path}`);
  try {
    const boots = await ask('meta/armor/8/737519.json');
    assert.equal(boots.status, 200);
    assert.match(boots.headers.get('content-type') ?? '', /application\/json/);
    assert.match(boots.headers.get('cache-control') ?? '', /s-maxage=86400/);
    assert.equal((await boots.json()).Item.InventoryType, 8);
    assert.equal((await ask('meta/armor/8/999999999.json')).status, 404);
    assert.equal((await ask('textures/737519.webp')).status, 404);
    status = 503;
    assert.equal((await ask('meta/armor/8/737519.json')).status, 502);
    status = 200;
    assert.deepEqual(await (await ask('meta/armor/8/737519.json')).json(), { listed: true });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('game art relay serves only known tree backgrounds, slot icons and icons missing from Blizzard', async () => {
  assert.equal(
    gameArtUrl('talents', '382.jpg'),
    'https://wow.zamimg.com/images/wow/talents/backgrounds/classic/382.jpg',
  );
  assert.equal(
    gameArtUrl('slots', 'head.jpg'),
    'https://wow.zamimg.com/images/wow/icons/large/inventoryslot_head.jpg',
  );
  assert.equal(
    gameArtUrl('icons', 'inv_engineering_90_lightningbox.jpg'),
    'https://wow.zamimg.com/images/wow/icons/large/inv_engineering_90_lightningbox.jpg',
  );
  for (const [kind, file] of [
    ['talents', '999.jpg'],
    ['talents', '382.png'],
    ['talents', '0382.jpg.jpg'],
    ['slots', 'inventoryslot_head.jpg'],
    ['slots', '../head.jpg'],
    ['icons', 'head.jpg'],
    ['icons', 'inv_misc_orb_01.jpg'],
    ['icons', '../inventoryslot_head.jpg'],
  ])
    assert.throws(() => gameArtUrl(kind, file));
  const requested: string[] = [];
  const app = express();
  app.get(
    '/:kind/:file',
    createGameArtHandler((async (input: unknown) => {
      requested.push(String(input));
      return new Response(new Uint8Array([1, 2, 3]));
    }) as unknown as typeof fetch),
  );
  app.use(((error, _req, res, _next) => res.status(error.status ?? 500).end()) as express.ErrorRequestHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.on('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  try {
    const ok = await fetch(`http://127.0.0.1:${address.port}/talents/382.jpg`);
    assert.equal(ok.headers.get('content-type'), 'image/jpeg');
    assert.match(ok.headers.get('cache-control') ?? '', /s-maxage=2592000/);
    const bad = await fetch(`http://127.0.0.1:${address.port}/talents/1.jpg`);
    assert.equal(bad.status, 400);
    assert.deepEqual(requested, ['https://wow.zamimg.com/images/wow/talents/backgrounds/classic/382.jpg']);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
