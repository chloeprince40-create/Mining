import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/engine/config.js';
import { rng, h01 } from '../src/engine/rng.js';
import { T, getTile, chunkCells, clearCache, TUTORIAL_SEED, isGem } from '../src/engine/gen.js';
import { createState, step, simulate, encodeMoves, decodeMoves, multFor, resolveCaveIn, hasLegalMove, magnetPull, useBomb } from '../src/engine/engine.js';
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
    'vein1|2026-12-20|0': 'f6515c14',
    'vein1|2026-12-21|0': '7ab5d5de',
    'vein1|2027-01-01|0': '712e14c6',
    'vein1|bal|0': '44e6318d',
    'vein1|tutorial|0': '7a272157',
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

test('worked example: straight-down gems build one chain and the run keeps going', () => {
  const tileAt = (seed, row, col) => (col === 3 && row >= 1 && row <= 12 ? GEM(0) : T.DIRT);
  const st = createState('test', tileAt);
  for (let i = 0; i < 20; i++) {
    if (st.over) break;
    step(st, 2);
  }
  resolveCaveIn(st);
  assert.equal(st.score, 299); // 179 gem points + 120 depth milestone bonus (50m,100m)
  assert.equal(st.longest, 12);
  assert.equal(st.depth, 20);
  assert.equal(st.over, false, 'no cave-in: only energy or being stuck ends a run');
  assert.equal(st.energy, CONFIG.energyStart - 12);

});

test('worked example: two chains broken by rockfall', () => {
  const tileAt = (seed, row, col) => {
    if (col !== 3) return T.DIRT;
    if (row >= 1 && row <= 6) return GEM(0);
    if (row === 7) return T.ROCKFALL;
    if (row >= 8 && row <= 13) return GEM(0);
    if (row === 14) return T.ROCKFALL;
    return T.DIRT;
  };
  const st = createState('test', tileAt);
  for (let i = 0; i < 20; i++) {
    if (st.over) break;
    step(st, 2);
  }
  resolveCaveIn(st);
  assert.equal(st.score, 184); // 64 gem points + 120 depth milestone bonus (50m,100m)
  assert.equal(st.over, false);
  assert.equal(st.energy, CONFIG.energyStart - 20);
  assert.deepEqual(st.chains, [
    { color: 0, len: 6 },
    { color: 0, len: 6 },
  ]);
});

