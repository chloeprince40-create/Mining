import test from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../src/app/store.js';

function makeLocalStorage(initial) {
  const data = new Map();
  if (initial !== undefined) data.set('vein:v1', initial);
  return {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); },
  };
}

test('load repairs a corrupted localStorage value', () => {
  global.localStorage = makeLocalStorage('{not json');
  const s = store.load();
  assert.ok(s && typeof s.pid === 'string');
  assert.equal(s.bestTier, 0);
  assert.deepEqual(s.unlocks, []);
  delete global.localStorage;
});

test('load migrates an old profile and keeps the record', () => {
  const old = JSON.stringify({
    pid: '11111111-2222-4333-8444-555555555555',
    country: 'US',
    tutorialDone: true,
    colors: { skin: '#f2d6b3', suit: '#4a74b8', suitDark: '#24457a', helmet: '#ffe06a', helmetDark: '#e0a800', lamp: '#fff9d6', lampCore: '#ffde5c', hatStyle: 'hardhat', pickaxe: 'iron' },
    record: { bestScore: 42, bestDepth: 120, bestChain: 7, vsWins: 1, vsLosses: 2 },
    days: {},
    run: null,
  });
  global.localStorage = makeLocalStorage(old);
  const s = store.load();
  assert.equal(s.pid, '11111111-2222-4333-8444-555555555555');
  assert.equal(s.country, 'US');
  assert.equal(s.tutorialDone, true);
  assert.equal(s.record.bestScore, 42);
  assert.equal(s.record.bestDepth, 120);
  assert.equal(s.record.bestChain, 7);
  assert.equal(s.bestTier, 0);
  assert.deepEqual(s.unlocks, []);
  assert.deepEqual(s.badges, []);
  assert.equal(s.eventClaimedWeek, null);
  delete global.localStorage;
});

test('load repairs a half-written profile (number where object belongs)', () => {
  const bad = JSON.stringify({ pid: '11111111-2222-4333-8444-555555555555', record: 5, colors: 'nope', days: 'bad' });
  global.localStorage = makeLocalStorage(bad);
  const s = store.load();
  assert.ok(s && typeof s.pid === 'string');
  assert.equal(typeof s.record, 'object');
  assert.equal(typeof s.colors, 'object');
  assert.equal(typeof s.days, 'object');
  delete global.localStorage;
});

test('load handles an in-progress run field safely', () => {
  const run = JSON.stringify({
    pid: '11111111-2222-4333-8444-555555555555',
    run: { date: 'practice', salt: 0, practice: true, moves: 'abc', seed: 'vein1|practice|0' },
  });
  global.localStorage = makeLocalStorage(run);
  const s = store.load();
  assert.ok(s.run === null || (s.run && typeof s.run.moves === 'string'));
  delete global.localStorage;
});

test('newPid returns distinct ids for separate tabs', () => {
  const a = store.newPid();
  const b = store.newPid();
  assert.notEqual(a, b);
  assert.match(a, /^[0-9a-f-]{36}$/i);
});