import test from 'node:test';
import assert from 'node:assert/strict';
import { lavaStartRow, lavaIntervalMs, pushLavaBack, freezeUntil, isFrozen, lavaReached } from '../src/app/lava.js';

test('lava starts 5 rows below the miner', () => {
  assert.equal(lavaStartRow(0), 5);
  assert.equal(lavaStartRow(10), 15);
});

test('lava interval speeds up every 20 rows', () => {
  assert.equal(lavaIntervalMs(1500, 0, 20, 0.1), 1500);
  assert.equal(lavaIntervalMs(1500, 19, 20, 0.1), 1500);
  assert.ok(Math.abs(lavaIntervalMs(1500, 20, 20, 0.1) - 1350) < 0.001);
  assert.ok(lavaIntervalMs(1500, 40, 20, 0.1) < lavaIntervalMs(1500, 20, 20, 0.1));
});

test('push-back moves lava away', () => {
  assert.equal(pushLavaBack(5, 2), 7);
});

test('freeze window', () => {
  const until = freezeUntil(1000, 3000);
  assert.equal(until, 4000);
  assert.equal(isFrozen(until, 2000), true);
  assert.equal(isFrozen(until, 5000), false);
});

test('lava reached miner', () => {
  assert.equal(lavaReached(3, 3), true);
  assert.equal(lavaReached(4, 3), false);
});