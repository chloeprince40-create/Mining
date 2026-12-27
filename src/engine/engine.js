// VEIN rules engine. Pure: no DOM, no Date, no Math.random.
// Daily rules (ruleVersion 20+): dig left/right/down, pay energy per dig, chain
// matching gems. Rocks take two hits, rockfall breaks chains, batteries restore energy.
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

export function createState(seedStr, tileAt = getTile, mods = null) {
  const baseTileAt = tileAt;
  // VEIN 2.0: optional upgrade mods for Expedition runs. No mods = untouched
  // ruleVersion 77 behaviour for Daily, Chase, multiplayer and verification.
  const mod = (mods && typeof mods === 'object') ? { ...mods } : null;
  const energyMax = mod && Number.isFinite(Number(mod.energyMax))
    ? Math.max(CONFIG.energyMax, Math.floor(Number(mod.energyMax)))
    : CONFIG.energyMax;
  const startBonus = mod && Number.isFinite(Number(mod.energyStartBonus))
    ? Math.max(0, Math.floor(Number(mod.energyStartBonus)))
    : 0;
  const state = {
    seed: seedStr,
    mods: mod,
    energyMax,
    lampTiles: mod && Number.isFinite(Number(mod.lampTiles)) ? Number(mod.lampTiles) : 0,
    tileAt: (seed, row, col) => {
      const key = row * COLS + col;
      if (state.settledRocks && state.settledRocks.has(key)) return T.ROCK;
      return baseTileAt(seed, row, col);
    },
    row: 0,
    col: CONFIG.startCol,
    depth: 0,
    energy: CONFIG.energyStart + startBonus,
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
    settledRocks: new Set(),
    speed: 0,
    caveIn: false,
    pendingCaveIns: [],
    zone: 0,
    goals: { collected: 0, maxPerRun: CONFIG.goals ? CONFIG.goals.maxPerRun : 3 },
    magnetMoves: 0,
    bombs: 0,
    ghostUntil: 0,
  };
  return state;
}

export function closeChain(state, events) {
  if (state.chain.len > 0) {
    state.chains.push({ color: state.chain.color, len: state.chain.len });
    events.push({ type: 'chainBreak', color: state.chain.color, len: state.chain.len, value: state.chain.value || 0 });
  }
  state.chain.color = -1;
  state.chain.len = 0;
  state.chain.value = 0;
}

function endIfDrained(state, events) {
  if (state.energy < 0) state.energy = 0;
  if (!state.over && state.energy <= 0) {
    closeChain(state, events);
    state.over = true;
    events.push({ type: 'end' });
    return true;
  }
  return false;
}

function settleOverheadRockfall(state, events, row, col) {
  if (row <= 0 || col < 0 || col >= COLS) return;
  if (!state.settledRocks) state.settledRocks = new Set();
  const ghostActive = !!(state.ghostUntil && state.ghostUntil > state.moves.length);
  if (ghostActive) return;
  const key = (row - 1) * COLS + col;
  if (state.settledRocks.has(key)) return;
  if (state.mined && state.mined.has(key)) return;
  if (state.rubble && state.rubble.has(key)) return;
  let overTile;
  try { overTile = state.tileAt(state.seed, row - 1, col); } catch { overTile = 0; }
  if (overTile !== T.ROCKFALL) return;
  if ((state.shield || 0) > 0) {
    state.shield--;
    events.push({ type: 'shieldBlock' });
  } else {
    state.energy = Math.max(0, state.energy - (CONFIG.cost.rockfall || 5));
    if (state.chain && state.chain.len > 0) closeChain(state, events);
    events.push({ type: 'rockfall' });
  }
  state.settledRocks.add(key);
  // A falling boulder replaces whatever was in that cell: drop stale hit/crack state.
  if (state.rockHits) state.rockHits.delete(key);
  if (Array.isArray(state.cracks)) state.cracks = state.cracks.filter((c) => (c.row * CONFIG.cols + c.col) !== key);
  events.push({ type: 'rockFall', fromRow: row - 1, toRow: row, col });
}

