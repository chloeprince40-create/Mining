import test from 'node:test';
import assert from 'node:assert/strict';
import { pickContrastAccent } from '../src/app/render.js';

test('contrast: close colours pick cyan or magenta', () => {
  const self = { suit: '#4a74b8', helmet: '#ffe06a' };
  const opp = { suit: '#4a74b8', helmet: '#ffe06a' };
  const accent = pickContrastAccent(self, opp);
  assert.ok(accent === '#00e5ff' || accent === '#ff4fd8', 'should pick cyan or magenta');
});

test('contrast: distinct colours keep opponent helmet', () => {
  const self = { suit: '#4a74b8', helmet: '#ffe06a' };
  const opp = { suit: '#e4572e', helmet: '#7cff6b' };
  const accent = pickContrastAccent(self, opp);
  assert.equal(accent, '#7cff6b');
});

test('contrast: handles missing colors', () => {
  const accent = pickContrastAccent(null, null);
  assert.ok(typeof accent === 'string' && accent.startsWith('#'));
});

// colour serialisation via store with mocked localStorage
test('store: colors persist through load/save', async () => {
  const mem = {};
  global.localStorage = {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: (k) => { delete mem[k]; },
  };
  const store = await import('../src/app/store.js');
  const s = store.load();
  s.colors = { skin: '#8d5524', suit: '#27ae60', suitDark: '#1e8449', helmet: '#7cff6b', helmetDark: '#27ae60', lamp: '#fff9d6', lampCore: '#ffde5c' };
  store.save(s);
  const s2 = store.load();
  assert.equal(s2.colors.suit, '#27ae60');
  assert.equal(s2.colors.skin, '#8d5524');
  delete global.localStorage;
});
