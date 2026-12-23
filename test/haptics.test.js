import test from 'node:test';
import assert from 'node:assert/strict';
import * as haptics from '../src/app/haptics.js';

test('haptics: dig pattern', () => {
  assert.deepEqual(haptics.digPattern(), [14]);
  assert.deepEqual(haptics.patternFor('dig'), [14]);
});

test('haptics: rock hit levels', () => {
  assert.deepEqual(haptics.rockHitPattern(1, 4), [20]);
  assert.deepEqual(haptics.rockHitPattern(2, 4), [30]);
  assert.deepEqual(haptics.rockHitPattern(3, 4), [40]);
  assert.deepEqual(haptics.rockHitPattern(4, 4), [60]);
  assert.deepEqual(haptics.patternFor('rockHit', 1, 4), [20]);
  assert.deepEqual(haptics.patternFor('rockBreak'), [60]);
});

test('haptics: rockfall hit', () => {
  assert.deepEqual(haptics.rockfallHitPattern(), [90]);
  assert.deepEqual(haptics.patternFor('rockfallHit'), [90]);
});

test('haptics: toggle off returns no vibration', () => {
  let called = 0;
  Object.defineProperty(globalThis, 'navigator', { value: { vibrate: () => { called++; return true; } }, configurable: true, writable: true });
  haptics.setVibeEnabled(false);
  const r = haptics.vibrate([10], { enabled: undefined });
  assert.equal(r, false);
  assert.equal(called, 0);
  // enabled false via opts
  const r2 = haptics.vibrate([10], { enabled: false });
  assert.equal(r2, false);
  assert.equal(called, 0);
  // re-enable
  haptics.setVibeEnabled(true);
  const r3 = haptics.vibrate([10]);
  assert.equal(r3, true);
  assert.equal(called, 1);
  delete globalThis.navigator;
});
