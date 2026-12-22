// Deterministic greedy bot. Shared by the runtime daily quality gate and tools.
import { CONFIG } from './config.js';
import { createState, step, multFor, rockHpAt, bank } from './engine.js';
import { T, isGem, gemColor, kindOf, getTile } from './gen.js';

const COLS = CONFIG.cols;

export function greedyMove(state) {
  let bestScore = -Infinity;
  let bestDir = 2;
  // Ties resolve down, then left, then right.
  for (const dir of [2, 0, 1]) {
    let nr = state.row;
    let nc = state.col;
    if (dir === 0) nc--;
    else if (dir === 1) nc++;
    else nr++;
    if (nc < 0 || nc >= COLS) continue;

    const key = nr * COLS + nc;
    const mined = state.mined && state.mined.has(key);
    const tile = mined ? T.EMPTY : getTile(state.seed, nr, nc);
    const gem = isGem(tile);
    let points = 0;
    let match = false;
    if (gem) {
      const c = gemColor(tile);
      match = state.chain.color === c;
      const len = match ? state.chain.len + 1 : 1;
      points = len * multFor(len);
    }
    let s = points * 10;
    if (match) s += 100;
    if (gem && state.chain.color !== -1 && !match) s -= 100;
    if (gem && gemColor(tile) === 1) s += 25; // blue gem: 5 free digs
    if (tile === T.BATTERY) s += state.energy < 20 ? 120 : 45;
    if (tile === T.ROCKFALL) s -= 60;
    if (tile === T.ROCK) {
      // Rocks take 2-4 hits; prefer finishing a nearly-broken rock over starting a fresh one.
      const hits = (state.rockHits && state.rockHits.get(key)) || 0;
      const hp = rockHpAt(state.seed, nr, nc);
      const remaining = hp - hits;
      s -= remaining >= 3 ? 14 : remaining === 2 ? 9 : 3;
      if (state.energy <= CONFIG.cost.rock * remaining) s -= 1000;
    }
    s -= (CONFIG.cost[kindOf(tile)] || 1) * 3;
    // Lookahead: prefer moves that set up a matching gem next.
    let newChainColor = state.chain.color;
    if (gem) newChainColor = gemColor(tile);
    for (const [dr, dc] of [[1, 0], [0, -1], [0, 1]]) {
      const rr = nr + dr, cc = nc + dc;
      if (cc < 0 || cc >= COLS || rr < 0) continue;
      const rkey = rr * COLS + cc;
      const rtile = state.mined && state.mined.has(rkey) ? T.EMPTY : getTile(state.seed, rr, cc);
      if (!isGem(rtile)) continue;
      const rc = gemColor(rtile);
      if (newChainColor === -1 || rc === newChainColor) s += 40;
      else s -= 10;
    }
    if (dir === 2) s += 30;
    if (s > bestScore) {
      bestScore = s;
      bestDir = dir;
    }
  }
  return bestDir;
}

export function greedyRun(seed) {
  const state = createState(seed);
  let guard = 0;
  while (!state.over && guard < 5000) {
    if (state.chain && state.chain.len >= 10) bank(state);
    const dir = greedyMove(state);
    let nr = state.row, nc = state.col;
    if (dir === 0) nc--; else if (dir === 1) nc++; else nr++;
    const key = nr * CONFIG.cols + nc;
    const mined = state.mined && state.mined.has(key);
    const tile = mined ? 0 : getTile(state.seed, nr, nc);
    if (tile === T.ROCKFALL && state.chain && state.chain.len > 0) bank(state);
    step(state, dir);
    guard++;
  }
  return state;
}
