// Deterministic, path-independent mine generator.
// Every cell decision uses h01(seed, tag, row, col), so call order never matters.
import { CONFIG } from './config.js';
import { rng, h01 } from './rng.js';

export const T = { EMPTY: 0, DIRT: 1, ROCK: 2, ROCKFALL: 3, BATTERY: 4, GEM0: 5, GEM1: 6, HARDROCK: 7, SPEEDPICK: 8, SHIELD: 9, MAGNET: 10, DOUBLER: 11, BOMB: 12, GEODE: 13, GHOST: 14, CANDLE: 15 };
export const TUTORIAL_SEED = 'vein1|tutorial|0';

export const isGem = (t) => t === T.GEM0 || t === T.GEM1;
export const gemColor = (t) => t - T.GEM0;

export function kindOf(t) {
  if (t === T.EMPTY) return 'empty';
  if (t === T.DIRT) return 'dirt';
  if (t === T.ROCK) return 'rock';
  if (t === T.ROCKFALL) return 'rockfall';
  if (t === T.BATTERY) return 'battery';
  if (t === T.HARDROCK) return 'hardRock';
  if (t === T.SPEEDPICK) return 'speedPick';
  if (t === T.SHIELD) return 'shield';
  if (t === T.MAGNET) return 'magnet';
  if (t === T.DOUBLER) return 'doubler';
  if (t === T.BOMB) return 'bomb';
  if (t === T.GHOST) return 'ghost';
  if (t === T.CANDLE) return 'candle';
  return 'gem';
}

function zoneIndex(row) {
  const zones = CONFIG.zones || [];
  let z = 0;
  for (let i = zones.length - 1; i >= 0; i--) if (row >= zones[i].fromRow) { z = i; break; }
  return z;
}

const ROWS = CONFIG.chunkRows;
const COLS = CONFIG.cols;
const SIZE = ROWS * COLS;

// seed -> { chunks: Map<k, {base, final}>, order: number[] }
const caches = new Map();

function cacheFor(seed) {
  let c = caches.get(seed);
  if (!c) {
    c = { chunks: new Map() };
    caches.set(seed, c);
  }
  return c;
}

export function clearCache() {
  caches.clear();
}

