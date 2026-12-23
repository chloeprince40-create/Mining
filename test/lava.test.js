import test from 'node:test';
import assert from 'node:assert/strict';
import { createState } from '../src/engine/engine.js';

class El {
  constructor() { this.classList = { add(){}, remove(){}, toggle(){}, contains(){return false;} }; this.style = {}; this.innerHTML = ''; this.textContent = ''; }
  addEventListener() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 320, height: 568 }; }
  getContext() { return ctx; }
  appendChild() {}
  removeChild() {}
  querySelector() { return new El(); }
  querySelectorAll() { return []; }
  closest() { return null; }
}
const ctx = {
  clearRect() {}, createLinearGradient() { return { addColorStop() {} }; }, fillRect() {},
  save() {}, restore() {}, rotate() {}, translate() {}, scale() {}, beginPath() {}, arc() {},
  ellipse() {}, fill() {}, stroke() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, closePath() {}, roundRect() {},
  fillText() {}, strokeRect() {}, strokeText() {}, setTransform() {}, drawImage() {},
  createRadialGradient() { return { addColorStop() {} }; }, canvas: null,
};
const canvas = new El();
canvas.width = 320; canvas.height = 568; canvas.clientWidth = 320;
ctx.canvas = canvas;

const elements = new Map();
function $(id) {
  if (!elements.has(id)) elements.set(id, new El());
  return elements.get(id);
}
globalThis.document = {
  readyState: 'complete',
  documentElement: { style: {} },
  createElement: (tag) => (tag === 'canvas' ? canvas : new El()),
  getElementById: (id) => $(id),
  querySelector: () => new El(),
  querySelectorAll: () => [],
  addEventListener: () => {},
};
globalThis.window = {
  innerWidth: 320, innerHeight: 568, devicePixelRatio: 1,
  addEventListener: () => {}, matchMedia: () => ({ matches: false }),
  safeAreaInsets: { top: 0 }, location: { href: 'http://localhost/' },
};
Object.defineProperty(globalThis, 'navigator', { value: { vibrate: () => {} }, writable: true, configurable: true });
globalThis.localStorage = {
  _data: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._data, k) ? this._data[k] : null; },
  setItem(k, v) { this._data[k] = String(v); },
  removeItem(k) { delete this._data[k]; },
};

let now = 1000;
globalThis.performance = { now: () => now };
globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: { getRandomValues: (a) => { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); return a; }, randomUUID: () => '00000000-0000-4000-8000-000000000000' }, writable: true, configurable: true });
globalThis.Intl = globalThis.Intl || { DateTimeFormat: () => ({ resolvedOptions: () => ({ locale: 'en-US' }) }) };
globalThis.setInterval = () => 0;
globalThis.clearTimeout = () => {};
globalThis.setTimeout = (cb, d) => { return 0; };
globalThis.clearInterval = () => {};

let rafCb = null;
globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
globalThis.cancelAnimationFrame = () => {};

function makeRenderer() {
  return {
    tick() {}, draw() {},
    notifyMove() {}, notifyGem() {}, notifyShake() {}, notifyScorePop() {},
    notifyRockFall() {}, notifyShieldPop() {}, notifyFloat() {}, notifyLavaDeath() {},
    gems: [], rockFalls: [], scorePops: [], particles: [], moveAnim: null,
    playerVisual: { row: 0, col: 3, t: 1 },
  };
}

function runFrame(t) {
  now = t;
  if (rafCb) rafCb(t);
}

