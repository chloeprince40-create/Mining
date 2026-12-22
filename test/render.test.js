import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM/canvas stubs so Renderer can construct and draw one frame.
class Ctx {
  constructor() {
    this._calls = [];
  }
  clearRect() {}
  createLinearGradient() { return { addColorStop() {} }; }
  fillRect() {}
  save() {}
  restore() {}
  rotate() {}
  translate() {}
  translate() {}
  beginPath() {}
  arc() {}
  fill() {}
  stroke() {}
  moveTo() {}
  quadraticCurveTo() {}
  lineTo() {}
  closePath() {}
  roundRect() {}
  fillText() {}
  strokeRect() {}
  strokeText() {}
  setTransform() {}
  createRadialGradient() { return { addColorStop() {} }; }
  drawImage() {}
  get canvas() { return { width: 320, height: 568 }; }
}
const ctx = new Ctx();
const canvas = {
  width: 320,
  height: 568,
  style: {},
  getContext: () => ctx,
};
globalThis.window = {
  innerWidth: 320,
  innerHeight: 568,
  devicePixelRatio: 1,
  addEventListener() {},
  matchMedia: () => ({ matches: false }),
};
globalThis.document = {
  createElement: () => canvas,
  documentElement: { style: {} },
};
Object.defineProperty(globalThis, 'navigator', { value: { vibrate: () => {} }, writable: true, configurable: true });
globalThis.performance = { now: () => 1000 };

test('Renderer.draw one frame does not throw', async () => {
  const { Renderer } = await import('../src/app/render.js');
  const r = new Renderer(canvas);
  // minimal game state
  const state = {
    seed: 'vein1|test|0',
    tileAt: () => 1,
    row: 0,
    col: 3,
    depth: 0,
    energy: 35,
    score: 0,
    chain: { color: -1, len: 0 },
    longest: 0,
    moves: [],
    over: false,
    mined: new Set(),
    chains: [],
  };
  r.setGame({ state });
  r.playerVisual = { row: 0, col: 3, t: 1 };
  r.camY = 0;
  let threw = null;
  try {
    r.draw(1000);
  } catch (e) {
    threw = e;
  }
  assert.equal(threw, null, threw && threw.stack);
});
