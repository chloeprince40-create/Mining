// Deterministic greedy bot. Shared by the runtime daily quality gate and tools.
import { CONFIG } from './config.js';
import { createState, step, multFor } from './engine.js';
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
    const tile = state.mined.has(key) ? T.EMPTY : (state.rubble && state.rubble.has(key) ? T.EMPTY : getTile(state.seed, nr, nc));
    const gem = isGem(tile);
    // danger from cracks in the target column
    let dangerPenalty = 0;
    let immediateDanger = false;
    for (const cr of (state.cracks || [])) {
      if (cr.col !== nc) continue;
      const remaining = cr.k - (state.moves.length + 1 - (cr.move || 0));
      if (remaining <= 0) { immediateDanger = true; dangerPenalty += 10000; }
      else if (remaining <= 6) dangerPenalty += 1000;
      else if (remaining <= 9) dangerPenalty += 200;
    }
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
    if (gem && state.chain.color !== null && !match) s -= 100;
    if (tile === T.BATTERY) s += (state.energy < 25 ? 120 : 40);
    if (tile === T.SPEEDPICK) s += 80;
    if (tile === T.SHIELD) s += 60;
    if (tile === T.MAGNET) s += 70;
    if (tile === T.DOUBLER) s += 120;
    if (tile === T.BOMB) s += 50;
    if (tile === T.LAVA) s -= 50;
    if (tile === T.HARDROCK) {
      s -= 40;
      if (state.energy < 10) s -= 1000;
    }
    s -= (CONFIG.cost[kindOf(tile)] || 1) * 2;
    // lookahead: prefer moves that set up a matching gem next
    let newChainColor = state.chain.color;
    if (gem) newChainColor = gemColor(tile);
    const newChainLen = gem ? (state.chain.color === gemColor(tile) ? state.chain.len + 1 : 1) : state.chain.len;
    for (const [dr, dc] of [[1,0],[-1,0],[0,-1],[0,1]]) {
      const rr = nr + dr, cc = nc + dc;
      if (cc < 0 || cc >= COLS || rr < 0) continue;
      const rkey = rr * COLS + cc;
      const rtile = state.mined.has(rkey) ? T.EMPTY : (state.rubble && state.rubble.has(rkey) ? T.EMPTY : getTile(state.seed, rr, cc));
      if (!isGem(rtile)) continue;
      const rc = gemColor(rtile);
      if (newChainColor === null || rc === newChainColor) s += 40;
      else s -= 10;
    }
    if (immediateDanger) s -= 10000;
    s -= dangerPenalty;

    const currentDanger = (state.cracks || []).some((cr) => cr.col === state.col && (cr.k - (state.moves.length + 1 - (cr.move || 0))) <= 6);
    if (dir !== 2 && currentDanger) s += 3000;
    if (dir === 2 && currentDanger) s -= 3000;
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
  while (!state.over) step(state, greedyMove(state));
  return state;
}
