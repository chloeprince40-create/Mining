import { CONFIG } from '../engine/config.js';

const COLS = () => (CONFIG && CONFIG.cols) ? CONFIG.cols : 7;

export function rockfallThreat(depth) {
  const d = Math.max(0, Number(depth) || 0);
  // Gentle start: no timed falling rock until about 40 m (8 rows).
  // Then ramp smoothly to the deep-run cap.
  const count = d < 8 ? 0 : Math.min(COLS() - 1, 1 + Math.floor((d - 8) / 4));
  const interval = Math.max(1500, 7000 - d * 180);
  return { count, interval };
}

export function pickRockfallCols(state, count, occupied) {
  const colsTotal = COLS();
  const occ = Array.isArray(occupied) ? occupied.slice() : [];
  const out = [];
  const center = Math.max(0, Math.min(colsTotal - 1, Number(state && state.col) || 0));
  const offsets = [0, 2, -2, 3, -3, 1, -1];
  const wanted = Math.max(0, Math.min(Number(count) || 0, colsTotal - 1));
  const isOccupied = (c) => occ.indexOf(c) !== -1 || out.indexOf(c) !== -1;

  const canAdd = (c) => {
    if (isOccupied(c)) return false;
    const usedAfter = new Set([...occ, ...out, c]);
    if (usedAfter.size >= colsTotal) return false;
    return true;
  };

  for (let i = 0; i < offsets.length && out.length < wanted; i++) {
    let c = center + offsets[i];
    if (c < 0) c = 0;
    if (c >= colsTotal) c = colsTotal - 1;
    if (canAdd(c)) out.push(c);
  }
  for (let c = 0; c < colsTotal && out.length < wanted; c++) {
    if (canAdd(c)) out.push(c);
  }
  return out;
}

export function hasFreeColumn(cols, occupied) {
  const total = COLS();
  const used = new Set([...(occupied || []), ...(cols || [])]);
  return used.size < total;
}