test('dirt keeps the chain; a different color or rockfall breaks it', () => {
  const tileAt = (seed, row, col) => {
    if (col !== 3) return T.DIRT;
    if (row === 1) return GEM(0);
    if (row === 2) return T.DIRT;
    if (row === 3) return GEM(0);
    if (row === 4) return GEM(1);
    if (row === 5) return T.ROCKFALL;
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

test('rockfall is never adjacent and safe start rows hold only dirt and gems', () => {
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
        if (getTile(seed, row, col) !== T.ROCKFALL) continue;
        assert.notEqual(getTile(seed, row, col - 1), T.ROCKFALL);
        assert.notEqual(getTile(seed, row, col + 1), T.ROCKFALL);
        assert.notEqual(getTile(seed, row - 1, col), T.ROCKFALL);
        assert.notEqual(getTile(seed, row + 1, col), T.ROCKFALL);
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

test('rocks take multiple hits, cost energy per hit, and keep the miner in place until broken', () => {
  const tileAt = (seed, row, col) => (row === 1 && col === 3 ? T.ROCK : T.DIRT);
  const st = createState('rock', tileAt);
  const e0 = st.energy;
  let hits = 0;
  let hp = 0;
  let moved = false;
  while (!moved && hits < 10) {
    const ev = step(st, 2);
    const hit = ev.find((e) => e.type === 'rockHit');
    if (hit) {
      hits = hit.hits;
      hp = hit.hp;
      if (hit.hits < hit.hp) {
        assert.equal(st.row, 0, 'miner stays in place until rock breaks');
        assert.ok(ev.some((e) => e.type === 'blocked'));
        assert.equal(st.moves.length, 0);
      } else {
        assert.ok(ev.some((e) => e.type === 'move'));
        moved = true;
      }
    } else if (ev.some((e) => e.type === 'move')) {
      moved = true;
    }
  }
  assert.ok(moved, 'rock eventually breaks');
  assert.ok(hits >= 2 && hits <= 4, 'rock hp in 2-4 range');
  assert.equal(hits, hp);
  assert.equal(st.row, 1);
  assert.equal(st.moves.length, 1);
  assert.equal(st.energy, e0 - CONFIG.cost.rock * hits - CONFIG.cost.empty);
});

test('daily mines never emit cave-ins, events or removed tiles', () => {
  const allowed = new Set([T.EMPTY, T.DIRT, T.ROCK, T.ROCKFALL, T.BATTERY, T.GEM0, T.GEM1, T.GEODE, T.HARDROCK, T.SHIELD, T.MAGNET, T.DOUBLER, T.BOMB, T.SPEEDPICK, T.GHOST, T.CANDLE]);
  for (const seed of ['vein1|2026-12-20|5', 'vein1|2026-12-21|13', 'vein1|2027-01-01|9']) {
    clearCache();
    const st = createState(seed);
    let guard = 0;
    while (!st.over && guard < 2000) {
      const before = st.energy;
      let progressed = false;
      for (const d of [2, 0, 1]) {
        const ev = step(st, d);
        assert.ok(!ev.some((e) => e.type === 'eventWarning' || e.type === 'eventStart' || e.type === 'caveIn' || e.type === 'rockFall'));
        if (ev.some((e) => e.type === 'move')) { progressed = true; break; }
      }
      if (!progressed) break;
      if (st.energy > before) assert.ok(st.energy <= CONFIG.energyMax);
      guard++;
    }
    // run may end by energy, blockage, or get stuck in this greedy path
    assert.equal(st.pendingCaveIns.length, 0);
    assert.equal(st.cracks.length, 0);
  }
  for (let row = 0; row < 120; row++) {
    for (let col = 0; col < CONFIG.cols; col++) {
      const t = getTile('vein1|2026-12-20|5', row, col);
      assert.ok(allowed.has(t), `unexpected tile ${t} at ${row},${col}`);
    }
  }
});

test('hasLegalMove never falsely locks during a long run at depth', () => {
  const tileAt = (seed, row, col) => {
    if (col === 3) return T.BATTERY;
    return T.DIRT;
  };
  const st = createState('longrun', tileAt);
  let moves = 0;
  let maxDepth = 0;
  while (!st.over && moves < 400) {
    assert.equal(hasLegalMove(st), true, 'false lock at depth ' + st.depth + ' after ' + moves + ' moves');
    let progressed = false;
    for (const d of [2, 0, 1]) {
      const ev = step(st, d);
      if (Array.isArray(ev) && ev.some((e) => e.type === 'move')) { progressed = true; break; }
    }
    assert.equal(progressed, true, 'no move recorded despite hasLegalMove at depth ' + st.depth);
    moves++;
    if (st.depth > maxDepth) maxDepth = st.depth;
  }
  assert.ok(moves >= 200, 'run too short: ' + moves + ' moves');
  assert.ok(maxDepth >= 100, 'did not reach depth: ' + maxDepth);
});

test('hasLegalMove is false when rocks surround the miner and energy cannot pay for a hit', () => {
  const tileAt = (seed, row, col) => {
    if (row === 0 && (col === 2 || col === 4)) return T.ROCK;
    if (row === 1 && col === 3) return T.ROCK;
    return T.DIRT;
  };
  const st = createState('blocked', tileAt);
  st.energy = 1;
  assert.equal(hasLegalMove(st), false);
  st.energy = 2;
  assert.equal(hasLegalMove(st), true);
});

test('hitting a rock with too little energy ends the run', () => {
  const tileAt = (seed, row, col) => (row === 1 && col === 3 ? T.ROCK : (row === 0 ? T.EMPTY : T.DIRT));
  const st = createState('drain', tileAt);
  st.energy = 1;
  const ev = step(st, 2);
  assert.ok(ev.some((e) => e.type === 'end'));
  assert.equal(st.over, true);
  assert.equal(st.energy, 0, 'energy is clamped to zero on death');
  assert.equal(st.row, 0, 'the miner never moves onto the rock');
});

test('burst taps keep state valid and never lock silently', () => {
  const st = createState('burst', (seed, row, col) => (row < 5 ? T.DIRT : (col % 2 === 0 ? T.ROCK : T.DIRT)));
  for (let i = 0; i < 80; i++) {
    if (st.over) break;
    const dir = i % 3 === 0 ? 0 : (i % 3 === 1 ? 1 : 2);
    try { step(st, dir); } catch (e) { throw new Error('step threw: ' + e.message); }
    if (!st.over) assert.ok(hasLegalMove(st), 'no legal move while alive at move ' + i);
  }
  assert.equal(typeof st.over, 'boolean');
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
  assert.ok(a >= 0 && a <= 31);
  assert.equal(dailySeed('2026-12-20', a), `vein1|2026-12-20|${a}`);
  const st = greedyRun(dailySeed('2026-12-20', a));
  assert.ok(st.score >= CONFIG.gate.greedyMin && st.score <= CONFIG.gate.greedyMax);
});

test('rock cost: energy is charged per hit and the rock opens on the final hit', () => {
  const tileAt = (seed, row, col) => (row === 1 && col === 3 ? T.ROCK : (row === 0 ? T.EMPTY : T.DIRT));
  const st = createState('vanish', tileAt);
  const e0 = st.energy;
  let hits = 0;
  let hp = 0;
  while (st.row === 0 && hits < 10) {
    const ev = step(st, 2);
    const hit = ev.find((e) => e.type === 'rockHit');
    if (hit) { hits = hit.hits; hp = hit.hp; }
    else break;
  }
  assert.equal(st.row, 1);
  assert.equal(st.col, 3);
  assert.ok(hits >= 2 && hits <= 4);
  assert.equal(hits, hp);
  assert.equal(st.energy, e0 - CONFIG.cost.rock * hits - CONFIG.cost.empty);
});


test('magnetPull pulls only the chain colour and scores like a gem', () => {
  const tileAt = (seed, row, col) => {
    if (row === 0 && col === 4) return T.GEM0;
    if (row === 0 && col === 2) return T.GEM1;
    return T.DIRT;
  };
  const st = createState('test', tileAt);
  st.row = 0; st.col = 3;
  st.chain.color = 0; st.chain.len = 1;
  const before = st.score;
  const evSame = magnetPull(st, 0, 4);
  assert.ok(evSame.some((e) => e.type === 'magnetPull'), 'same colour should pull');
  assert.ok(st.mined.has(0 * 7 + 4));
  assert.ok(st.score > before);
  const evOther = magnetPull(st, 0, 2);
  assert.equal(evOther.length, 0, 'other colour should not pull');
  assert.ok(!st.mined.has(0 * 7 + 2));
});


test('bomb: not consumed when no rock in range', () => {
  const tileAt = (seed, row, col) => (row === 1 && col === 3 ? T.BOMB : T.DIRT);
  const st = createState('bombnone', tileAt);
  st.energy = 80;
  step(st, 2); // collect bomb
  assert.equal(st.bombs, 1);
  const ev = useBomb(st);
  assert.ok(ev.some((e) => e.type === 'bombNoTarget'));
  assert.equal(st.bombs, 1, 'bomb stays armed');
});

test('bomb: consumed when rocks in range', () => {
  const tileAt = (seed, row, col) => {
    if (row === 1 && col === 3) return T.BOMB;
    if (row === 2 && col === 3) return T.ROCK;
    return T.DIRT;
  };
  const st = createState('bombrock', tileAt);
  st.energy = 80;
  step(st, 2); // collect bomb (miner at row1)
  // move down next to rock
  step(st, 2); // breaks? rock may take hits; ensure adjacent
  // place bomb count reset not needed
  st.bombs = 1;
  const before = st.bombs;
  const ev = useBomb(st);
  assert.ok(ev.some((e) => e.type === 'bombClear'));
  assert.equal(st.bombs, before - 1);
});

test('ghost: pass-through and zero energy', () => {
  const tileAt = (seed, row, col) => (row === 1 && col === 3 ? T.GHOST : (row === 2 && col === 3 ? T.ROCK : T.DIRT));
  const st = createState('ghostpass', tileAt);
  st.energy = 50;
  step(st, 2); // collect ghost
  assert.ok(st.ghostUntil > st.moves.length);
  const e0 = st.energy;
  const hpBefore = st.rockHits.get(2 * 7 + 3) || 0;
  // move into rock while ghost active
  const ev = step(st, 2);
  assert.ok(ev.some((e) => e.type === 'move'), 'miner passes through rock');
  assert.equal(st.energy, e0, 'zero energy cost while ghost');
  const hpAfter = st.rockHits.get(2 * 7 + 3) || 0;
  assert.equal(hpAfter, hpBefore, 'rock hits unchanged');
});

function approachUnderRockfall(st) {
  step(st, 0); // left to col 2
  step(st, 2); // down
  step(st, 2); // down
  step(st, 2); // down to row 3, col 2
}

test('sand rock: overhead rockfall drops when miner moves under it', () => {
  const tileAt = (seed, row, col) => (row === 2 && col === 3 ? T.ROCKFALL : T.DIRT);
  const st = createState('sand', tileAt);
  st.energy = 100;
  approachUnderRockfall(st);
  const eBefore = st.energy;
  const ev = step(st, 1); // right to row 3, col 3, under the rockfall
  assert.ok(ev.some((e) => e.type === 'rockFall'), 'drop event fired');
  assert.equal(st.energy, eBefore - 6, 'move plus rockfall costs 6 energy');
  assert.equal(st.tileAt(st.seed, 2, 3), T.ROCK, 'settles as a normal rock');
});

test('sand rock: shield blocks the drop damage', () => {
  const tileAt = (seed, row, col) => (row === 2 && col === 3 ? T.ROCKFALL : T.DIRT);
  const st = createState('sandshield', tileAt);
  st.energy = 100;
  st.shield = 1;
  approachUnderRockfall(st);
  const eBefore = st.energy;
  step(st, 1);
  assert.equal(st.energy, eBefore - 1, 'shield blocks drop but move costs 1');
  assert.equal(st.shield, 0, 'shield consumed');
  assert.equal(st.tileAt(st.seed, 2, 3), T.ROCK, 'rock still lands');
});

test('ghost keeps hasLegalMove true even when surrounded by rocks', () => {
  const tileAt = (seed, row, col) => {
    if (row === 0 && (col === 2 || col === 4)) return T.ROCK;
    if (row === 1 && col === 3) return T.ROCK;
    return T.DIRT;
  };
  const st = createState('ghostlegal', tileAt);
  st.energy = 0;
  st.ghostUntil = 100;
  assert.equal(hasLegalMove(st), true);
});
