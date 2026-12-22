import { createState, step, applyGravity, resolveCaveIn } from '../src/engine/engine.js';
import { Renderer } from '../src/app/render.js';
import { T } from '../src/engine/gen.js';
import { CONFIG } from '../src/engine/config.js';

function makeCtx() {
  const ctx = {};
  const noop = () => {};
  const grad = { addColorStop: noop };
  ctx.clearRect = noop;
  ctx.createLinearGradient = () => grad;
  ctx.createRadialGradient = () => grad;
  ctx.fillRect = noop;
  ctx.save = noop;
  ctx.restore = noop;
  ctx.rotate = noop;
  ctx.scale = noop;
  ctx.translate = noop;
  ctx.beginPath = noop;
  ctx.arc = noop;
  ctx.ellipse = noop;
  ctx.fill = noop;
  ctx.stroke = noop;
  ctx.moveTo = noop;
  ctx.lineTo = noop;
  ctx.closePath = noop;
  ctx.roundRect = noop;
  ctx.fillText = noop;
  ctx.strokeRect = noop;
  ctx.strokeText = noop;
  ctx.setTransform = noop;
  ctx.drawImage = noop;
  ctx.canvas = null;
  return ctx;
}

function setupGlobals(w, h, dpr) {
  const canvasFactory = () => {
    const c = makeCtx();
    const cv = { width: w, height: h, style: {}, getContext: () => c, getBoundingClientRect: () => ({ top: 0, left: 0, width: w, height: h, right: w, bottom: h }) };
    c.canvas = cv;
    return { canvas: cv, ctx: c };
  };
  globalThis.window = {
    innerWidth: w,
    innerHeight: h,
    devicePixelRatio: dpr,
    addEventListener: () => {},
    matchMedia: () => ({ matches: false }),
    safeAreaInsets: { top: 0 },
  };
  globalThis.document = {
    createElement: () => canvasFactory().canvas,
    documentElement: { style: {} },
  };
  Object.defineProperty(globalThis, 'navigator', { value: { vibrate: () => {} }, writable: true, configurable: true });
  globalThis.performance = { now: () => 1000 };
}

function runScenario(label, w, h, dpr, buildState) {
  setupGlobals(w, h, dpr);
  const { canvas } = (function(){ // create one canvas via document
    return { canvas: document.createElement() };
  })();
  // fix canvas dimensions
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  const r = new Renderer(canvas);
  // apply lowDpr etc via resize already called in constructor
  let state;
  try { state = buildState(); } catch (e) { console.log('BUILD THROW', label, e && e.stack); return; }
  const game = { state, practice: true, tutorial: false };
  r.setGame(game);
  if (state) {
    r.playerVisual = { row: state.row, col: state.col, t: 1 };
  }
  // tick + draw multiple frames
  for (let i = 0; i < 5; i++) {
    const now = 1000 + i * 16;
    try { r.tick(now); } catch (e) { console.log('TICK THROW', label, w, h, dpr, '\n', e && e.stack); return; }
    try { r.draw(now); } catch (e) { console.log('DRAW THROW', label, w, h, dpr, '\n', e && e.stack); return; }
  }
  // resize / lowDpr switch
  try { r.lowDpr = true; r.resize(); } catch (e) { console.log('RESIZE THROW', label, '\n', e && e.stack); return; }
  try { r.lowDpr = false; r.resize(); } catch (e) { console.log('RESIZE2 THROW', label, '\n', e && e.stack); return; }
}

// Build various states
function deepState() {
  const st = createState('vein1|2026-12-20|0');
  for (let i = 0; i < 80; i++) {
    if (st.over) break;
    const dirs = [2,2,2,0,1,2];
    step(st, dirs[i % dirs.length]);
  }
  return st;
}

function rockFallsState() {
  const st = createState('vein1|bal|0');
  // trigger cave-in-ish: just set cracks and pendingCaveIns
  st.cracks = [{ row: 2, col: 3, move: 0, k: 4 }];
  st.pendingCaveIns = [{ col: 3, row: 0 }];
  st.caveIn = true;
  // add rockFalls via renderer later
  return st;
}

function manyRockFallsRenderer(r) {
  for (let i = 0; i < 12; i++) r.notifyRockFall(0, 5 + i, i % 7);
}

function cracksState() {
  const st = createState('vein1|bal|0');
  st.cracks = [];
  for (let row = 1; row < 6; row++) for (let col = 0; col < 7; col++) st.cracks.push({ row, col, move: 0, k: 2 });
  return st;
}

function boostsState() {
  const st = createState('vein1|bal|0');
  st.shield = 2; st.magnet = 3; st.speed = 5; st.doubler = true; st.gemPocket = 5; st.narrow = 8;
  // mined rubble
  st.rubble.add(2*7+3);
  return st;
}

function narrowState() {
  const st = createState('vein1|bal|0');
  st.narrow = 8;
  return st;
}

function endingState() {
  const st = createState('vein1|bal|0');
  st.over = true;
  st.energy = 0;
  return st;
}

function caveInState() {
  const st = createState('vein1|bal|0');
  st.caveIn = true;
  st.pendingCaveIns = [{ col: 3, row: 2 }];
  return st;
}

const dims = [[320,568,1],[320,568,2],[390,844,1],[390,844,2],[320,568,1.5]];
const scenarios = [
  ['deep', deepState],
  ['rockFalls', rockFallsState],
  ['cracks', cracksState],
  ['boosts', boostsState],
  ['narrow', narrowState],
  ['ending', endingState],
  ['caveIn', caveInState],
];

for (const [w,h,dpr] of dims) {
  for (const [name, fn] of scenarios) {
    runScenario(name, w, h, dpr, fn);
    // after construct, inject rockfalls for rockFalls scenario? We'll just notify in a separate pass by re-running with injection
  }
}

// Special: many rockFalls
for (const [w,h,dpr] of dims) {
  setupGlobals(w,h,dpr);
  const canvas = document.createElement();
  canvas.width = Math.floor(w*dpr); canvas.height = Math.floor(h*dpr);
  const r = new Renderer(canvas);
  const st = deepState();
  const game = { state: st, practice:true, tutorial:false };
  r.setGame(game);
  r.playerVisual = { row: st.row, col: st.col, t:1 };
  manyRockFallsRenderer(r);
  for (let i=0;i<5;i++){
    const now=1000+i*16;
    try { r.tick(now); } catch(e){ console.log('TICK THROW manyRockFalls', w,h,dpr,'\n',e&&e.stack); }
    try { r.draw(now); } catch(e){ console.log('DRAW THROW manyRockFalls', w,h,dpr,'\n',e&&e.stack); }
  }
}

// lowDpr switch scenario
for (const [w,h] of [[320,568],[390,844]]) {
  setupGlobals(w,h,1);
  const canvas = document.createElement();
  canvas.width = w; canvas.height = h;
  const r = new Renderer(canvas);
  const st = deepState();
  r.setGame({state:st,practice:true,tutorial:false});
  r.playerVisual = {row:st.row,col:st.col,t:1};
  r.frameTimes = new Array(61).fill(0.05);
  try { r.tick(1000); } catch(e){ console.log('TICK lowDpr', w,h,'\n',e&&e.stack); }
  try { r.resize(); } catch(e){ console.log('RESIZE lowDpr', w,h,'\n',e&&e.stack); }
}

console.log('FUZZ DONE');