test('stopping at the start kills around 6 to 7 seconds', async () => {
  await import('../src/app/main.js');
  const renderer = makeRenderer();
  globalThis.__setRenderer(renderer);
  const state = createState('vein1|bal|0');
  state.energy = 1000;
  now = 1000;
  globalThis.stopLoop && globalThis.stopLoop();
  globalThis.__setGame({ state, practice: true, tutorial: false, moves: [], lastDownAt: now, lavaRow: state.row - 4 });
  globalThis.__setMode('play');
  globalThis.__resetMoveQueue();
  globalThis.startLoop();
  let t = now;
  while (!state.over && t - 1000 < 9000) {
    t += 100;
    runFrame(t);
  }
  const elapsed = t - 1000;
  assert.ok(state.over, 'should die when standing still');
  assert.ok(elapsed >= 5500 && elapsed <= 8000, 'death window ' + elapsed + 'ms');
});

test('steady digging is never caught', async () => {
  const renderer = makeRenderer();
  globalThis.__setRenderer(renderer);
  const state = createState('vein1|bal|0');
  state.energy = 100000;
  now = 1000;
  globalThis.stopLoop && globalThis.stopLoop();
  globalThis.__setGame({ state, practice: true, tutorial: false, moves: [], lastDownAt: now, lavaRow: state.row - 4 });
  globalThis.__setMode('play');
  globalThis.__resetMoveQueue();
  globalThis.startLoop();
  let t = now;
  const end = now + 30000;
  while (t < end && !state.over) {
    t += 200;
    now = t;
    globalThis.__applyMove(2);
    state.energy = 1000;
    runFrame(t);
  }
  assert.equal(state.over, false, 'should stay alive while digging');
});

test('deeper gives a shorter window', async () => {
  const renderer = makeRenderer();
  globalThis.__setRenderer(renderer);
  const state = createState('vein1|bal|0');
  state.energy = 1000;
  state.depth = 30;
  state.row = 30;
  now = 1000;
  globalThis.stopLoop && globalThis.stopLoop();
  globalThis.__setGame({ state, practice: true, tutorial: false, moves: [], lastDownAt: now, lavaRow: state.row - 4 });
  globalThis.__setMode('play');
  globalThis.__resetMoveQueue();
  globalThis.startLoop();
  let t = now;
  while (!state.over && t - 1000 < 6000) {
    t += 100;
    runFrame(t);
  }
  const elapsed = t - 1000;
  assert.ok(state.over, 'should die');
  assert.ok(elapsed < 6000 && elapsed > 3500, 'deeper death sooner: ' + elapsed);
});

test('moving down resets the creep', async () => {
  const renderer = makeRenderer();
  globalThis.__setRenderer(renderer);
  const state = createState('vein1|bal|0');
  state.energy = 1000;
  now = 1000;
  globalThis.stopLoop && globalThis.stopLoop();
  globalThis.__setGame({ state, practice: true, tutorial: false, moves: [], lastDownAt: now, lavaRow: state.row - 4 });
  globalThis.__setMode('play');
  globalThis.__resetMoveQueue();
  globalThis.startLoop();
  const start = now;
  let t = start + 3000;
  runFrame(t);
  state.mined.add((state.row + 1) * 7 + state.col);
  state.energy = 1000;
  globalThis.__applyMove(2);
  state.energy = 1000;
  let t2 = t;
  while (t2 - start < 7000 && !state.over) {
    t2 += 200;
    runFrame(t2);
  }
  assert.equal(state.over, false, 'down move should reset creep');
});

test('shield absorbs a lava hit', async () => {
  const renderer = makeRenderer();
  globalThis.__setRenderer(renderer);
  const state = createState('vein1|bal|0');
  state.energy = 1000;
  state.shield = 1;
  now = 1000;
  globalThis.stopLoop && globalThis.stopLoop();
  globalThis.__setGame({ state, practice: true, tutorial: false, moves: [], lastDownAt: now, lavaRow: state.row - 4 });
  globalThis.__setMode('play');
  globalThis.__resetMoveQueue();
  globalThis.startLoop();
  let t = now;
  while (t - 1000 < 7000 && !state.over) {
    t += 100;
    runFrame(t);
  }
  assert.equal(state.shield, 0, 'shield should be consumed');
  assert.equal(state.over, false, 'shield should prevent death');
});
