import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('capacitor: config values are correct', () => {
  const cfg = JSON.parse(readFileSync('capacitor.config.json', 'utf8'));
  assert.equal(cfg.appId, 'com.chloeprince40.vein');
  assert.equal(cfg.appName, 'VEIN');
  assert.equal(cfg.webDir, 'dist/public');
});
