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
globalThis.performance = { now: () => 1000 };
globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: { getRandomValues: (a) => { for (let i=0;i<a.length;i++) a[i]=Math.floor(Math.random()*256); return a; }, randomUUID: () => '00000000-0000-4000-8000-000000000000' }, writable: true, configurable: true });
globalThis.Intl = globalThis.Intl || { DateTimeFormat: () => ({ resolvedOptions: () => ({ locale: 'en-US' }) }) };
globalThis.setInterval = () => 0;
globalThis.clearTimeout = () => {};

const rafCallbacks = [];
globalThis.requestAnimationFrame = (cb) => { rafCallbacks.push(cb); return rafCallbacks.length; };
globalThis.cancelAnimationFrame = () => {};

test('loop survives a throwing renderer and still applies a queued move', async () => {
  await import('../src/app/main.js');
  const throwingRenderer = {
    tick() { throw new Error('render boom'); },
    draw() { throw new Error('render boom'); },
    notifyMove() {}, notifyGem() {}, notifyShake() {}, notifyScorePop() {}, notifyRockFall() {},
  };
  globalThis.__setRenderer(throwingRenderer);
  const state = createState('vein1|bal|0');
  globalThis.__setGame({ state, practice: true, tutorial: false, moves: [] });
  globalThis.__setMode('play');
  globalThis.__resetMoveQueue();
  globalThis.__getMoveQueue().push(2); // queued down move

  globalThis.startLoop();
  // run one frame
  const cb = rafCallbacks[rafCallbacks.length - 1];
  cb(1000);

  assert.equal(state.moves.length, 1, 'queued move should have been applied despite render throw');
  assert.ok(rafCallbacks.length >= 2, 'loop should schedule next frame');
});
