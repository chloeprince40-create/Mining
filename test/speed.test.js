import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/engine/config.js';
import { T } from '../src/engine/gen.js';
import { createState, step, hasLegalMove } from '../src/engine/engine.js';

const GEM = (c) => T.GEM0 + c;

test('speed: single step digs two tiles when both legal', () => {
  const tileAt = (seed, row, col) => T.DIRT;
  const st = createState('speed1', tileAt);
  st.energy = 80;
  // collect a speed pick on the first tile to enable fast
  // place speed pick at (1,3)
  const sp = (seed, row, col) => (row === 1 && col === 3 ? T.SPEEDPICK : T.DIRT);
  const st2 = createState('speed2', sp);
  st2.energy = 80;
  // first move collects speed pick
  const ev1 = step(st2, 2);
  assert.ok(ev1.some(e => e.type === 'speedPick'), 'should collect speed pick');
  assert.ok(st2.fastUntil !== undefined, 'fastUntil should be set');
  const beforeMoves = st2.moves.length;
  const beforeRow = st2.row;
  // now a tap digs two tiles
  const ev2 = step(st2, 2);
  const moves = ev2.filter(e => e.type === 'move');
  assert.equal(moves.length, 2, 'should dig two tiles');
  assert.equal(st2.row, beforeRow + 2, 'miner should advance two rows');
  assert.equal(st2.moves.length, beforeMoves + 2, 'two moves recorded');
});

test('speed: stops after first tile if second is blocked (wall)', () => {
  // miner at col 0 boundary: left is wall. Speed tap left should only wall-bump (no move).
  const tileAt = (seed, row, col) => T.DIRT;
  const st = createState('speedwall', tileAt);
  st.energy = 80;
  // collect speed pick first by stepping down
  const sp = (seed, row, col) => (row === 1 && col === 3 ? T.SPEEDPICK : T.DIRT);
  const st2 = createState('speedwall2', sp);
  st2.energy = 80;
  step(st2, 2); // collect speed pick
  // move to left edge
  st2.col = 0;
  // tap left: wall -> blocked, no move, no second attempt
  const ev = step(st2, 0);
  assert.ok(ev.some(e => e.type === 'blocked'), 'wall bump');
  assert.equal(ev.filter(e => e.type === 'move').length, 0, 'no move recorded');
});

test('speed: rock hit counts as two hits', () => {
  const tileAt = (seed, row, col) => (row === 1 && col === 3 ? T.ROCK : T.DIRT);
  const st = createState('speedrock', tileAt);
  st.energy = 80;
  // force fast
  st.fastUntil = st.moves.length + 10;
  const ev = step(st, 2);
  const rh = ev.find(e => e.type === 'rockHit');
  assert.ok(rh, 'rock hit event');
  assert.equal(rh.hits, Math.min(rh.hp, 2), 'first fast hit counts as 2');
});

test('speed: fast hit breaks a rock that is one hit away', () => {
  const tileAt = (seed, row, col) => (row === 1 && col === 3 ? T.ROCK : T.DIRT);
  const st = createState('speedrock3', tileAt);
  st.energy = 80;
  // hit normally until one hit remains
  let rh;
  do {
    const ev = step(st, 2);
    rh = ev.find(e => e.type === 'rockHit');
  } while (rh && rh.hits < rh.hp - 1);
  // now fast: +2 should finish (hits was hp-1, +2 >= hp)
  st.fastUntil = st.moves.length + 10;
  const ev2 = step(st, 2);
  const rh2 = ev2.find(e => e.type === 'rockHit');
  assert.ok(rh2, 'fast hit event');
  assert.ok(rh2.hits >= rh2.hp, 'rock should break with +2');
  assert.ok(ev2.some(e => e.type === 'move'), 'miner moves onto broken rock');
});