// oneTile(state, dir, fast) mutates state for a single tile dig and returns its events.
function oneTile(state, dir, fast) {
  const events = [];
  if (state.over) return events;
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

  // Sand rock: a rockfall tile directly overhead falls when the miner stands under it.
  settleOverheadRockfall(state, events, state.row, state.col);
  if (state.over) return events;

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
  // With speed active, a single hit counts as two hits.
  const ghostActive = !!(state.ghostUntil && state.ghostUntil > state.moves.length);
  if ((tile === T.ROCK || tile === T.HARDROCK) && !ghostActive) {
    let hits = state.rockHits.get(key) || 0;
    const hp = rockHpAt(state.seed, nr, nc) + (tile === T.HARDROCK ? 2 : 0);
    state.energy -= CONFIG.cost.rock;
    // Upgrade (e): deeper rock hardness handling, zone 1 and below only.
    const deepPower = (state.mods && state.mods.deepRockPower && zoneFor(nr) >= 1)
      ? Math.max(0, Math.floor(Number(state.mods.deepRockPower))) : 0;
    const add = (fast ? 2 : 1) + deepPower;
    hits = Math.min(hp, hits + add);
    events.push({ type: 'rockHit', hits, hp, hard: tile === T.HARDROCK });
    if (hits < hp) {
      state.rockHits.set(key, hits);
      events.push({ type: 'blocked' });
      endIfDrained(state, events);
      return events;
    }
    state.rockHits.delete(key);
    if (Array.isArray(state.cracks)) state.cracks = state.cracks.filter((c) => (c.row * CONFIG.cols + c.col) !== key);
    tile = T.EMPTY;
    // Upgrade (a): ore per crack, paid by the app through the economy layer.
    if (state.mods && Number(state.mods.orePerCrack) > 0) {
      events.push({ type: 'ore', amount: Math.max(0, Math.floor(Number(state.mods.orePerCrack))), key, row: nr, col: nc });
    }
  }
  // v22: geode treasure — instant bonus
  if (tile === T.GEODE) {
    state.score += 50;
    events.push({ type: 'geode', bonus: 50 });
  }
  // v23: items
  if (tile === T.SHIELD) { state.shield = (state.shield || 0) + 1; events.push({ type: 'shield' }); }
  if (tile === T.MAGNET) {
    state.magnet = (state.magnet || 0) + 1;
    events.push({ type: 'magnet' });
  }
  if (tile === T.DOUBLER) { state.doublerCharges = (state.doublerCharges || 0) + 3; events.push({ type: 'doubler' }); }
  if (tile === T.BOMB) {
    state.bombs = (state.bombs || 0) + 1;
    events.push({ type: 'bomb' });
  }
  if (tile === T.GHOST) {
    const dur = (CONFIG && CONFIG.ghostMoves) ? CONFIG.ghostMoves : 12;
    state.ghostUntil = (state.moves.length + 1) + dur;
    events.push({ type: 'ghost' });
  }
  if (tile === T.CANDLE) {
    events.push({ type: 'candle' });
  }
  if (tile === T.SPEEDPICK) {
    state.speedPick = (state.speedPick || 0) + 1;
    events.push({ type: 'speedPick' });
    // Speed lasts for a fixed number of following moves (deterministic, replayable).
    const dur = (CONFIG && CONFIG.speedPickMoves) ? CONFIG.speedPickMoves : 8;
    state.fastUntil = (state.moves.length + 1) + dur;
  }

  const passThroughRock = ghostActive && (tile === T.ROCK || tile === T.HARDROCK || tile === T.ROCKFALL);
  if (!passThroughRock) state.mined.add(key);
  state.row = nr;
  state.col = nc;
  // Sand rock: stepping into the cell right under a rockfall makes it drop.
  settleOverheadRockfall(state, events, state.row, state.col);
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
    const bonus = 60 * (newMs - prevMs);
    state.score += bonus;
    state.energy = Math.min(state.energyMax || CONFIG.energyMax, state.energy + 4);
    events.push({ type: 'milestone', depth: state.depth, bonus });
  }

  // 3. Energy cost.
  let cost = CONFIG.cost[kindOf(tile)] || 1;
  if ((tile === T.ROCK || tile === T.HARDROCK) && zoneFor(nr) === 0) cost = 1;
  if (ghostActive) cost = 0;
  state.energy -= cost;
  events.push({ type: 'move', dir, row: nr, col: nc, tile });

  // 4. Effects.
  if (isGem(tile)) {
    const c = gemColor(tile);
    if (state.chain.color === c) {
      state.chain.len++;
    } else {
      closeChain(state, events);
      state.chain.color = c;
      state.chain.len = 1;
    }
    const len = state.chain.len;
    let pts = len * multFor(len);
    if (state.doublerCharges && state.doublerCharges > 0) {
      pts *= 2;
      state.doublerCharges--;
      events.push({ type: 'doubled' });
    }
    // Upgrade (f): gem value multiplier (percent, default 100).
    if (state.mods && Number(state.mods.gemPct) > 0 && Number(state.mods.gemPct) !== 100) {
      pts = Math.round(pts * Number(state.mods.gemPct) / 100);
    }
    state.score += pts;
    state.chain.value = (state.chain.value || 0) + pts;
    if (len > state.longest) state.longest = len;
    events.push({ type: 'gem', color: c, len, pts });
  } else if (tile === T.ROCKFALL && !ghostActive) {
    if (state.shield && state.shield > 0) {
      state.shield--;
      events.push({ type: 'shieldBlock' });
    } else {
      closeChain(state, events);
      events.push({ type: 'rockfall' });
    }
  } else if (tile === T.BATTERY) {
    state.energy = Math.min(state.energyMax || CONFIG.energyMax, state.energy + CONFIG.batteryGain);
    events.push({ type: 'battery' });
  }

  if (state.magnetMoves && state.magnetMoves > 0) state.magnetMoves--;
  // 5. End check. The battery effect runs before this check.
  endIfDrained(state, events);
  return events;
}

