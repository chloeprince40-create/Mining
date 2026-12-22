// Bots for balance testing. The greedy bot lives in src/engine/greedy.js so the
// runtime quality gate and the server use the same code.
import { CONFIG } from '../src/engine/config.js';
import { createState, step, multFor, bank } from '../src/engine/engine.js';
import { T, isGem, gemColor, kindOf, getTile } from '../src/engine/gen.js';
import { greedyRun, greedyMove } from '../src/engine/greedy.js';

export { greedyRun, greedyMove };

const COLS = CONFIG.cols;
const PLANNER_DEPTH = 7;

// Energy a full passage through a tile costs. Rocks take two hits and then the
// miner steps into the empty cell, so both hits plus the step are charged.
function passCost(tile, row = 0) {
  const rockCost = (row < 12) ? 1 : CONFIG.cost.rock;
  if (tile === T.ROCK) return rockCost * 2 + CONFIG.cost.empty;
  if (tile === T.HARDROCK) return CONFIG.cost.rock * 2 + CONFIG.cost.empty;
  return CONFIG.cost[kindOf(tile)] || 1;
}

// Mined cells inside the 8-row lookahead window are kept in two 28-bit masks,
// so the memo key is exact for the search tree.
function windowMask(mined, rootRow) {
  let lo = 0;
  let hi = 0;
  for (const k of mined) {
    const row = Math.floor(k / COLS);
    const col = k % COLS;
    const d = row - rootRow;
    if (d < 0 || d > 7) continue;
    const bit = 1 << (d * COLS + col - (d >= 4 ? 28 : 0));
    if (d < 4) lo |= bit;
    else hi |= bit;
  }
  return [lo, hi];
}

function searchValue(seed, row, col, energy, cc, cl, mined, depthLeft, rootRow, lo, hi, memo) {
  if (energy <= 0) return 0.8 * energy;
  if (depthLeft === 0) return 0.8 * energy + 6 * cl;
  const key = row + ',' + col + ',' + energy + ',' + cc + ',' + cl + ',' + depthLeft + ',' + lo + ',' + hi;
  const hit = memo.get(key);
  if (hit !== undefined) return hit;

  let best = -Infinity;
  for (const dir of [2, 0, 1]) {
    let nr = row;
    let nc = col;
    if (dir === 0) nc--;
    else if (dir === 1) nc++;
    else nr++;
    if (nc < 0 || nc >= COLS) continue;

    const k = nr * COLS + nc;
    let tile;
    let added = false;
    let nlo = lo;
    let nhi = hi;
    if (mined.has(k)) {
      tile = T.EMPTY;
    } else {
      tile = getTile(seed, nr, nc);
      mined.add(k);
      added = true;
      const d = nr - rootRow;
      if (d >= 0 && d <= 7) {
        const bit = 1 << (d * COLS + nc - (d >= 4 ? 28 : 0));
        if (d < 4) nlo |= bit;
        else nhi |= bit;
      }
    }
    let ne = energy - passCost(tile, nr);
    let ncc = cc;
    let ncl = cl;
    let gain = 0;
    if (isGem(tile)) {
      const c = gemColor(tile);
      if (ncc === c) ncl++;
      else {
        ncc = c;
        ncl = 1;
      }
      gain = ncl * multFor(ncl);
    } else if (tile === T.LAVA) {
      ncc = -1;
      ncl = 0;
    } else if (tile === T.BATTERY) {
      ne = Math.min(CONFIG.energyMax, ne + CONFIG.batteryGain);
    }

    let val;
    if (ne <= 0) val = gain + 0.8 * ne;
    else val = gain + searchValue(seed, nr, nc, ne, ncc, ncl, mined, depthLeft - 1, rootRow, nlo, nhi, memo);
    if (added) mined.delete(k);
    if (val > best) best = val;
  }
  memo.set(key, best);
  return best;
}

