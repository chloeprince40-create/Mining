import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/engine/config.js';
import { T, clearCache, chunkCells } from '../src/engine/gen.js';
import {
  createState,
  step,
  rockHpAt,
  magnetPull,
  useBomb,
} from '../src/engine/engine.js';
import { dailyMap, dailySalt, dailySeed } from '../src/engine/daily.js';
import { rockfallThreat } from '../src/app/rockfall.js';
import { chaseEnded, lavaStepDown, pushLavaBack, pushLavaBackClamped, lavaFollow, lavaGap, freezeUntil, isFrozen } from '../src/app/lava.js';

const GEM = (c) => T.GEM0 + c;

test('daily generation is deterministic across cache clears and repeated calls', () => {
  const dates = ['2026-12-20', '2026-12-21', '2027-01-01', '2027-02-14'];
  const layouts = new Map();
  for (const date of dates) {
    const a = dailyMap(date);
    const b = dailyMap(date);
    assert.deepEqual(a, b, `dailyMap should be stable for ${date}`);
    assert.equal(a.seed, dailySeed(date, a.salt));
    assert.equal(a.salt, dailySalt(date));
    assert.ok(a.salt >= 0 && a.salt <= 31, 'salt inside the search window');
    clearCache();
    const first = [...chunkCells(a.seed, 0), ...chunkCells(a.seed, 1)];
    clearCache();
    const second = [...chunkCells(a.seed, 0), ...chunkCells(a.seed, 1)];
    assert.deepEqual(first, second, `cells should not depend on cache state for ${date}`);
    layouts.set(date, first.join(','));
  }
  assert.equal(new Set(layouts.values()).size, dates.length, 'different dates should give different mines');
});

test('chain and score rules give exact numbers', () => {
  // 12 red gems straight down: 1+2+3+4 + 2*(5+6+7+8+9) + 3*(10+11+12) = 179,
  // plus the depth-10 milestone (+60).
  const red = (seed, row, col) => (col === 3 && row >= 1 && row <= 12 ? GEM(0) : T.DIRT);
  const st = createState('chain12', red);
  for (let i = 0; i < 12; i++) step(st, 2);
  assert.equal(st.score, 239);
  assert.equal(st.longest, 12);
  assert.equal(st.depth, 12);
  assert.equal(st.energy, 42, '50 start - 12 moves + 4 milestone energy');
  assert.equal(st.chain.len, 12);
  assert.equal(st.chain.color, 0);
  assert.equal(st.over, false);

  // 4-gem chain pays x1: 1+2+3+4 = 10.
  const four = (seed, row, col) => (col === 3 && row >= 1 && row <= 4 ? GEM(0) : T.DIRT);
  const s4 = createState('chain4', four);
  for (let i = 0; i < 4; i++) step(s4, 2);
  assert.equal(s4.score, 10);
  assert.equal(s4.longest, 4);
  assert.equal(s4.energy, 46);

  // 5th gem doubles to x2: 1+2+3+4+10 = 20.
  const five = (seed, row, col) => (col === 3 && row >= 1 && row <= 5 ? GEM(0) : T.DIRT);
  const s5 = createState('chain5', five);
  for (let i = 0; i < 5; i++) step(s5, 2);
  assert.equal(s5.score, 20);
  assert.equal(s5.longest, 5);

  // Colour switch closes the first chain; a rockfall closes the second.
  const mixed = (seed, row, col) => {
    if (col !== 3) return T.DIRT;
    if (row >= 1 && row <= 3) return GEM(0);
    if (row >= 4 && row <= 5) return GEM(1);
    if (row === 6) return T.ROCKFALL;
    return T.DIRT;
  };
  const sm = createState('chains', mixed);
  for (let i = 0; i < 6; i++) step(sm, 2);
  assert.equal(sm.score, 9, 'red 1+2+3 = 6 and blue 1+2 = 3');
  assert.deepEqual(sm.chains, [
    { color: 0, len: 3 },
    { color: 1, len: 2 },
  ]);
  assert.equal(sm.energy, 40, '5 moves cost 5 and rockfall costs 5');
  assert.equal(sm.chain.len, 0);
});

