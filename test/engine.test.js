import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/engine/config.js';
import { rng, h01 } from '../src/engine/rng.js';
import { T, getTile, chunkCells, clearCache, TUTORIAL_SEED, isGem } from '../src/engine/gen.js';
import { createState, step, simulate, encodeMoves, decodeMoves, multFor, resolveCaveIn } from '../src/engine/engine.js';
import { dailySalt, dailySeed } from '../src/engine/daily.js';
import { greedyRun } from '../src/engine/greedy.js';

const GEM = (c) => T.GEM0 + c;

function fnv(arr) {
  let h = 2166136261 >>> 0;
  for (const v of arr) {
    h ^= v;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

test('RNG determinism and golden chunk hashes', () => {
  assert.equal(rng('vein1|test|0', 'v', 0)(), rng('vein1|test|0', 'v', 0)());
  assert.equal(h01('vein1|test|0', 'g', 3, 4), h01('vein1|test|0', 'g', 3, 4));

  const golden = {
    'vein1|2026-12-20|0': 'aa36b121',
    'vein1|2026-12-21|0': '12150420',
    'vein1|2027-01-01|0': '2a3e7c76',
    'vein1|bal|0': 'd03ea4cf',
    'vein1|tutorial|0': 'fb47fc1b',
  };
  for (const [seed, hash] of Object.entries(golden)) {
    clearCache();
    const cells = [];
    for (let k = 0; k < 4; k++) cells.push(...chunkCells(seed, k));
    assert.equal(fnv(cells), hash, `golden hash changed for ${seed}; bump ruleVersion if intended`);
  }
});

test('path independence: chunk 5 before chunk 0 gives identical cells', () => {
  const seed = 'vein1|2026-12-20|0';
  clearCache();
  const c5first = chunkCells(seed, 5);
  const c0after = chunkCells(seed, 0);
  clearCache();
  const c0first = chunkCells(seed, 0);
  const c5after = chunkCells(seed, 5);
  assert.deepEqual(c0after, c0first);
  assert.deepEqual(c5first, c5after);
});

test('worked example: straight-down gems end in a cave-in', () => {
  const tileAt = (seed, row, col) => (col === 3 && row >= 1 && row <= 12 ? GEM(0) : T.DIRT);
  const st = createState('test', tileAt);
  for (let i = 0; i < 20; i++) {
    if (st.over) break;
    step(st, 2);
  }
  resolveCaveIn(st);
  assert.equal(st.score, 179);
  assert.equal(st.longest, 12);
  assert.equal(st.over, true);
});

test('worked example: two chains broken by a cave-in', () => {
  const tileAt = (seed, row, col) => {
    if (col !== 3) return T.DIRT;
    if (row >= 1 && row <= 6) return GEM(0);
    if (row === 7) return T.LAVA;
    if (row >= 8 && row <= 13) return GEM(0);
    if (row === 14) return T.LAVA;
    return T.DIRT;
  };
  const st = createState('test', tileAt);
  for (let i = 0; i < 20; i++) {
    if (st.over) break;
    step(st, 2);
  }
  resolveCaveIn(st);
  assert.equal(st.score, 64);
  assert.equal(st.over, true);
  assert.deepEqual(st.chains, [
    { color: 0, len: 6 },
    { color: 0, len: 6 },
  ]);
});

test('dirt keeps the chain; a different color or lava breaks it', () => {
  const tileAt = (seed, row, col) => {
    if (col !== 3) return T.DIRT;
    if (row === 1) return GEM(0);
    if (row === 2) return T.DIRT;
    if (row === 3) return GEM(0);
    if (row === 4) return GEM(1);
    if (row === 5) return T.LAVA;
    return T.DIRT;
  };
  const st = createState('test', tileAt);
  step(st, 2);
  step(st, 2);
  step(st, 2);
  assert.equal(st.chain.len, 2);
  assert.equal(st.score, 3);
  step(st, 2);
  assert.equal(st.chain.color, 1);
  assert.equal(st.chain.len, 1);
  assert.equal(st.score, 4);
  step(st, 2);
  assert.equal(st.chain.len, 0);
  assert.equal(st.chain.color, -1);
  assert.deepEqual(st.chains, [
    { color: 0, len: 2 },
    { color: 1, len: 1 },
  ]);
});

test('wall bump is free and not recorded', () => {
  const st = createState('vein1|bal|0');
  step(st, 0);
  step(st, 0);
  step(st, 0);
  assert.equal(st.col, 0);
  const energy = st.energy;
  const moves = st.moves.length;
  const ev = step(st, 0);
  assert.equal(ev[0].type, 'blocked');
  assert.equal(st.energy, energy);
  assert.equal(st.moves.length, moves);
  assert.equal(st.col, 0);
});

test('battery at energy 1 saves the run', () => {
  const tileAt = (seed, row, col) => (row === 1 && col === 3 ? T.BATTERY : T.DIRT);
  const st = createState('test', tileAt);
  st.energy = 1;
  step(st, 2);
  assert.equal(st.over, false);
  assert.equal(st.energy, CONFIG.batteryGain);
});

test('lava is never adjacent and safe start rows hold only dirt and gems', () => {
  const seeds = ['vein1|2026-12-20|0', 'vein1|2026-12-21|0', 'vein1|2027-01-01|0', 'vein1|bal|0'];
  for (const seed of seeds) {
    clearCache();
    assert.equal(getTile(seed, 0, 3), T.EMPTY);
    for (let row = 1; row <= CONFIG.safeRows; row++) {
      for (let col = 0; col < CONFIG.cols; col++) {
        const t = getTile(seed, row, col);
        assert.ok(t === T.DIRT || isGem(t), `safe row ${row} col ${col} tile ${t}`);
      }
    }
    for (let row = 0; row < 160; row++) {
      for (let col = 0; col < CONFIG.cols; col++) {
        if (getTile(seed, row, col) !== T.LAVA) continue;
        assert.notEqual(getTile(seed, row, col - 1), T.LAVA);
        assert.notEqual(getTile(seed, row, col + 1), T.LAVA);
        assert.notEqual(getTile(seed, row - 1, col), T.LAVA);
        assert.notEqual(getTile(seed, row + 1, col), T.LAVA);
      }
    }
  }
});

test('no move after the run ended', () => {
  const tileAt = (seed, row, col) => T.DIRT;
  const st = createState('test', tileAt);
  st.energy = 1;
  step(st, 2);
  assert.equal(st.over, true);
  const movesBefore = st.moves.length;
  const ev = step(st, 2);
  assert.deepEqual(ev, []);
  assert.equal(st.moves.length, movesBefore);
});

test('rock fall: input stays open, dodge survives, staying is crushed', () => {
  const tileAt = (seed, row, col) => (col === 3 && row >= 1 && row <= 12 ? GEM(0) : T.DIRT);
  // dodge sideways during the fall
  const dodger = createState('test', tileAt);
  let dodged = false;
  for (let i = 0; i < 20; i++) {
    if (dodger.over) break;
    const ev = step(dodger, 2);
    if (ev.some((e) => e.type === 'caveIn')) {
      const dev = step(dodger, 0);
      assert.ok(dev.length > 0, 'move accepted during a fall');
      dodged = true;
      break;
    }
  }
  resolveCaveIn(dodger);
  assert.equal(dodged, true);
  assert.equal(dodger.over, false);
  // stay in the column
  const stayer = createState('test', tileAt);
  let fell = false;
  for (let i = 0; i < 20; i++) {
    if (stayer.over) break;
    const ev = step(stayer, 2);
    if (ev.some((e) => e.type === 'caveIn')) {
      fell = true;
      break;
    }
  }
  resolveCaveIn(stayer);
  assert.equal(fell, true);
  assert.equal(stayer.over, true);
});

test('encodeMoves and decodeMoves round trip', () => {
  for (let len = 0; len <= 40; len++) {
    const arr = Array.from({ length: len }, (_, i) => (i * 7 + len) % 3);
    const enc = encodeMoves(arr);
    assert.deepEqual(decodeMoves(enc), arr);
  }
  assert.equal(encodeMoves([]), '0.');
  assert.deepEqual(decodeMoves('0.'), []);
});

test('simulate is invalid on malformed input', () => {
  const seed = 'vein1|bal|0';
  for (const bad of ['', 'abc', '1.A', '1.AQ', '3.AAAA', '1.AAA', 'x.AA', null, 42]) {
    const res = simulate(seed, bad);
    assert.equal(res.valid, false, `expected invalid for ${JSON.stringify(bad)}`);
  }
  assert.equal(simulate(seed, '2.AA').valid, true);
  assert.equal(simulate(seed, '4.AA').valid, true);
});

test('tutorial seed overrides', () => {
  clearCache();
  assert.equal(getTile(TUTORIAL_SEED, 1, 3), GEM(0));
  assert.equal(getTile(TUTORIAL_SEED, 2, 3), GEM(0));
  assert.equal(getTile(TUTORIAL_SEED, 3, 3), GEM(0));
  assert.equal(getTile(TUTORIAL_SEED, 3, 4), GEM(1));
  assert.equal(getTile(TUTORIAL_SEED, 4, 4), T.BATTERY);
});

test('multiplier thresholds', () => {
  assert.equal(multFor(1), 1);
  assert.equal(multFor(4), 1);
  assert.equal(multFor(5), 2);
  assert.equal(multFor(9), 2);
  assert.equal(multFor(10), 3);
  assert.equal(multFor(12), 3);
});

test('daily salt is deterministic and in range', () => {
  const a = dailySalt('2026-12-20');
  const b = dailySalt('2026-12-20');
  assert.equal(a, b);
  assert.ok(a >= 0 && a <= 8);
  assert.equal(dailySeed('2026-12-20', a), `vein1|2026-12-20|${a}`);
  const st = greedyRun(dailySeed('2026-12-20', a));
  assert.ok(st.score >= CONFIG.gate.greedyMin && st.score <= CONFIG.gate.greedyMax);
});
