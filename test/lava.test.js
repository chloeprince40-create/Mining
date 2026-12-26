import test from 'node:test';
import assert from 'node:assert/strict';
import { lavaStartRow, lavaIntervalMs, pushLavaBack, freezeUntil, isFrozen, lavaReached, lavaStepDown } from '../src/app/lava.js';

test('lava starts 4 rows above the miner', () => {
  assert.equal(lavaStartRow(4), 0);
  assert.equal(lavaStartRow(10), 6);
});

test('lava interval speeds up every 20 rows', () => {
  assert.equal(lavaIntervalMs(1500, 0, 20, 0.1), 1500);
  assert.equal(lavaIntervalMs(1500, 19, 20, 0.1), 1500);
  assert.ok(Math.abs(lavaIntervalMs(1500, 20, 20, 0.1) - 1350) < 0.001);
  assert.ok(lavaIntervalMs(1500, 40, 20, 0.1) < lavaIntervalMs(1500, 20, 20, 0.1));
});

test('lava steps down one row', () => {
  assert.equal(lavaStepDown(0), 1);
  assert.equal(lavaStepDown(3, 2), 5);
});

test('push-back moves lava up 2 rows', () => {
  assert.equal(pushLavaBack(4, 2), 2);
});

test('freeze window', () => {
  const until = freezeUntil(1000, 3000);
  assert.equal(until, 4000);
  assert.equal(isFrozen(until, 2000), true);
  assert.equal(isFrozen(until, 5000), false);
});

test('lava reached miner', () => {
  assert.equal(lavaReached(4, 4), true);
  assert.equal(lavaReached(3, 4), false);
});

test('miner who digs down survives, miner who stops dies', () => {
  // miner digs from row 4 to row 5 while lava moves to row 1
  let minerRow = 5;
  let lavaRow = 1;
  assert.equal(lavaReached(lavaRow, minerRow), false);
  // miner stops at row 4, lava reaches row 4
  minerRow = 4;
  lavaRow = 4;
  assert.equal(lavaReached(lavaRow, minerRow), true);
});

test('chain of 5 moves lava up 2 rows', () => {
  assert.equal(pushLavaBack(5, 2), 3);
});