import test from 'node:test';
import assert from 'node:assert/strict';
import { lavaStartRow, lavaIntervalMs, pushLavaBack, pushLavaBackClamped, lavaFollow, lavaGap, freezeUntil, isFrozen, lavaReached, lavaStepDown, chaseEnded } from '../src/app/lava.js';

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

test('follow keeps the gap <= 5 while the miner digs down', () => {
  let lavaRow = 0;
  let minerRow = 4;
  assert.equal(lavaGap(lavaRow, minerRow), 4);
  for (let i = 0; i < 40; i++) {
    const before = minerRow;
    minerRow += 1;
    lavaRow = lavaFollow(lavaRow, before, minerRow);
    assert.ok(lavaGap(lavaRow, minerRow) <= 5, 'gap at dig ' + (i + 1));
    assert.ok(lavaGap(lavaRow, minerRow) >= 1, 'lava stays above the miner');
  }
  assert.equal(lavaGap(lavaRow, minerRow), 4, 'gap stays the same while digging');
  // A sideways move (same row) does not move the lava.
  assert.equal(lavaFollow(lavaRow, minerRow, minerRow), lavaRow);
  // A speed dig of two rows moves the lava two rows.
  assert.equal(lavaFollow(lavaRow, minerRow, minerRow + 2), lavaRow + 2);
});

test('timer still closes the gap when the miner is idle', () => {
  let lavaRow = 0;
  const minerRow = 4;
  for (let step = 1; step <= 3; step++) {
    lavaRow = lavaStepDown(lavaRow, 1);
    assert.equal(lavaGap(lavaRow, minerRow), 4 - step);
    assert.equal(lavaReached(lavaRow, minerRow), false);
  }
  lavaRow = lavaStepDown(lavaRow, 1);
  assert.equal(lavaRow, 4);
  assert.equal(lavaGap(lavaRow, minerRow), 0);
  assert.equal(lavaReached(lavaRow, minerRow), true);
});

test('push back clamps the gap at 6 rows', () => {
  // Gap 5 -> push 2 would give gap 7, so it clamps to gap 6.
  assert.equal(lavaGap(5, 10), 5);
  const fromFive = pushLavaBackClamped(5, 10, 2, 6);
  assert.equal(fromFive, 4);
  assert.equal(lavaGap(fromFive, 10), 6);
  // At the start (miner row 4, lava row 0) the same rule gives gap 6.
  const start = pushLavaBackClamped(0, 4, 2, 6);
  assert.equal(start, -2);
  assert.equal(lavaGap(start, 4), 6);
  // Gap 1 -> push 2 gives gap 3, under the cap.
  const tight = pushLavaBackClamped(4, 5, 2, 6);
  assert.equal(tight, 2);
  assert.equal(lavaGap(tight, 5), 3);
  // The gap never grows past 6 for any start gap.
  for (let gap = 1; gap <= 8; gap++) {
    const miner = 20;
    const back = pushLavaBackClamped(miner - gap, miner, 2, 6);
    assert.ok(lavaGap(back, miner) <= 6, 'gap ' + gap);
  }
});

test('follow + timer do not kill a player who digs every 1 s', () => {
  const interval = 1500;
  const grace = 3000;
  let now = 0;
  let minerRow = 4;
  let lavaRow = 0;
  let nextAt = grace + interval;
  let dead = false;
  for (let sec = 1; sec <= 30; sec++) {
    now = sec * 1000;
    // A timer tick that is due before the next dig.
    if (now >= nextAt) {
      lavaRow = lavaStepDown(lavaRow, 1);
      if (lavaReached(lavaRow, minerRow)) { dead = true; break; }
      nextAt = now + interval;
    }
    // The player digs down one row and the timer resets.
    const before = minerRow;
    minerRow += 1;
    lavaRow = lavaFollow(lavaRow, before, minerRow);
    nextAt = now + interval;
    if (lavaReached(lavaRow, minerRow)) { dead = true; break; }
  }
  assert.equal(dead, false);
  assert.equal(minerRow, 34);
  assert.equal(lavaRow, 30);
  assert.equal(lavaGap(lavaRow, minerRow), 4, 'gap stays at 4 rows');
});

test('the run ends when the lava reaches the miner', () => {
  const st = { row: 5, over: false };
  assert.equal(chaseEnded(st, 4), false);
  assert.equal(st.over, false);
  assert.equal(chaseEnded(st, 5), true);
  assert.equal(st.over, true);
  assert.equal(st.lavaDeath, true);
  assert.equal(chaseEnded(st, 6), false, 'an ended run ends only once');
});