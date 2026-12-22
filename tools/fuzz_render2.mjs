import { createState } from '../src/engine/engine.js';
import { Renderer } from '../src/app/render.js';
import { T } from '../src/engine/gen.js';

function makeCtx() {
  const ctx = {};
  const noop = () => {};
  const grad = { addColorStop: noop };
  const methods = ['clearRect','fillRect','save','restore','rotate','translate','scale','beginPath','arc','ellipse','fill','stroke','moveTo','lineTo','closePath','roundRect','fillText','strokeRect','strokeText','setTransform','drawImage'];
  for (const m of methods) {
    ctx[m] = (arg) => {
      if (m === 'drawImage' && (arg === undefined || arg === null)) throw new Error('drawImage undefined sprite');
    };
  }
  ctx.createLinearGradient = () => grad;
  ctx.createRadialGradient = () => grad;
  ctx.canvas = null;
  return ctx;
}

function setupGlobals(w, h, dpr) {
  globalThis.window = {
    innerWidth: w, innerHeight: h, devicePixelRatio: dpr,
    addEventListener: () => {}, matchMedia: () => ({ matches: false }),
    safeAreaInsets: { top: 4 },
  };
  globalThis.document = {
    createElement: () => {
      const c = makeCtx();
      const cv = { width: w, height: h, style: {}, getContext: () => c, getBoundingClientRect: () => ({ top: 0, left: 0, width: w, height: h, right: w, bottom: h }) };
      c.canvas = cv;
      return cv;
    },
    documentElement: { style: {} },
  };
  Object.defineProperty(globalThis, 'navigator', { value: { vibrate: () => {} }, writable: true, configurable: true });
  globalThis.performance = { now: () => 1000 };
}

function randomState() {
  const st = createState('vein1|bal|0');
  // random fields
  st.row = Math.floor(Math.random() * 40);
  st.col = Math.floor(Math.random() * 7);
  st.depth = st.row;
  st.energy = Math.floor(Math.random() * 90);
  st.score = Math.floor(Math.random() * 1000);
  st.over = Math.random() < 0.2;
  st.caveIn = Math.random() < 0.2;
  st.narrow = Math.random() < 0.3 ? Math.floor(Math.random()*10) : 0;
  st.speed = Math.random() < 0.3 ? 5 : 0;
  st.shield = Math.floor(Math.random()*3);
  st.magnet = Math.random() < 0.3 ? 3 : 0;
  st.doubler = Math.random() < 0.3;
  st.gemPocket = Math.random() < 0.3 ? 5 : 0;
  st.cracks = [];
  const nCracks = Math.floor(Math.random()*8);
  for (let i=0;i<nCracks;i++) st.cracks.push({ row: Math.floor(Math.random()*40), col: Math.floor(Math.random()*7), move: Math.floor(Math.random()*20), k: 1+Math.floor(Math.random()*6) });
  st.rubble = new Set();
  for (let i=0;i<Math.floor(Math.random()*10);i++) st.rubble.add(Math.floor(Math.random()*40)*7 + Math.floor(Math.random()*7));
  st.mined = new Set();
  for (let i=0;i<Math.floor(Math.random()*20);i++) st.mined.add(Math.floor(Math.random()*40)*7 + Math.floor(Math.random()*7));
  st.pendingCaveIns = Math.random()<0.3 ? [{ col: Math.floor(Math.random()*7), row: Math.floor(Math.random()*10) }] : [];
  st.moves = Array.from({length: Math.floor(Math.random()*30)}, ()=>Math.floor(Math.random()*3));
  st.chains = [{color:0,len:3},{color:1,len:2}];
  st.chain = { color: Math.random()<0.5?0:-1, len: Math.floor(Math.random()*6) };
  return st;
}

let throws = 0;
for (let iter=0; iter<2000; iter++) {
  const w = [320,390][Math.floor(Math.random()*2)];
  const h = [568,844][Math.floor(Math.random()*2)];
  const dpr = [1,2,1.5][Math.floor(Math.random()*3)];
  setupGlobals(w,h,dpr);
  const canvas = document.createElement();
  canvas.width = Math.floor(w*dpr); canvas.height = Math.floor(h*dpr);
  const r = new Renderer(canvas);
  const st = randomState();
  const game = { state: st, practice: true, tutorial: Math.random()<0.3, prevTunnel: Math.random()<0.3 ? [{row:0,col:3},{row:1,col:3}] : null };
  r.setGame(game);
  r.playerVisual = { row: st.row, col: st.col, t: Math.random() };
  // random renderer state
  r.camY = (Math.random()*1000) - 200;
  r.camInitialized = Math.random()<0.5;
  r.rockFalls = [];
  const nrf = Math.floor(Math.random()*8);
  for (let i=0;i<nrf;i++) r.notifyRockFall(Math.floor(Math.random()*10), Math.floor(Math.random()*20)+1, Math.floor(Math.random()*7));
  r.remotePlayers = [];
  if (Math.random()<0.5) r.remotePlayers.push({ pid:'x', country:'US', row: Math.floor(Math.random()*20), col: Math.floor(Math.random()*7), alive: true, score: 5 });
  r.gems = []; r.scorePops = []; r.particles = [];
  if (Math.random()<0.5) r.gems.push({ row:0, col:0, color: Math.floor(Math.random()*2), chainLen:1, start: performance.now() });
  if (Math.random()<0.5) r.scorePops.push({ pts:5, row:0, col:0, start: performance.now() });
  for (let f=0; f<3; f++) {
    const now = 1000 + f*16;
    try { r.tick(now); } catch(e) { console.log('TICK THROW iter',iter,'\n',e&&e.stack); throws++; if(throws>20) process.exit(); }
    try { r.draw(now); } catch(e) { console.log('DRAW THROW iter',iter,'\n',e&&e.stack); throws++; if(throws>20) process.exit(); }
  }
  // resize
  try { r.lowDpr = Math.random()<0.5; r.resize(); } catch(e){ console.log('RESIZE THROW iter',iter,'\n',e&&e.stack); throws++; if(throws>20) process.exit(); }
}
console.log('FUZZ DONE, throws=', throws);
