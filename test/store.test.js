import test from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../src/app/store.js';

test('newPid returns distinct ids for separate tabs', () => {
  const a = store.newPid();
  const b = store.newPid();
  assert.notEqual(a, b);
  assert.match(a, /^[0-9a-f-]{36}$/i);
});