test('energy rules: start, battery cap and end at zero', () => {
  assert.equal(CONFIG.energyStart, 50);
  assert.equal(CONFIG.energyMax, 100);
  assert.equal(CONFIG.batteryGain, 50);

  const dirt = () => T.DIRT;
  const st = createState('energy-dirt', dirt);
  assert.equal(st.energy, 50);
  step(st, 2);
  step(st, 2);
  step(st, 2);
  assert.equal(st.energy, 47);
  assert.equal(st.depth, 3);

  const bat = (seed, row, col) => (row === 1 && col === 3 ? T.BATTERY : T.DIRT);
  const a = createState('bat-cap', bat);
  a.energy = 80;
  const evA = step(a, 2);
  assert.ok(evA.some((e) => e.type === 'battery'));
  assert.equal(a.energy, 100, 'cost 1 then +50 is capped at 100');
  assert.equal(a.over, false);

  const b = createState('bat-mid', bat);
  b.energy = 30;
  step(b, 2);
  assert.equal(b.energy, 79, '30 - 1 + 50');

  const c = createState('bat-low', bat);
  c.energy = 1;
  step(c, 2);
  assert.equal(c.energy, 50, 'battery at 1 energy saves the run');
  assert.equal(c.over, false);

  const d = createState('drain-zero', dirt);
  d.energy = 1;
  const evD = step(d, 2);
  assert.ok(evD.some((e) => e.type === 'end'));
  assert.equal(d.energy, 0);
  assert.equal(d.over, true);
  const movesBefore = d.moves.length;
  assert.deepEqual(step(d, 2), []);
  assert.equal(d.moves.length, movesBefore);
});

test('rock energy: each hit costs 2 and breaking it costs one more to step in', () => {
  const rock = (seed, row, col) => (row === 1 && col === 3 ? T.ROCK : T.DIRT);
  const st = createState('rock-cost', rock);
  const hp = rockHpAt('rock-cost', 1, 3);
  assert.ok(hp >= 2 && hp <= 4);
  for (let i = 1; i < hp; i++) {
    const ev = step(st, 2);
    assert.ok(ev.some((e) => e.type === 'blocked'));
    assert.equal(st.row, 0, 'miner stays until the rock breaks');
    assert.equal(st.energy, 50 - 2 * i);
  }
  const ev = step(st, 2);
  assert.ok(ev.some((e) => e.type === 'move'));
  assert.equal(st.row, 1);
  assert.equal(st.energy, 50 - 2 * hp - 1, 'final hit costs 2 and stepping in costs 1');
});

