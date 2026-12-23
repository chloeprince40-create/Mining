import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/engine/config.js';
import { T } from '../src/engine/gen.js';
import { createState, step } from '../src/engine/engine.js';

test('speed: 16 fast taps double-step, 17th is single', () => {
  const tileAt = (seed, row, col) => (col === 3 ? (row <= 40 ? (row % 2 === 0 ? T.DIRT : T.DIRT) : T.DIRT) : T.DIRT);
  // simple flat dirt column
  const t = (seed, row, col) => T.DIRT;
  const st = createState('speedbudget', t);
  st.energy = 1000;
  // collect speed pick on first tile
  const sp = (seed, row, col) => (row === 1 && col === 3 ? T.SPEEDPICK : T.DIRT);
  const st2 = createState('speedbudget2', sp);
  st2.energy = 1000;
  step(st2, 2); // collect
  // 16 fast taps should each dig 2
  for (let i = 0; i < 16; i++) {
    const ev = step(st2, 2);
    const moves = ev.filter(e => e.type === 'move');
    assert.equal(moves.length, 2, 'tap ' + (i + 1) + ' should double-step');
  }
  // 17th tap single
  const ev17 = step(st2, 2);
  const moves17 = ev17.filter(e => e.type === 'move');
  assert.equal(moves17.length, 1, '17th tap should be single');
});

test('speed: single step digs two tiles when both legal', () => {
  const sp = (seed, row, col) => (row === 1 && col === 3 ? T.SPEEDPICK : T.DIRT);
  const st = createState('speed1', sp);
  st.energy = 80;
  step(st, 2); // collect
  const beforeRow = st.row;
  const ev = step(st, 2);
  const moves = ev.filter(e => e.type === 'move');
  assert.equal(moves.length, 2, 'should dig two tiles');
  assert.equal(st.row, beforeRow + 2, 'miner should advance two rows');
});

test('speed: stops after first tile if second is blocked (wall)', () => {
  const sp = (seed, row, col) => (row === 1 && col === 3 ? T.SPEEDPICK : T.DIRT);
  const st = createState('speedwall2', sp);
  st.energy = 80;
  step(st, 2); // collect
  st.col = 0;
  const ev = step(st, 0);
  assert.ok(ev.some(e => e.type === 'blocked'), 'wall bump');
  assert.equal(ev.filter(e => e.type === 'move').length, 0, 'no move recorded');
});

test('speed: rock hit counts as two hits', () => {
  const tileAt = (seed, row, col) => (row === 1 && col === 3 ? T.ROCK : T.DIRT);
  const st = createState('speedrock', tileAt);
  st.energy = 80;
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
  let rh;
  do {
    const ev = step(st, 2);
    rh = ev.find(e => e.type === 'rockHit');
  } while (rh && rh.hits < rh.hp - 1);
  st.fastUntil = st.moves.length + 10;
  const ev2 = step(st, 2);
  const rh2 = ev2.find(e => e.type === 'rockHit');
  assert.ok(rh2, 'fast hit event');
  assert.ok(rh2.hits >= rh2.hp, 'rock should break with +2');
  assert.ok(ev2.some(e => e.type === 'move'), 'miner moves onto broken rock');
});
