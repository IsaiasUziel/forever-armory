import assert from 'node:assert/strict';
import test from 'node:test';
import { viewerAssetPath } from './viewer-assets';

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