test('item effects: geode, doubler, magnet, bomb, ghost, speed pick and shield', () => {
  // Geode pays +50.
  const geode = createState('geode', (seed, row, col) => (row === 1 && col === 3 ? T.GEODE : T.DIRT));
  const evG = step(geode, 2);
  assert.ok(evG.some((e) => e.type === 'geode' && e.bonus === 50));
  assert.equal(geode.score, 50);
  assert.equal(geode.energy, 49);

  // Doubler doubles the next three gem scores.
  const doublerTiles = (seed, row, col) => {
    if (col !== 3) return T.DIRT;
    if (row === 1) return T.DOUBLER;
    if (row >= 2 && row <= 5) return GEM(0);
    return T.DIRT;
  };
  const doub = createState('doubler', doublerTiles);
  step(doub, 2);
  assert.equal(doub.doublerCharges, 3);
  const dblEvents = [];
  for (let i = 0; i < 4; i++) dblEvents.push(...step(doub, 2));
  assert.equal(dblEvents.filter((e) => e.type === 'doubled').length, 3);
  assert.equal(doub.doublerCharges, 0);
  assert.equal(doub.score, 16, '2 + 4 + 6 + 4');
  assert.equal(doub.energy, 45);

  // Magnet pulls only the current chain colour and scores like a normal gem.
  const magnet = createState('magnet-pull', (seed, row, col) => {
    if (row === 0 && col === 4) return GEM(0);
    if (row === 0 && col === 2) return GEM(1);
    return T.DIRT;
  });
  magnet.chain.color = 0;
  magnet.chain.len = 1;
  magnet.chain.value = 1;
  magnet.score = 1;
  const evM = magnetPull(magnet, 0, 4);
  assert.ok(evM.some((e) => e.type === 'magnetPull' && e.pts === 2));
  assert.equal(magnet.chain.len, 2);
  assert.equal(magnet.score, 3);
  assert.ok(magnet.mined.has(4), 'row 0 col 4 is mined');
  assert.deepEqual(magnetPull(magnet, 0, 2), [], 'other colour is not pulled');
  assert.equal(magnet.score, 3);

  // Bomb clears rocks in the 8 cells around the miner and is used up.
  const bombTiles = (seed, row, col) => {
    if (row === 1 && col === 3) return T.BOMB;
    if (row === 2 && (col === 3 || col === 4)) return T.ROCK;
    return T.DIRT;
  };
  const bomb = createState('bomb-use', bombTiles);
  step(bomb, 2);
  assert.equal(bomb.bombs, 1);
  assert.equal(bomb.energy, 49);
  const evB = useBomb(bomb);
  assert.ok(evB.some((e) => e.type === 'bombUse' && e.count === 2));
  assert.ok(evB.some((e) => e.type === 'bombClear' && e.count === 2));
  assert.equal(bomb.bombs, 0);
  assert.ok(bomb.mined.has(2 * 7 + 3));
  assert.ok(bomb.mined.has(2 * 7 + 4));
  assert.equal(bomb.energy, 49);
  assert.deepEqual(useBomb(bomb), [], 'no bomb left');

  // Ghost passes through rock with zero energy cost and no rock hit.
  const ghostTiles = (seed, row, col) => {
    if (row === 1 && col === 3) return T.GHOST;
    if (row >= 2 && col === 3) return T.ROCK;
    return T.DIRT;
  };
  const ghost = createState('ghost-use', ghostTiles);
  step(ghost, 2);
  assert.equal(ghost.energy, 49);
  assert.equal(ghost.ghostUntil, 13, '1 current move + 12 ghost moves');
  const evGh = step(ghost, 2);
  assert.ok(evGh.some((e) => e.type === 'move' && e.tile === T.ROCK));
  assert.equal(ghost.row, 2);
  assert.equal(ghost.energy, 49, 'no energy cost while ghost is active');
  assert.equal(ghost.rockHits.get(2 * 7 + 3) || 0, 0, 'rock is not hit');
  assert.ok(!ghost.mined.has(2 * 7 + 3), 'rock stays in place');

  // Speed pick: 16 fast taps dig two tiles each, the 17th digs one.
  const speedTiles = (seed, row, col) => (row === 1 && col === 3 ? T.SPEEDPICK : T.DIRT);
  const speed = createState('speed-use', speedTiles);
  step(speed, 2);
  assert.equal(speed.fastUntil, 33);
  assert.equal(speed.speedPick, 1);
  for (let i = 0; i < 16; i++) {
    const ev = step(speed, 2);
    assert.equal(ev.filter((e) => e.type === 'move').length, 2, 'fast tap ' + (i + 1));
  }
  assert.equal(speed.moves.length, 33);
  assert.equal(speed.row, 33);
  const ev17 = step(speed, 2);
  assert.equal(ev17.filter((e) => e.type === 'move').length, 1, '17th tap is single');
  assert.equal(speed.row, 34);
  assert.equal(speed.moves.length, 34);
  assert.equal(speed.score, 180, 'three depth milestones at rows 10, 20 and 30');
  assert.equal(speed.energy, 28, '50 - 1 collect - 32 fast tiles + 12 milestone - 1 single');

  // Shield absorbs a rockfall break and keeps the chain open.
  const shieldTiles = (seed, row, col) => {
    if (row === 1 && col === 3) return T.SHIELD;
    if (row === 2 && col === 3) return T.ROCKFALL;
    return T.DIRT;
  };
  const shield = createState('shield-use', shieldTiles);
  step(shield, 2);
  assert.equal(shield.shield, 1);
  assert.equal(shield.energy, 49);
  shield.chain.color = 0;
  shield.chain.len = 2;
  shield.chain.value = 3;
  shield.score = 3;
  const evS = step(shield, 2);
  assert.ok(evS.some((e) => e.type === 'shieldBlock'));
  assert.ok(!evS.some((e) => e.type === 'rockfall'));
  assert.equal(shield.shield, 0);
  assert.equal(shield.chain.len, 2, 'chain survives');
  assert.equal(shield.energy, 44, 'the rockfall tile still costs 5 energy');
  assert.equal(shield.score, 3);
});

test('rockfall per depth tier and rockfall tile rules', () => {
  const tiers = [
    [0, 0, 9000],
    [15, 0, 9000],
    [16, 1, 6880],
    [33, 1, 5690],
    [34, 2, 5620],
    [51, 2, 4430],
    [52, 3, 4360],
    [69, 3, 3200],
    [100, 3, 3200],
    [200, 3, 3200],
  ];
  for (const [depth, count, interval] of tiers) {
    const t = rockfallThreat(depth);
    assert.equal(t.count, count, 'count at depth ' + depth);
    assert.equal(t.interval, interval, 'interval at depth ' + depth);
  }

  const rf = (seed, row, col) => (row === 1 && col === 3 ? T.ROCKFALL : T.DIRT);
  const st = createState('rockfall-tile', rf);
  st.chain.color = 0;
  st.chain.len = 2;
  st.chain.value = 3;
  st.score = 3;
  const ev = step(st, 2);
  assert.ok(ev.some((e) => e.type === 'rockfall'));
  assert.ok(ev.some((e) => e.type === 'chainBreak' && e.color === 0 && e.len === 2));
  assert.equal(st.chain.len, 0);
  assert.equal(st.score, 3, 'rockfall does not take points');
  assert.equal(st.energy, 45, 'rockfall costs 5 energy');
});