export function plannerMove(state) {
  const memo = new Map();
  const rootRow = state.row;
  const [lo0, hi0] = windowMask(state.mined, rootRow);
  let bestVal = -Infinity;
  let bestDir = 2;
  for (const dir of [2, 0, 1]) {
    let nr = state.row;
    let nc = state.col;
    if (dir === 0) nc--;
    else if (dir === 1) nc++;
    else nr++;
    if (nc < 0 || nc >= COLS) continue;

    const k = nr * COLS + nc;
    let tile;
    let added = false;
    let lo = lo0;
    let hi = hi0;
    if (state.mined.has(k)) {
      tile = T.EMPTY;
    } else if (state.rubble && state.rubble.has(k)) {
      tile = T.EMPTY;
    } else {
      tile = getTile(state.seed, nr, nc);
      state.mined.add(k);
      added = true;
      const d = nr - rootRow;
      if (d >= 0 && d <= 7) {
        const bit = 1 << (d * COLS + nc - (d >= 4 ? 28 : 0));
        if (d < 4) lo |= bit;
        else hi |= bit;
      }
    }
    let ne = state.energy - passCost(tile, nr);
    let ncc = state.chain.color;
    let ncl = state.chain.len;
    let gain = 0;
    if (isGem(tile)) {
      const c = gemColor(tile);
      if (ncc === c) ncl++;
      else {
        ncc = c;
        ncl = 1;
      }
      gain = ncl * multFor(ncl);
    } else if (tile === T.LAVA) {
      ncc = -1;
      ncl = 0;
    } else if (tile === T.BATTERY) {
      ne = Math.min(CONFIG.energyMax, ne + CONFIG.batteryGain);
    }

    let val;
    if (ne <= 0) val = gain + 0.8 * ne;
    else val = gain + searchValue(state.seed, nr, nc, ne, ncc, ncl, state.mined, PLANNER_DEPTH - 1, rootRow, lo, hi, memo);
    if (added) state.mined.delete(k);
    const immediateDanger = (state.cracks || []).some((cr) => cr.row === nr - 1 && cr.col === nc && (state.moves.length + 1 - (cr.move || 0)) >= (cr.k || 1));
    const adjVal = immediateDanger ? -Infinity : val;
    if (adjVal > bestVal) {
      bestVal = adjVal;
      bestDir = dir;
    }
  }
  return bestDir;
}

export function plannerRun(seed) {
  const state = createState(seed);
  while (!state.over) {
    if (state.chain && state.chain.len >= 10) bank(state);
    const dir = plannerMove(state);
    let nr = state.row, nc = state.col;
    if (dir === 0) nc--; else if (dir === 1) nc++; else nr++;
    const key = nr * CONFIG.cols + nc;
    const mined = state.mined && state.mined.has(key);
    const tile = mined ? 0 : getTile(state.seed, nr, nc);
    if (tile === T.LAVA && state.chain && state.chain.len > 0) bank(state);
    step(state, dir);
  }
  return state;
}

export function diveRun(seed) {
  const state = createState(seed);
  while (!state.over) step(state, 2);
  return state;
}

// BFS over non-lava tiles. Returns the first row (up to maxRow) with no
// reachable safe cell, or -1 when every row has a safe path.
export function lavaBlockedRow(seed, maxRow = 300) {
  const seen = new Set();
  const queue = [[0, CONFIG.startCol]];
  seen.add(CONFIG.startCol);
  let maxSeenRow = 0;
  for (let qi = 0; qi < queue.length; qi++) {
    const [row, col] = queue[qi];
    if (row > maxSeenRow) maxSeenRow = row;
    if (row >= maxRow) continue;
    for (const dir of [0, 1, 2]) {
      let nr = row;
      let nc = col;
      if (dir === 0) nc--;
      else if (dir === 1) nc++;
      else nr++;
      if (nc < 0 || nc >= COLS) continue;
      const key = nr * COLS + nc;
      if (seen.has(key)) continue;
      if (getTile(seed, nr, nc) === T.LAVA) continue;
      seen.add(key);
      queue.push([nr, nc]);
    }
  }
  return maxSeenRow >= maxRow ? -1 : maxSeenRow + 1;
}
