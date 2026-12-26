import { CONFIG } from '../engine/config.js';

const COLS = () => (CONFIG && CONFIG.cols) ? CONFIG.cols : 7;

export function rockfallThreat(depth) {
  const d = Math.max(0, Number(depth) || 0);
  // Calm top: no timed falling rock for the first ~16 rows (~80 m), so a new
  // player can dig and learn. Then one rock at a time with slow intervals.
  // Deeper down, more rocks per event and faster intervals; deep runs end.
  if (d < 16) return { count: 0, interval: 9000 };
  // Slow, capped growth: 1 rock for rows 16-33, 2 for 34-51, 3 from row 52 on.
  // Never more than 3, and never all columns, so at least one column stays free.
  const count = Math.min(3, 1 + Math.floor((d - 16) / 18));
  const interval = Math.max(3200, 8000 - d * 70);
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
