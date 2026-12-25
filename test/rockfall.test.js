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

test('hasFreeColumn reports correctly', () => {
  assert.equal(hasFreeColumn([0, 1, 2], [3, 4, 5]), true);
  assert.equal(hasFreeColumn([0, 1, 2, 3, 4, 5, 6], []), false);
});
