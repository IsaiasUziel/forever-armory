import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { InstallCard } from '../src/components/InstallApp';
import { manualInstall } from '../src/lib/install';

const WEBKIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
const MAC = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT}`;
const IPHONE = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${WEBKIT}`;
const way = (userAgent: string, maxTouchPoints = 0) =>
  manualInstall({ userAgent, maxTouchPoints });

test('devices without an install button get the steps their browser offers', () => {
  assert.equal(way(`${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`, 5), 'ios');
  assert.equal(way(`${IPHONE} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`, 5), 'ios');
  assert.equal(way(`${MAC} Version/18.5 Safari/605.1.15`, 5), 'ios');
  assert.equal(way(`${MAC} Version/18.5 Safari/605.1.15`), 'mac-safari');
});

test('browsers that cannot install the app are offered nothing', () => {
  assert.equal(way(`${MAC} Version/16.6 Safari/605.1.15`), null);
  assert.equal(way(`${MAC} Chrome/140.0.0.0 Safari/537.36`), null);
  assert.equal(way(`${IPHONE} Mobile/15E148 Instagram 300.0`, 5), null);
  assert.equal(
    way('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0'),
    null,
  );
});

test('the button and the separate storage note never appear together', () => {
  const prompt = renderToStaticMarkup(<InstallCard way="prompt" />);
  assert.match(prompt, /<button/);
  assert.doesNotMatch(prompt, /keeps its own data/);
  const ios = renderToStaticMarkup(<InstallCard way="ios" />);
  assert.doesNotMatch(ios, /<button/);
  assert.match(ios, /Home Screen/);
  assert.match(ios, /keeps its own data/);
});

test('the manifest lists icons with the size each file really has', () => {
  const root = resolve(import.meta.dirname, '../public');
  const manifest = JSON.parse(readFileSync(`${root}/manifest.webmanifest`, 'utf8')) as {
    icons: { src: string; sizes: string; purpose: string }[];
  };
  for (const { src, sizes } of manifest.icons) {
    const png = readFileSync(root + src);
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
  const anySizes = manifest.icons.filter(({ purpose }) => purpose === 'any').map(({ sizes }) => sizes);
  assert.deepEqual(anySizes, ['192x192', '512x512']);
});
