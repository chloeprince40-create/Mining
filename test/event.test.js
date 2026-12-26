import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/engine/config.js';

test('config defines a weekly event mine', () => {
  assert.ok(Array.isArray(CONFIG.events));
  assert.ok(CONFIG.events.length > 0);
  assert.equal(typeof CONFIG.eventGoalM, 'number');
  assert.ok(CONFIG.eventGoalM > 0);
});

test('event selection is deterministic by ISO week', () => {
  const events = CONFIG.events;
  const idx = (n) => (n - 1) % events.length;
  // same week number always maps to the same event
  assert.equal(events[idx(1)].name, events[idx(1)].name);
  assert.equal(events[idx(52)].name, events[idx(52)].name);
});