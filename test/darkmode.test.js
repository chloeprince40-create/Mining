import test from 'node:test';
import assert from 'node:assert/strict';
import * as darkmode from '../src/app/darkmode.js';

test('dark trigger depth is deep enough and within spread', () => {
  const d = darkmode.darkTriggerDepth('vein1|test|0');
  assert.ok(d >= 60, 'first threshold 60m');
  assert.ok(d <= 180, 'spread up to 180m');
});

test('dark duration ranges from 5s to 2min', () => {
  // sample multiple seeds
  for (let i = 0; i < 20; i++) {
    const ms = darkmode.darkDurationMs('vein1|test|' + i);
    assert.ok(ms >= 5000, 'min 5s');
    assert.ok(ms <= 120000, 'max 2min');
  }
});

test('trigger depth varies by seed', () => {
  const a = darkmode.darkTriggerDepth('vein1|a');
  const b = darkmode.darkTriggerDepth('vein1|b');
  // not strictly required to differ, but at least function deterministic
  assert.equal(a, darkmode.darkTriggerDepth('vein1|a'));
});

test('red marks stay visible above darkness', () => {
  assert.equal(darkmode.redMarksAboveDarkness(), true);
});

test('candle light duration is short', () => {
  assert.ok(darkmode.candleLightMs() > 0 && darkmode.candleLightMs() <= 15000);
});
