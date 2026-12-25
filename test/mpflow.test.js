import test from 'node:test';
import assert from 'node:assert/strict';
import * as mpflow from '../src/app/mpflow.js';

test('normalizeCode trims spaces, dashes and case', () => {
  assert.equal(mpflow.normalizeCode(' z2-c5 d '), 'Z2C5D');
  assert.equal(mpflow.normalizeCode('fn 2sr'), 'FN2SR');
});

test('watchdog retries only once after 6 seconds', () => {
  assert.equal(mpflow.shouldRetryJoin({ attempt: 0, elapsedMs: 5999 }), false);
  assert.equal(mpflow.shouldRetryJoin({ attempt: 0, elapsedMs: 6000 }), true);
  assert.equal(mpflow.shouldRetryJoin({ attempt: 1, elapsedMs: 6000 }), false);
});

test('joiner-first flow waits for host instead of failing early', () => {
  assert.equal(mpflow.isJoinerWaitingForHost({ hostSeen: false, elapsedMs: 1000 }), true);
  assert.equal(mpflow.isJoinerWaitingForHost({ hostSeen: false, elapsedMs: 14999 }), true);
  assert.equal(mpflow.isJoinerWaitingForHost({ hostSeen: false, elapsedMs: 15000 }), false);
  assert.equal(mpflow.isJoinerWaitingForHost({ hostSeen: true, elapsedMs: 1000 }), false);
});

test('game starts only after both sides are ready', () => {
  assert.equal(mpflow.canStartGame({ role: 'host', roomStatus: 'playing', hasRemote: true, guestJoined: false, msUntilStart: 0 }), false);
  assert.equal(mpflow.canStartGame({ role: 'host', roomStatus: 'playing', hasRemote: true, guestJoined: true, msUntilStart: 0 }), true);
  assert.equal(mpflow.canStartGame({ role: 'guest', roomStatus: 'playing', hasRemote: true, guestJoined: false, msUntilStart: 0 }), true);
  assert.equal(mpflow.canStartGame({ role: 'guest', roomStatus: 'playing', hasRemote: true, guestJoined: false, msUntilStart: 100 }), false);
});

test('relay is preferred when backend enables mp', () => {
  assert.equal(mpflow.useRelay(true, { mp: true }), true);
  assert.equal(mpflow.useRelay(true, { mp: false }), false);
  assert.equal(mpflow.useRelay(false, { mp: true }), false);
  assert.equal(mpflow.useMqtt(false, { mp: false }), true);
});
test('host waiting times out after 60 seconds', () => {
  assert.equal(mpflow.hostWaitTimedOut({ elapsedMs: 59999 }), false);
  assert.equal(mpflow.hostWaitTimedOut({ elapsedMs: 60000 }), true);
});
