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
    // avoid stepping where a rock is about to fall this move
    const immediateDanger = (state.cracks || []).some((cr) => cr.row === nr - 1 && cr.col === nc && (state.moves.length + 1 - (cr.move || 0)) >= (cr.k || 1));
    let points = 0;
    let match = false;
    if (gem) {
      const c = gemColor(tile);
      match = state.chain.color === c;
      const len = match ? state.chain.len + 1 : 1;
      points = len * multFor(len);
    }
    let s = points * 10;
    if (match) s += 5;
    if (tile === T.BATTERY && state.energy < 15) s += 30;
    if (tile === T.LAVA) s -= 50;
    if (tile === T.HARDROCK) {
      s -= 40;
      if (state.energy < 10) s -= 1000;
    }
    s -= CONFIG.cost[kindOf(tile)] * 2;
    if (immediateDanger) s -= 1000;
    if (dir === 2) s += 1;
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