test('chase mode ending: lava reaching the miner ends the run, energy keeps its own cause', () => {
  const tiles = () => T.DIRT;
  const st = createState('chase-lava', tiles);
  st.row = 4;
  st.depth = 4;
  st.energy = 50;
  let lavaRow = 0;
  for (let i = 0; i < 3; i++) {
    lavaRow = lavaStepDown(lavaRow, 1);
    assert.equal(chaseEnded(st, lavaRow), false, 'lava at row ' + lavaRow + ' is still above');
    assert.equal(st.over, false);
  }
  lavaRow = lavaStepDown(lavaRow, 1);
  assert.equal(lavaRow, 4);
  assert.equal(chaseEnded(st, lavaRow), true);
  assert.equal(st.over, true);
  assert.equal(st.lavaDeath, true);
  assert.equal(chaseEnded(st, lavaRow), false, 'an ended run is not ended twice');

  // A miner who keeps digging stays ahead of the lava.
  const run = createState('chase-run', tiles);
  run.row = 4;
  run.depth = 4;
  let lava = 0;
  for (let i = 0; i < 6; i++) {
    step(run, 2);
    lava = lavaStepDown(lava, 1);
    assert.equal(chaseEnded(run, lava), false, 'tick ' + (i + 1));
  }
  assert.equal(run.over, false);

  // Energy death in chase stays an energy death, not a lava death.
  const drained = createState('chase-energy', tiles);
  drained.row = 4;
  drained.depth = 4;
  drained.energy = 1;
  const ev = step(drained, 2);
  assert.ok(ev.some((e) => e.type === 'end'));
  assert.equal(drained.over, true);
  assert.equal(chaseEnded(drained, 99), false);
  assert.equal(drained.lavaDeath, undefined);

  // Push-back buys space and freeze pauses the lava clock.
  assert.equal(pushLavaBack(5, 2), 3);
  assert.equal(isFrozen(freezeUntil(1000, 3000), 2000), true);
  assert.equal(isFrozen(freezeUntil(1000, 3000), 4000), false);
});

test('chase follow rule with the real engine: lava follows digs and clamps at 6', () => {
  const dirt = () => T.DIRT;
  // Digging with the real step(): lava follows the miner row by row.
  const st = createState('chase-follow', dirt);
  st.row = 4;
  st.depth = 4;
  let lavaRow = 0;
  for (let i = 0; i < 20; i++) {
    const before = st.row;
    step(st, 2);
    lavaRow = lavaFollow(lavaRow, before, st.row);
    assert.ok(lavaGap(lavaRow, st.row) <= 5, 'gap after move ' + (i + 1));
    assert.equal(chaseEnded(st, lavaRow), false);
  }
  assert.equal(st.row, 24);
  assert.equal(lavaRow, 20);
  assert.equal(lavaGap(lavaRow, st.row), 4);

  // Idle: the timer closes the gap one row per step and ends the run.
  const idle = createState('chase-idle', dirt);
  idle.row = 4;
  idle.depth = 4;
  let lava = 0;
  for (let stepNo = 1; stepNo <= 4; stepNo++) {
    lava = lavaStepDown(lava, 1);
    const ended = chaseEnded(idle, lava);
    assert.equal(ended, stepNo === 4, 'timer step ' + stepNo);
  }
  assert.equal(idle.over, true);
  assert.equal(idle.lavaDeath, true);

  // Chain of 5 push back never lets the gap grow past 6.
  const pushed = pushLavaBackClamped(5, 10, 2, 6);
  assert.equal(lavaGap(pushed, 10), 6);

  // Follow + timer: digging every 1 s with the real engine stays alive.
  const digger = createState('chase-1s', dirt);
  digger.row = 4;
  digger.depth = 4;
  let digLava = 0;
  let now = 0;
  const interval = 1500;
  let nextAt = 3000 + interval;
  let dead = false;
  for (let sec = 1; sec <= 30; sec++) {
    now = sec * 1000;
    if (now >= nextAt) {
      digLava = lavaStepDown(digLava, 1);
      if (chaseEnded(digger, digLava)) { dead = true; break; }
      nextAt = now + interval;
    }
    const before = digger.row;
    step(digger, 2);
    assert.equal(digger.over, false);
    digLava = lavaFollow(digLava, before, digger.row);
    nextAt = now + interval;
    if (chaseEnded(digger, digLava)) { dead = true; break; }
  }
  assert.equal(dead, false);
  assert.equal(digger.over, false);
  assert.equal(lavaGap(digLava, digger.row), 4);
  assert.equal(digger.lavaDeath, undefined);
});