// Use a stored bomb. Returns events; consumes one bomb only if rocks are in range.
export function useBomb(state) {
  const events = [];
  if (!state || state.over || !(state.bombs > 0)) return events;
  const COLS = CONFIG.cols;
  const rocks = [];
  for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]]) {
    const rr = state.row + dr, cc = state.col + dc;
    if (rr < 0 || cc < 0 || cc >= COLS) continue;
    const key = rr * COLS + cc;
    if (state.mined && state.mined.has(key)) continue;
    const t = state.tileAt(state.seed, rr, cc);
    if (t !== T.ROCK && t !== T.HARDROCK && t !== T.ROCKFALL) continue;
    rocks.push(key);
  }
  if (rocks.length === 0) {
    events.push({ type: 'bombNoTarget' });
    return events;
  }
  state.bombs--;
  for (const key of rocks) {
    state.mined.add(key);
    // Clear any partial-hit/crack state so nothing stale remains on the now-empty tile.
    if (state.rockHits) state.rockHits.delete(key);
    if (Array.isArray(state.cracks)) state.cracks = state.cracks.filter((c) => (c.row * CONFIG.cols + c.col) !== key);
    if (state.settledRocks) state.settledRocks.delete(key);
  }
  events.push({ type: 'bombUse', count: rocks.length });
  events.push({ type: 'bombClear', count: rocks.length });
  return events;
}

// step(state, dir) mutates the state and returns the events of this move.
// dir: 0 = left, 1 = right, 2 = down.
// With speed active, one step digs up to two tiles in the same direction.
export function step(state, dir, fastOverride) {
  const events = [];
  if (state.over) return events;
  if (dir !== 0 && dir !== 1 && dir !== 2) return events;
  const fast = (fastOverride === undefined)
    ? (state.fastUntil !== undefined && state.moves.length < state.fastUntil)
    : !!fastOverride;
  let moved = true;
  let guard = 0;
  while (moved && guard < (fast ? 2 : 1)) {
    guard++;
    const ev = oneTile(state, dir, fast);
    events.push(...ev);
    moved = ev.some((e) => e.type === 'move');
    if (state.over) break;
  }
  return events;
}


// Apply one magnet pull of a gem at (row,col) to the miner. Used by the app
// timer; keeps scoring identical to a normal same-colour gem.
export function magnetPull(state, row, col) {
  const events = [];
  if (!state || state.over) return events;
  if (state.chain.color < 0) return events;
  const key = row * COLS + col;
  if (!state.mined) state.mined = new Set();
  if (state.mined.has(key)) return events;
  const tile = state.tileAt(state.seed, row, col);
  if (!isGem(tile)) return events;
  if (gemColor(tile) !== state.chain.color) return events;
  state.mined.add(key);
  const c = state.chain.color;
  state.chain.len++;
  const len = state.chain.len;
  let pts = len * multFor(len);
  if (state.doublerCharges && state.doublerCharges > 0) {
    pts *= 2;
    state.doublerCharges--;
    events.push({ type: 'doubled' });
  }
  if (state.mods && Number(state.mods.gemPct) > 0 && Number(state.mods.gemPct) !== 100) {
    pts = Math.round(pts * Number(state.mods.gemPct) / 100);
  }
  state.score += pts;
  state.chain.value = (state.chain.value || 0) + pts;
  if (len > state.longest) state.longest = len;
  events.push({ type: 'magnetPull', row, col, pts });
  events.push({ type: 'gem', color: c, len, pts });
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
  const ghostActive = !!(state.ghostUntil && state.ghostUntil > state.moves.length);
  if (ghostActive) return true;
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
    if (tile === T.ROCK || tile === T.HARDROCK) {
      // A rock hit costs energy and leaves the miner in place until the rock breaks.
      const hits = (state.rockHits && state.rockHits.get(key)) || 0;
      const hp = rockHpAt(state.seed, nr, nc) + (tile === T.HARDROCK ? 2 : 0);
      const hitCost = CONFIG.cost.rock;
      const deepPower = (state.mods && state.mods.deepRockPower && zoneFor(nr) >= 1)
        ? Math.max(0, Math.floor(Number(state.mods.deepRockPower))) : 0;
      const last = hits + 1 + deepPower >= hp;
      const total = last ? hitCost + CONFIG.cost.empty : hitCost;
      if (state.energy - total >= 0) return true;
      continue;
    }
    let ne = state.energy - cost;
    if (tile === T.BATTERY) ne = Math.min(state.energyMax || CONFIG.energyMax, ne + CONFIG.batteryGain);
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
export function simulate(seedStr, moveStr, pulls = []) {
  const moves = decodeMoves(moveStr);
  if (!moves) return { ...INVALID, chains: [] };
  const state = createState(seedStr);
  const sorted = Array.isArray(pulls) ? pulls.slice().sort((a, b) => (a.i || 0) - (b.i || 0)) : [];
  let pi = 0;
  for (let mi = 0; mi < moves.length; mi++) {
    if (state.over) return { ...INVALID, chains: [] };
    while (pi < sorted.length && (sorted[pi].i || 0) <= mi) {
      magnetPull(state, sorted[pi].r, sorted[pi].c);
      pi++;
    }
    step(state, moves[mi]);
  }
  while (pi < sorted.length) {
    magnetPull(state, sorted[pi].r, sorted[pi].c);
    pi++;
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


