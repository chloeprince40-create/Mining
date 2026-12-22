import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, resolveCaveIn } from '../src/engine/engine.js';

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
  fillText() {}, strokeRect() {}, strokeText() {}, setTransform() {}, drawImage(...args) {
    if (args[0] === undefined || args[0] === null) throw new Error('drawImage undefined sprite');
  },
  createRadialGradient() { return { addColorStop() {} }; },
  canvas: null,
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
const timers = [];
globalThis.setTimeout = (cb, delay) => { timers.push({ cb, delay }); return timers.length; };
globalThis.clearTimeout = () => {};
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};

test('cave-in hit at row 40 opens dead screen within fall + 0.6s, not a second fall', async () => {
  await import('../src/app/main.js');
  const renderer = {
    tick() {}, draw() {},
    notifyMove() {}, notifyGem() {}, notifyShake() {}, notifyScorePop() {}, notifyRockFall() {},
    gems: [], rockFalls: [], moveAnim: null, playerVisual: { row: 40, col: 3, t: 1 },
  };
  globalThis.__setRenderer(renderer);
  const state = { seed: 'x', row: 40, col: 3, over: false, caveIn: true, pendingCaveIns: [], moves: [], chains: [], chain: { color: -1, len: 0 }, depth: 40, energy: 0, score: 0, longest: 0 };
  globalThis.__setGame({ state, practice: true, tutorial: false, moves: [], _caveInFall: null });
  globalThis.__setMode('play');
  const fallStart = 1000;
  const dur = Math.max(650, (40 + 2) * 90) + 100;
  const game = globalThis.__getMoveQueue && null;
  // access game via global not exported; reconstruct _caveInFall on the stored game is not reachable, so set through a side channel:
  // Instead, call __setGame again with _caveInFall.
  globalThis.__setGame({ state, practice: true, tutorial: false, moves: [], _caveInFall: { start: fallStart, dur, row: 40, col: 3 } });
  globalThis.__setMode('play');
  now = fallStart + dur; // resolve timer has fired
  timers.length = 0;
  globalThis.__onRunEnd();
  assert.ok(timers.length >= 1, 'dead screen timer should be scheduled');
  const delay = timers[timers.length - 1].delay;
  assert.ok(delay <= 600, 'dead screen should open within 0.6s of the fall ending');
  assert.ok(delay < dur, 'dead screen must not wait a second full fall');
});

test('dodge before the timer keeps the run alive', () => {
  const st = createState('vein1|bal|0');
  st.row = 41;
  st.col = 3;
  st.pendingCaveIns = [{ col: 3, row: 40 }];
  st.caveIn = true;
  const hit = resolveCaveIn(st);
  assert.equal(hit, false, 'moving away should not be a cave-in hit');
  assert.equal(st.pendingCaveIns.length, 0, 'pending cave-ins should clear');
  assert.equal(st.caveIn, false, 'caveIn flag should clear on dodge');
  assert.equal(st.over, false, 'run should stay alive');
});

test('rendering gems of colors 2 and 3 never throws', async () => {
  const { Renderer } = await import('../src/app/render.js');
  const r = new Renderer(canvas);
  const state = {
    seed: 'vein1|test|0', tileAt: () => 1, row: 0, col: 3, depth: 0,
    energy: 35, score: 0, chain: { color: -1, len: 0 }, longest: 0, moves: [],
    over: false, mined: new Set(), chains: [],
  };
  r.setGame({ state });
  r.playerVisual = { row: 0, col: 3, t: 1 };
  r.camY = 0;
  r.notifyGem(0, 3, 2, 3);
  r.notifyGem(1, 3, 3, 4);
  let threw = null;
  try { r.draw(1000); } catch (e) { threw = e; }
  assert.equal(threw, null, threw && threw.stack);
});
