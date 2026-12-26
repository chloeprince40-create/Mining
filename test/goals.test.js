import test from 'node:test';
import assert from 'node:assert/strict';
import { pickGoal, updateGoalProgress, GOAL_REWARD } from '../src/app/goals.js';

test('pickGoal returns a goal with progress 0', () => {
  const g = pickGoal('seed1');
  assert.ok(g.type);
  assert.equal(g.progress, 0);
  assert.equal(g.done, false);
  assert.equal(g.ore, GOAL_REWARD);
});

test('every goal label has a real colour or item name', () => {
  for (let i = 0; i < 200; i++) {
    const g = pickGoal('vein1|goal|' + i);
    assert.ok(g.label && !g.label.includes('undefined'), 'label for seed ' + i + ': ' + g.label);
  }
});

test('row goal completes at target', () => {
  const g = pickGoal('seed1');
  // force row goal
  const goal = { type: 'row', target: 2, progress: 0, done: false, ore: GOAL_REWARD };
  const game = { state: { depth: 2 } };
  const done = updateGoalProgress(goal, game, []);
  assert.equal(done, true);
  assert.equal(goal.done, true);
});

test('gem goal counts gem events', () => {
  const goal = { type: 'gems', target: 2, progress: 0, done: false, ore: GOAL_REWARD };
  const game = { state: { depth: 1 } };
  updateGoalProgress(goal, game, [{ type: 'gem' }]);
  assert.equal(goal.progress, 1);
  const done = updateGoalProgress(goal, game, [{ type: 'gem' }]);
  assert.equal(done, true);
});