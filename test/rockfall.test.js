import test from 'node:test';
import assert from 'node:assert/strict';
import { pickRockfallCols, rockfallThreat, hasFreeColumn } from '../src/app/rockfall.js';

test('pickRockfallCols never occupies every column', () => {
  const cols = 7;
  for (let count = 0; count <= 10; count++) {
    for (let center = 0; center < cols; center++) {
      const state = { col: center };
      const picked = pickRockfallCols(state, count, []);
      const used = new Set(picked);
      assert.ok(used.size < cols, 'at least one column must stay free');
      assert.ok(picked.length <= cols - 1, 'cannot pick all columns');
    }
  }
});

test('pickRockfallCols keeps a free column even with occupied columns', () => {
  const occupied = [0, 1, 2, 3, 4, 5];
  const state = { col: 3 };
  const picked = pickRockfallCols(state, 3, occupied);
  assert.equal(picked.length, 0, 'no new fall when only one column free');
  const used = new Set([...occupied, ...picked]);
  assert.ok(used.size < 7);
});

test('rockfallThreat never requests all columns', () => {
  for (let d = 0; d <= 200; d += 5) {
    const t = rockfallThreat(d);
    assert.ok(t.count <= 6, 'count must leave one column free');
  }
});

test('rockfallThreat new balance numbers', () => {
  // calm top: no timed rockfall for depth < 16
  assert.equal(rockfallThreat(15).count, 0);
  assert.equal(rockfallThreat(15).interval, 9000);
  // count bands
  for (let d = 16; d <= 33; d++) assert.equal(rockfallThreat(d).count, 1, 'depth ' + d);
  for (let d = 34; d <= 51; d++) assert.equal(rockfallThreat(d).count, 2, 'depth ' + d);
  for (let d = 52; d <= 200; d++) assert.equal(rockfallThreat(d).count, 3, 'depth ' + d);
  // count never exceeds 3 up to 200
  for (let d = 0; d <= 200; d++) assert.ok(rockfallThreat(d).count <= 3, 'count cap at depth ' + d);
  // interval never below 3200
  for (let d = 0; d <= 200; d++) assert.ok(rockfallThreat(d).interval >= 3200, 'interval floor at depth ' + d);
  // interval at depth 45 at least 4500
  assert.ok(rockfallThreat(45).interval >= 4500);
  // sanity: interval values
  assert.equal(rockfallThreat(16).interval, 8000 - 16 * 70);
});

test('hasFreeColumn reports correctly', () => {
  assert.equal(hasFreeColumn([0, 1, 2], [3, 4, 5]), true);
  assert.equal(hasFreeColumn([0, 1, 2, 3, 4, 5, 6], []), false);
});
