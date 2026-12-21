// Deterministic, path-independent mine generator.
// Every cell decision uses h01(seed, tag, row, col), so call order never matters.
import { CONFIG } from './config.js';
import { rng, h01 } from './rng.js';

export const T = { EMPTY: 0, DIRT: 1, ROCK: 2, LAVA: 3, BATTERY: 4, GEM0: 5, GEM1: 6, HARDROCK: 7, SPEEDPICK: 8, SHIELD: 9, MAGNET: 10, DOUBLER: 11, BOMB: 12 };
export const TUTORIAL_SEED = 'vein1|tutorial|0';

export const isGem = (t) => t === T.GEM0 || t === T.GEM1;
export const gemColor = (t) => t - T.GEM0;

export function kindOf(t) {
  if (t === T.EMPTY) return 'empty';
  if (t === T.DIRT) return 'dirt';
  if (t === T.ROCK) return 'rock';
  if (t === T.LAVA) return 'lava';
  if (t === T.BATTERY) return 'battery';
  if (t === T.HARDROCK) return 'hardRock';
  if (t === T.SPEEDPICK) return 'speedPick';
  if (t === T.SHIELD) return 'shield';
  if (t === T.MAGNET) return 'magnet';
  if (t === T.DOUBLER) return 'doubler';
  if (t === T.BOMB) return 'bomb';
  return 'gem';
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
  for (let rr = 0; rr < ROWS; rr++) {
    const row = k * ROWS + rr;
    for (let col = 0; col < COLS; col++) {
      const idx = rr * COLS + col;
      if (row === 0) {
        base[idx] = T.EMPTY;
        continue;
      }
      let t = T.DIRT;
      const vc = vein[idx];
      const gemProb = row <= 10 ? 1.0 : CONFIG.veinGem;
      const scatterProb = row <= 10 ? 0.5 : CONFIG.scatterGem;
      if (vc >= 0) {
        if (h01(seed, 'g', row, col) < gemProb) t = T.GEM0 + vc;
      } else if (h01(seed, 's', row, col) < scatterProb) {
        t = T.GEM0 + Math.floor(h01(seed, 'sc', row, col) * 2);
      }
      if (!isGem(t) && row > CONFIG.safeRows) {
        const p = Math.min(CONFIG.rock.max, CONFIG.rock.base + CONFIG.rock.perRow * row);
        if (h01(seed, 'r', row, col) < p) t = T.ROCK;
      }
      if (t === T.DIRT && row > CONFIG.safeRows + 2) {
        const hp = Math.min(CONFIG.hardRock.max, CONFIG.hardRock.base + CONFIG.hardRock.perRow * row);
        if (h01(seed, 'h', row, col) < hp) t = T.HARDROCK;
      }
      base[idx] = t;
    }
  }

  // 4. Batteries. They overwrite anything.
  const rb = rng(seed, 'b', k);
  for (let i = 0; i < CONFIG.batteriesPerChunk; i++) {
    const row = k === 0 ? 4 + Math.floor(rb() * 11) : k * ROWS + 2 + Math.floor(rb() * 13);
    const col = Math.floor(rb() * COLS);
    if (row > CONFIG.safeRows && row > 0) base[(row - k * ROWS) * COLS + col] = T.BATTERY;
  }

  // Boosts: speed pick, shield, magnet, doubler, bomb. Grow with depth.
  const boostTypes = [T.SPEEDPICK, T.SHIELD, T.MAGNET, T.DOUBLER, T.BOMB];
  const rb2 = rng(seed, 'boost', k);
  const nBoosts = Math.min(4, 1 + Math.floor(k / 2));
  for (let i = 0; i < nBoosts; i++) {
    const row = k === 0 ? 5 + Math.floor(rb2() * 10) : k * ROWS + 3 + Math.floor(rb2() * 12);
    const col = Math.floor(rb2() * COLS);
    if (row > CONFIG.safeRows && row > 0 && row < (k + 1) * ROWS) {
      const bt = base[(row - k * ROWS) * COLS + col];
      if (bt === T.DIRT) base[(row - k * ROWS) * COLS + col] = boostTypes[Math.floor(rb2() * boostTypes.length)];
    }
  }

  // Tutorial overrides (section 5).
  if (seed === TUTORIAL_SEED && k === 0) {
    base[1 * COLS + 3] = T.GEM0;
    base[2 * COLS + 3] = T.GEM0;
    base[3 * COLS + 3] = T.GEM0;
    base[3 * COLS + 4] = T.GEM1;
    base[4 * COLS + 4] = T.BATTERY;
  }

  // 5. Lava. A candidate must be plain dirt. Final lava has no candidate above
  // or to the left, so two lava tiles are never adjacent.
  const final = base.slice();
  const startRow = CONFIG.lava.startRow;
  const cand = (row, col) => {
    if (row < startRow || col < 1 || col > COLS - 2) return false;
    let bt;
    if (row >= k * ROWS && row < k * ROWS + ROWS) bt = base[(row - k * ROWS) * COLS + col];
    else bt = baseTile(seed, row, col);
    if (bt !== T.DIRT) return false;
    const p = Math.min(CONFIG.lava.max, CONFIG.lava.base + CONFIG.lava.perRow * (row - startRow));
    return h01(seed, 'l', row, col) < p;
  };
  for (let rr = 0; rr < ROWS; rr++) {
    const row = k * ROWS + rr;
    if (row < startRow) continue;
    for (let col = 1; col <= COLS - 2; col++) {
      if (cand(row, col) && !cand(row, col - 1) && !cand(row - 1, col)) {
        final[rr * COLS + col] = T.LAVA;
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
