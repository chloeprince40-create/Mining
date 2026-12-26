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

test('load migrates old keys and keeps attempt run ids', () => {
  const old = JSON.stringify({
    pid: '11111111-2222-4333-8444-555555555555',
    country: 'br',
    tutorialDone: true,
    oldBest: 99,
    legacySkin: 'gold',
    record: { bestScore: 55, bestDepth: 210, bestChain: 9, bestTier: 2 },
    colors: { skin: '#112233', hatStyle: 'cap', pickaxe: 'nope' },
    chaseRecord: { bestScore: 12, bestDepth: 25 },
    days: {
      '2026-12-26': {
        salt: 3,
        best: 55,
        submitted: true,
        attempts: [
          { moves: '4.AA', score: 55, depth: 4, longest: 3, runId: 'run-keep-0001' },
          { moves: '4.Ag', score: 4 },
          { moves: '4.Aw', score: 1 },
          { moves: '4.AA', score: 0 },
        ],
      },
      'not-a-date': { salt: 0, attempts: [] },
    },
    run: { date: '2026-12-26', salt: 3, moves: '4.AA', seed: 'vein1|2026-12-26|3' },
    pending: [{ date: '2026-12-26', runId: 'run-keep-0001', moves: '4.AA', ruleVersion: 76 }],
  });
  global.localStorage = makeLocalStorage(old);
  const s = store.load();
  // Old top-level values migrate into the current keys.
  assert.equal(s.bestTier, 2, 'record.bestTier migrates to top-level bestTier');
  assert.equal(s.record.bestScore, 55);
  assert.equal(s.chaseRecord.bestScore, 12);
  assert.equal(s.chaseRecord.bestChain, 0, 'missing old keys get safe defaults');
  assert.equal(s.days['2026-12-26'].attempts.length, 3, 'attempts are capped at three');
  assert.equal(s.days['not-a-date'], undefined, 'bad date keys are dropped');
  // The run id survives a reload so the same attempt is not submitted twice.
  assert.equal(s.days['2026-12-26'].attempts[0].runId, 'run-keep-0001');
  assert.equal(s.days['2026-12-26'].attempts[1].runId, undefined, 'old attempts without a run id still load');
  assert.equal(s.days['2026-12-26'].attempts[1].longest, 0);
  // Old colours fill missing keys from defaults.
  assert.equal(s.colors.skin, '#112233');
  assert.equal(s.colors.hatStyle, 'cap');
  assert.equal(s.colors.pickaxe, 'iron');
  assert.equal(typeof s.colors.suit, 'string');
  // Old run and pending records load with current defaults.
  assert.equal(s.run.magnetPulls.length, 0);
  assert.equal(s.run.beatTarget, null);
  assert.equal(s.pending.length, 1);
  assert.equal(s.pending[0].runId, 'run-keep-0001');
  // Unknown legacy keys are ignored.
  assert.equal('oldBest' in s, false);
  assert.equal('legacySkin' in s, false);
  delete global.localStorage;
});