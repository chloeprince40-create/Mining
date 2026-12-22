// VEIN rules engine. Pure: no DOM, no Date, no Math.random.
// Daily rules (ruleVersion 20+): dig left/right/down, pay energy per dig, chain
// matching gems. Rocks take two hits, lava breaks chains, batteries restore energy.
import { CONFIG } from './config.js';
import { T, isGem, gemColor, kindOf, getTile } from './gen.js';
import { h01 } from './rng.js';

const COLS = CONFIG.cols;

export function rockHpAt(seed, row, col) {
  // Tutorial stays simple/predictable.
  if (seed === 'vein1|tutorial|0') return 2;
  // Deterministic: 2, 3, or 4 hits depending on position.
  return 2 + Math.floor(h01(seed, 'rhp', row, col) * 3);
}

export function zoneFor(row) {
  const zones = CONFIG.zones || [];
  let z = 0;
  for (let i = zones.length - 1; i >= 0; i--) {
    if (row >= zones[i].fromRow) { z = i; break; }
  }
  return z;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function multFor(len) {
  let m = 1;
  for (const [min, mult] of CONFIG.mult) {
    if (len >= min) m = mult;
  }
  return m;
}

export function createState(seedStr, tileAt = getTile) {
  return {
    seed: seedStr,
    tileAt,
    row: 0,
    col: CONFIG.startCol,
    depth: 0,
    energy: CONFIG.energyStart,
    score: 0,
    chain: { color: -1, len: 0, value: 0 },
    longest: 0,
    moves: [],
    over: false,
    mined: new Set(),
    chains: [],
    // Legacy fields kept for renderer / older clients; the daily rules no longer
    // generate cracks, rubble, events or boosts.
    cracks: [],
    rubble: new Set(),
    rockHits: new Map(),
    speed: 0,
    caveIn: false,
    pendingCaveIns: [],
    zone: 0,
    goals: { collected: 0, maxPerRun: CONFIG.goals ? CONFIG.goals.maxPerRun : 3 },
  };
}

function closeChain(state, events) {
  if (state.chain.len > 0) {
    state.chains.push({ color: state.chain.color, len: state.chain.len });
    events.push({ type: 'chainBreak', len: state.chain.len });
  }
  state.chain.color = -1;
  state.chain.len = 0;
  state.chain.value = 0;
}

export function bank(state) {
  const events = [];
  if (state.over) return events;
  if (state.chain && state.chain.len > 0) {
    state.score += state.chain.value || 0;
    state.chains.push({ color: state.chain.color, len: state.chain.len });
    events.push({ type: 'bank', len: state.chain.len, pts: state.chain.value || 0 });
    state.chain.color = -1;
    state.chain.len = 0;
    state.chain.value = 0;
  }
  return events;
}

function endIfDrained(state, events) {
  if (!state.over && state.energy <= 0) {
    // bank any pending chain on death
    if (state.chain && state.chain.len > 0) {
      state.score += state.chain.value || 0;
      state.chains.push({ color: state.chain.color, len: state.chain.len });
      events.push({ type: 'bank', len: state.chain.len, pts: state.chain.value || 0, auto: true });
      state.chain.color = -1;
      state.chain.len = 0;
      state.chain.value = 0;
    }
    state.over = true;
    events.push({ type: 'end' });
    return true;
  }
  return false;
}

// step(state, dir) mutates the state and returns the events of this move.
// dir: 0 = left, 1 = right, 2 = down.
export function step(state, dir) {
  const events = [];
  if (state.over) return events;
  if (dir !== 0 && dir !== 1 && dir !== 2) return events;

  let nr = state.row;
  let nc = state.col;
  if (dir === 0) nc--;
  else if (dir === 1) nc++;
  else nr++;

  // 1. Wall: blocked, free, not recorded.
  if (nc < 0 || nc >= COLS) {
    events.push({ type: 'blocked' });
    return events;
  }

  // 2. Tile and position.
  const key = nr * COLS + nc;
  if (!state.rockHits) state.rockHits = new Map();
  let tile;
  if (!state.mined) state.mined = new Set();
  if (state.rubble && state.rubble.has(key)) {
    tile = T.EMPTY;
    state.mined.add(key);
  } else if (state.mined.has(key)) {
    tile = T.EMPTY;
  } else {
    tile = state.tileAt(state.seed, nr, nc);
  }

  // Rocks take 2-4 hits. Each hit costs energy; the miner stays put until it breaks.
  if (tile === T.ROCK || tile === T.HARDROCK) {
    let hits = state.rockHits.get(key) || 0;
    const hp = rockHpAt(state.seed, nr, nc) + (tile === T.HARDROCK ? 2 : 0);
    state.energy -= CONFIG.cost.rock;
    hits++;
    events.push({ type: 'rockHit', hits, hp });
    if (hits < hp) {
      state.rockHits.set(key, hits);
      events.push({ type: 'blocked' });
      endIfDrained(state, events);
      return events;
    }
    state.rockHits.delete(key);
    tile = T.EMPTY;
  }
  // v22: geode treasure — instant bonus
  if (tile === T.GEODE) {
    state.score += 50;
    events.push({ type: 'geode', bonus: 50 });
  }
  // v23: items
  if (tile === T.SHIELD) { state.shield = (state.shield || 0) + 1; events.push({ type: 'shield' }); }
  if (tile === T.MAGNET) { state.magnet = (state.magnet || 0) + 1; events.push({ type: 'magnet' }); }
  if (tile === T.DOUBLER) { state.doublerCharges = (state.doublerCharges || 0) + 3; events.push({ type: 'doubler' }); }
  if (tile === T.BOMB) { state.bombReady = true; events.push({ type: 'bomb' }); }
  if (tile === T.SPEEDPICK) { state.speedPick = (state.speedPick || 0) + 1; events.push({ type: 'speedPick' }); }

  state.row = nr;
  state.col = nc;
  const prevDepth = state.depth;
  if (nr > state.depth) state.depth = nr;
  if (state.zone === undefined) state.zone = 0;
  const newZone = zoneFor(state.depth);
  if (newZone !== state.zone) {
    state.zone = newZone;
    const zname = (CONFIG.zones[newZone] || {}).name || '';
    events.push({ type: 'zone', zone: newZone, name: zname });
  }
  state.moves.push(dir);
  // Depth milestone bonus: gives a reason to keep digging deeper.
  const milestoneStep = 10; // rows (50m)
  const prevMs = Math.floor(prevDepth / milestoneStep);
  const newMs = Math.floor(state.depth / milestoneStep);
  if (newMs > prevMs) {
    const bonus = 25 * (newMs - prevMs);
    state.score += bonus;
    events.push({ type: 'milestone', depth: state.depth, bonus });
  }

  // 3. Energy cost.
  const cost = CONFIG.cost[kindOf(tile)] || 1;
  state.energy -= cost;
  events.push({ type: 'move', dir, row: nr, col: nc, tile });

  // 4. Effects.
  if (isGem(tile)) {
    const c = gemColor(tile);
    const len0 = state.chain.color === c ? state.chain.len + 1 : 1;
    let pts = len0 * multFor(len0);
    if (state.doublerCharges && state.doublerCharges > 0) {
      pts *= 2;
      state.doublerCharges--;
      events.push({ type: 'doubled' });
    }
    if (state.chain.color === c) {
      state.chain.len = len0;
      state.chain.value = (state.chain.value || 0) + pts;
    } else {
      // bank the previous chain before starting a new color
      if (state.chain.len > 0) {
        state.score += state.chain.value || 0;
        state.chains.push({ color: state.chain.color, len: state.chain.len });
        events.push({ type: 'bank', len: state.chain.len, pts: state.chain.value || 0, auto: true });
      }
      state.chain.color = c;
      state.chain.len = 1;
      state.chain.value = pts;
    }
    if (state.chain.len > state.longest) state.longest = state.chain.len;
    events.push({ type: 'gem', color: c, len: state.chain.len, pts });
  } else if (tile === T.LAVA) {
    if (state.shield && state.shield > 0) {
      state.shield--;
      events.push({ type: 'shieldBlock' });
    } else {
      // unbaked chain is lost on lava
      if (state.chain.len > 0) {
        events.push({ type: 'chainBreak', len: state.chain.len, lost: true });
      }
      state.chain.color = -1;
      state.chain.len = 0;
      state.chain.value = 0;
      events.push({ type: 'lava' });
    }
  } else if (tile === T.BATTERY) {
    state.energy = Math.min(CONFIG.energyMax, state.energy + CONFIG.batteryGain);
    events.push({ type: 'battery' });
  }

  // 5. End check. The battery effect runs before this check.
  endIfDrained(state, events);
  return events;
}

export function encodeMoves(arr) {
  const bytes = new Uint8Array(Math.ceil(arr.length / 4));
  for (let i = 0; i < arr.length; i++) {
    bytes[i >> 2] |= (arr[i] & 3) << (6 - 2 * (i & 3));
  }
  let body = '';
  for (const b of bytes) body += B64[b >> 6] + B64[b & 63];
  return arr.length + '.' + body;
}

export function decodeMoves(str) {
  if (typeof str !== 'string') return null;
  const m = /^(\d{1,6})\.([A-Za-z0-9_-]*)$/.exec(str);
  if (!m) return null;
  const n = Number(m[1]);
  if (n > 100000) return null;
  const body = m[2];
  if (body.length % 2 !== 0) return null;
  const bytes = [];
  for (let i = 0; i < body.length; i += 2) {
    const hi = B64.indexOf(body[i]);
    const lo = B64.indexOf(body[i + 1]);
    if (hi < 0 || lo < 0) return null;
    bytes.push((hi << 6) | lo);
  }
  if (bytes.length !== Math.ceil(n / 4)) return null;
  const out = [];
  for (let i = 0; i < n; i++) {
    const v = (bytes[i >> 2] >> (6 - 2 * (i & 3))) & 3;
    if (v > 2) return null;
    out.push(v);
  }
  const rem = n % 4;
  if (rem) {
    const padMask = (1 << (8 - 2 * rem)) - 1;
    if (bytes[bytes.length - 1] & padMask) return null;
  }
  return out;
}

export function hasLegalMove(state) {
  if (!state || state.over) return false;
  for (const d of [0, 1, 2]) {
    let nr = state.row, nc = state.col;
    if (d === 0) nc--;
    else if (d === 1) nc++;
    else nr++;
    if (nc < 0 || nc >= COLS) continue;
    const key = nr * COLS + nc;
    let tile;
    if (state.rubble && state.rubble.has(key)) {
      tile = T.EMPTY;
    } else if (state.mined && state.mined.has(key)) {
      tile = T.EMPTY;
    } else {
      tile = state.tileAt(state.seed, nr, nc);
    }
    let cost = CONFIG.cost[kindOf(tile)] || 1;
    if (tile === T.ROCK) {
      // A rock hit costs energy and leaves the miner in place until the rock breaks.
      const hits = (state.rockHits && state.rockHits.get(key)) || 0;
      const hp = rockHpAt(state.seed, nr, nc);
      const last = hits + 1 >= hp;
      const total = last ? cost + CONFIG.cost.empty : cost;
      if (last ? state.energy - total >= 0 : state.energy - total > 0) return true;
      continue;
    }
    let ne = state.energy - cost;
    if (tile === T.BATTERY) ne = Math.min(CONFIG.energyMax, ne + CONFIG.batteryGain);
    if (ne >= 0) return true;
  }
  return false;
}

// Legacy safety helper: daily mines no longer schedule cave-ins, so this clears
// any stale flags and reports whether the miner was hit.
export function resolveCaveIn(state) {
  if (!state || !Array.isArray(state.pendingCaveIns) || state.pendingCaveIns.length === 0) {
    if (state) state.caveIn = false;
    return false;
  }
  const hit = state.pendingCaveIns.some((p) => p && p.col === state.col && p.row === state.row);
  state.pendingCaveIns = [];
  if (hit) {
    state.over = true;
    state.caveIn = true;
    return true;
  }
  state.caveIn = false;
  return false;
}

const INVALID = { valid: false, score: 0, depth: 0, longest: 0, moves: 0, chains: [] };

// simulate(seedStr, moveStr) re-plays a move string. depth is in meters.
export function simulate(seedStr, moveStr) {
  const moves = decodeMoves(moveStr);
  if (!moves) return { ...INVALID, chains: [] };
  const state = createState(seedStr);
  for (const dir of moves) {
    if (state.over) return { ...INVALID, chains: [] };
    step(state, dir);
  }
  resolveCaveIn(state);
  return {
    valid: true,
    score: state.score,
    depth: state.depth * CONFIG.metersPerRow,
    longest: state.longest,
    moves: state.moves.length,
    chains: state.chains.map((c) => ({ color: c.color, len: c.len })),
  };
}