function buildChunk(seed, k) {
  const base = new Uint8Array(SIZE).fill(T.DIRT);
  const vein = new Int8Array(SIZE).fill(-1);

  // 1. Veins. A vein is at most 14 rows long, so chunk k only needs j = k-1 and k.
  for (const j of [k - 1, k]) {
    const r = rng(seed, 'v', j);
    const n = CONFIG.veinsPerChunk[0] + Math.floor(r() * (CONFIG.veinsPerChunk[1] - CONFIG.veinsPerChunk[0] + 1));
    for (let i = 0; i < n; i++) {
      const color = Math.floor(r() * 2);
      const startRow = j * ROWS + Math.floor(r() * ROWS);
      let col = Math.floor(r() * COLS);
      const len = CONFIG.veinLen[0] + Math.floor(r() * (CONFIG.veinLen[1] - CONFIG.veinLen[0] + 1));
      const wide = r() < CONFIG.veinWide;
      for (let d = 0; d < len; d++) {
        const row = startRow + d;
        if (row >= k * ROWS && row < k * ROWS + ROWS) {
          const idx = (row - k * ROWS) * COLS + col;
          vein[idx] = color;
          if (wide) {
            const c2 = Math.min(COLS - 1, col + 1);
            vein[(row - k * ROWS) * COLS + c2] = color;
          }
        }
        const u = r();
        if (u < 0.25) col = Math.max(0, col - 1);
        else if (u > 0.75) col = Math.min(COLS - 1, col + 1);
      }
    }
  }

  // 2. Gems, 3. Rock. Row 0 is empty. Rows 1..safeRows hold only dirt and gems.
  const twist = Math.floor(h01(seed, 'twist', 0, 0) * (CONFIG.twists ? CONFIG.twists.length : 4));
  const gemRush = twist === 0;
  const rockStorm = twist === 2;
  const powerHour = twist === 3;

  for (let rr = 0; rr < ROWS; rr++) {
    const row = k * ROWS + rr;
    const zone = zoneIndex(row);
    for (let col = 0; col < COLS; col++) {
      const idx = rr * COLS + col;
      if (row === 0) {
        base[idx] = T.EMPTY;
        continue;
      }
      let t = T.DIRT;
      const vc = vein[idx];
      const gemProb = row <= 10 ? 1.0 : CONFIG.veinGem;
      const scatterProb = (row <= 10 ? 0.5 : CONFIG.scatterGem) * (gemRush ? 1.4 : 1);
      if (vc >= 0) {
        if (h01(seed, 'g', row, col) < gemProb) t = T.GEM0 + vc;
      } else if (h01(seed, 's', row, col) < scatterProb) {
        t = T.GEM0 + Math.floor(h01(seed, 'sc', row, col) * 2);
      }
      if (!isGem(t) && row > CONFIG.safeRows) {
        const deepRockBase = CONFIG.rock.base + zone * 0.03 + (rockStorm ? 0.08 : 0);
        const rockBase = row < 10 ? 0.08 : deepRockBase;
        const p = Math.min(CONFIG.rock.max, rockBase + CONFIG.rock.perRow * row);
        if (h01(seed, 'r', row, col) < p) {
          const hardP = row < 10 ? Math.min(0.7, 0.35 + zone * 0.08) : Math.min(0.95, 0.55 + zone * 0.12 + Math.min(0.2, row * 0.002));
          t = (zone >= 1 && h01(seed, 'hr', row, col) < hardP) ? T.HARDROCK : T.ROCK;
        }
      }
      // v22: geode treasure — rare bonus, chance grows with depth beyond row 20
      const geodeProb = row > 20 ? Math.min(0.25, CONFIG.geodeChance * (row - 20)) : 0;
      if (t === T.DIRT && geodeProb > 0 && h01(seed, 'ge', row, col) < geodeProb) {
        t = T.GEODE;
      }
      // Items: spawn more often and earlier so players actually get them.
      if (t === T.DIRT && row > CONFIG.safeRows) {
        const itemProb = 0.06 + zone * 0.03;
        if (h01(seed, 'it', row, col) < itemProb) {
          if (row >= 12 && h01(seed, 'gh', row, col) < 0.08) t = T.GHOST;
          else {
            const r = h01(seed, 'itk', row, col);
            t = r < 0.2 ? T.SHIELD : r < 0.4 ? T.MAGNET : r < 0.6 ? T.DOUBLER : r < 0.8 ? T.BOMB : T.SPEEDPICK;
          }
        }
      }
      // Light candle: rare light item, findable in normal play and in dark mode.
      if (t === T.DIRT && CONFIG.candleChance > 0 && h01(seed, 'cdl', row, col) < CONFIG.candleChance) {
        t = T.CANDLE;
      }
      // Guarantee one item in the first 6 rows of chunk 0.
      if (t === T.DIRT && k === 0 && row === 5 && col === 2) t = T.MAGNET;
      base[idx] = t;
    }
  }
  const rb = rng(seed, 'b', k);
  const battCount = powerHour ? CONFIG.batteriesPerChunk + 1 : CONFIG.batteriesPerChunk;
  for (let i = 0; i < battCount; i++) {
    const row = k === 0 ? 4 + Math.floor(rb() * 4) : k * ROWS + 2 + Math.floor(rb() * 13);
    const col = Math.floor(rb() * COLS);
    if (row > CONFIG.safeRows && row > 0) base[(row - k * ROWS) * COLS + col] = T.BATTERY;
  }

  // Tutorial overrides (section 5).
  if (seed === TUTORIAL_SEED && k === 0) {
    // a small vein of gems so the mine reads as full
    base[1 * COLS + 2] = T.GEM0;
    base[1 * COLS + 3] = T.GEM0;
    base[1 * COLS + 4] = T.GEM1;
    base[2 * COLS + 2] = T.GEM0;
    base[2 * COLS + 3] = T.GEM0;
    base[2 * COLS + 4] = T.GEM0;
    base[3 * COLS + 2] = T.GEM1;
    base[3 * COLS + 3] = T.GEM0;
    base[3 * COLS + 4] = T.GEM1;
    base[4 * COLS + 3] = T.BATTERY;
    base[4 * COLS + 4] = T.BATTERY;
  }

  // 5. Rockfall. A candidate must be plain dirt. Final rockfall has no candidate above
  // or to the left, so two rockfall tiles are never adjacent.
  const final = base.slice();
  const rockfallRising = twist === 1;
  const startRow = rockfallRising ? 4 : CONFIG.rockfall.startRow;
  const cand = (row, col) => {
    if (row < startRow || col < 1 || col > COLS - 2) return false;
    let bt;
    if (row >= k * ROWS && row < k * ROWS + ROWS) bt = base[(row - k * ROWS) * COLS + col];
    else bt = baseTile(seed, row, col);
    if (bt !== T.DIRT) return false;
    const p = Math.min(CONFIG.rockfall.max, CONFIG.rockfall.base + CONFIG.rockfall.perRow * (row - startRow));
    return h01(seed, 'l', row, col) < p;
  };
  for (let rr = 0; rr < ROWS; rr++) {
    const row = k * ROWS + rr;
    if (row < startRow) continue;
    for (let col = 1; col <= COLS - 2; col++) {
      if (cand(row, col) && !cand(row, col - 1) && !cand(row - 1, col)) {
        final[rr * COLS + col] = T.ROCKFALL;
      }
    }
  }

  return { base, final };
}

function getChunk(seed, k) {
  const c = cacheFor(seed);
  let chunk = c.chunks.get(k);
  if (!chunk) {
    chunk = buildChunk(seed, k);
    c.chunks.set(k, chunk);
    // Evict chunks more than 3 above the deepest chunk in use.
    for (const key of c.chunks.keys()) {
      if (key < k - 3) c.chunks.delete(key);
    }
  }
  return chunk;
}

function baseTile(seed, row, col) {
  if (row < 0 || col < 0 || col >= COLS) return T.EMPTY;
  const k = Math.floor(row / ROWS);
  const chunk = getChunk(seed, k);
  return chunk.base[(row - k * ROWS) * COLS + col];
}

export function getTile(seed, row, col) {
  if (row < 0 || col < 0 || col >= COLS) return T.EMPTY;
  if (row === 0) return T.EMPTY;
  const k = Math.floor(row / ROWS);
  const chunk = getChunk(seed, k);
  return chunk.final[(row - k * ROWS) * COLS + col];
}

// Raw chunk cells for tests and golden vectors.
export function chunkCells(seed, k) {
  return Array.from(getChunk(seed, k).final);
}
