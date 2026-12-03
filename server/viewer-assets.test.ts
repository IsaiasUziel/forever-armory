import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { createViewerAssetHandler, viewerAssetPath } from './viewer-assets';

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
