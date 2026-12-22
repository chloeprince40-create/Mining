// VEIN rules engine. Pure: no DOM, no Date, no Math.random.
import { CONFIG } from './config.js';
import { T, isGem, gemColor, kindOf, getTile } from './gen.js';

const COLS = CONFIG.cols;

export function zoneFor(row) {
  const zones = CONFIG.zones;
  let z = 0;
  for (let i = zones.length - 1; i >= 0; i--) {
    if (row >= zones[i].fromRow) { z = i; break; }
  }
  return z;
}

function caveInK(row) {
  const ts = (CONFIG.caveIn && CONFIG.caveIn.thresholds) || [[0, 6]];
  let k = ts[0][1];
  for (const [min, val] of ts) {
    if (row >= min) k = val;
  }
  return k;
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
    chain: { color: -1, len: 0 },
    longest: 0,
    moves: [],
    over: false,
    mined: new Set(),
    chains: [],
    cracks: [],
    rubble: new Set(),
    rockHits: new Map(),
    speed: 0,
    caveIn: false,
    pendingCaveIns: [],
    zone: 0,
    pendingEvent: null,
    activeEvent: null,
    gemPocket: 0,
    narrow: 0,
    lastEventDepth: -100,
    shield: 0,
    magnet: 0,
    doubler: false,
  };
}

function closeChain(state, events) {
  if (state.chain.len > 0) {
    state.chains.push({ color: state.chain.color, len: state.chain.len });
    events.push({ type: 'chainBreak', len: state.chain.len });
  }
  state.chain.color = -1;
  state.chain.len = 0;
  state.doubler = false;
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
  if (state.narrow > 0 && (nc === 0 || nc === COLS - 1)) {
    events.push({ type: 'blocked' });
    return events;
  }

  // 2. Tile and position.
  const key = nr * COLS + nc;
  let tile;
  if (!state.rubble) state.rubble = new Set();
  if (state.rubble.has(key)) {
    tile = T.EMPTY;
    state.rubble.delete(key);
    if (!state.mined.has(key)) state.mined.add(key);
  } else if (state.mined.has(key)) {
    tile = T.EMPTY;
  } else {
    tile = state.tileAt(state.seed, nr, nc);
    state.mined.add(key);
  }
  if (tile === T.ROCK) {
    if (state.shield > 0) {
      state.shield--;
      state.rubble.add(key);
      state.rockHits.delete(key);
      tile = T.EMPTY;
    } else {
      const hits = state.rockHits.get(key) || 0;
      const required = state.zone >= 2 ? 3 : 2;
      if (hits < required) {
      state.rockHits.set(key, hits + 1);
      events.push({ type: 'rockHit', hits: hits + 1 });
      events.push({ type: 'blocked' });
      return events;
    }
    state.rubble.add(key);
    state.rockHits.delete(key);
    tile = T.EMPTY;
  }
  }
  if (tile === T.HARDROCK && state.energy < 10) {
    events.push({ type: 'blocked' });
    return events;
  }
  state.row = nr;
  state.col = nc;
  if (nr > state.depth) state.depth = nr;
  state.moves.push(dir);

  // Zone change detection.
  const newZone = zoneFor(state.depth);
  if (newZone !== state.zone) {
    state.zone = newZone;
    events.push({ type: 'zoneChange', zone: newZone, name: CONFIG.zones[newZone].name });
  }

  // Event triggers (one at a time, with warning).
  if (!state.pendingEvent && !state.activeEvent) {
    const ev = CONFIG.events;
    const depth = state.depth;
    const sinceLast = depth - state.lastEventDepth;
    let trigger = null;
    if (depth >= ev.rockCluster && sinceLast >= ev.repeatEvery) {
      const types = ['rockCluster', 'speedRush', 'gemPocket', 'narrowShaft'];
      trigger = types[Math.floor(depth / ev.repeatEvery) % types.length];
    }
    if (trigger) {
      // repeat events every repeatEvery rows after first
      state.pendingEvent = { type: trigger, countdown: 2 };
      state.lastEventDepth = depth;
      events.push({ type: 'eventWarning', event: trigger });
    }
  }
  // Pending event countdown.
  if (state.pendingEvent) {
    state.pendingEvent.countdown -= 1;
    if (state.pendingEvent.countdown <= 0) {
      const t = state.pendingEvent.type;
      state.pendingEvent = null;
      state.activeEvent = { type: t, remaining: 5 };
      events.push({ type: 'eventStart', event: t });
      if (t === 'speedRush') state.speed = Math.max(state.speed, 5);
      if (t === 'gemPocket') state.gemPocket = 5;
      if (t === 'narrowShaft') state.narrow = 8;
      if (t === 'rockCluster') {
        // drop rocks in 3 adjacent columns around player
        if (!state.rubble) state.rubble = new Set();
        for (let dc = -1; dc <= 1; dc++) {
          const c = state.col + dc;
          if (c < 0 || c >= COLS) continue;
          const r = Math.max(0, state.row - 3);
          const rk = r * COLS + c;
          if (rk === state.row * COLS + state.col) continue;
          if (!state.rubble.has(rk)) state.rubble.add(rk);
        }
        events.push({ type: 'rockClusterDrop' });
      }
    }
  }
  // Active event tick.
  if (state.activeEvent) {
    state.activeEvent.remaining -= 1;
    if (state.activeEvent.remaining <= 0) {
      events.push({ type: 'eventEnd', event: state.activeEvent.type });
      state.activeEvent = null;
    }
  }
  if (state.gemPocket > 0) state.gemPocket -= 1;
  if (state.magnet > 0) state.magnet -= 1;
  if (state.narrow > 0) state.narrow -= 1;

  // Cave-in: a 3-tile band of ceiling above the miner cracks each move.
  const crackRow = nr - 1;
  if (crackRow >= 0) {
    if (!state.cracks) state.cracks = [];
    if (!state.rubble) state.rubble = new Set();
    const half = state.zone >= 3 ? 2 : state.zone >= 1 ? 1 : 0;
    for (let dcol = -half; dcol <= half; dcol++) {
      const col = nc + dcol;
      if (col < 0 || col >= COLS) continue;
      const ckey = crackRow * COLS + col;
      if (state.rubble.has(ckey)) continue;
      if (state.cracks.some((cr) => cr.row === crackRow && cr.col === col)) continue;
      state.cracks.push({ row: crackRow, col, move: state.moves.length, k: caveInK(crackRow) });
    }
  }
  // Process falls: oldest cracked tiles break loose on schedule.
  if (state.cracks.length) {
    const remaining = [];
    for (const cr of state.cracks) {
      const age = state.moves.length - cr.move;
      if (age >= cr.k) {
        const destCol = cr.col;
        let destRow;
        if (state.col === destCol) {
          destRow = state.row;
        } else {
          destRow = Math.max(cr.row + 1, state.row);
          while (destRow < 100000) {
            const dk = destRow * COLS + destCol;
            if (!state.mined.has(dk) || state.rubble.has(dk)) break;
            destRow++;
          }
        }
        const destKey = destRow * COLS + destCol;
        if (state.row === destRow && state.col === destCol) {
          events.push({ type: 'rockFall', fromRow: -1, toRow: destRow, col: destCol });
          closeChain(state, events);
          state.caveIn = true;
          if (!state.pendingCaveIns) state.pendingCaveIns = [];
          state.pendingCaveIns.push({ col: destCol, row: destRow });
          events.push({ type: 'caveIn' });
        } else {
          if (destRow < 0) { /* skip rocks above the shaft top */ }
          else if (state.rubble.has(destKey)) { /* already occupied, do not stack */ }
          else {
            state.rubble.add(destKey);
            events.push({ type: 'rockFall', fromRow: -1, toRow: destRow, col: destCol });
          }
        }
      } else {
        remaining.push(cr);
      }
    }
    state.cracks = remaining;
  }

  // Rock gravity: any rubble without support falls straight down until it lands.
  const gravEvents = applyGravity(state);
  for (const ge of gravEvents) events.push(ge);
  // The miner never stands on rubble: clear debris from her cell.
  if (state.rubble) state.rubble.delete(state.row * COLS + state.col);

  // 3. Energy cost (speed burst makes the next few digs free).
  let cost = CONFIG.cost[kindOf(tile)];
  if (state.speed > 0) { cost = 0; state.speed--; }
  state.energy -= cost;
  events.push({ type: 'move', dir, row: nr, col: nc, tile });

  // 4. Effects.
  if (isGem(tile)) {
    let c = gemColor(tile);
    if ((state.gemPocket > 0 || state.magnet > 0) && state.chain.color >= 0) c = state.chain.color;
    if (state.chain.color === c) {
      state.chain.len++;
    } else {
      closeChain(state, events);
      state.chain.color = c;
      state.chain.len = 1;
    }
    const len = state.chain.len;
    const pts = (state.doubler ? 2 : 1) * (len * multFor(len));
    state.score += pts;
    if (len > state.longest) state.longest = len;
    events.push({ type: 'gem', color: c, len, pts });
    if (c === 1) { state.speed = Math.max(state.speed, 5); events.push({ type: 'speed', moves: 5 }); }
    if (c === 2) { state.energy = Math.min(CONFIG.energyMax, state.energy + 8); events.push({ type: 'energyGem' }); }
    if (c === 3) { state.score += 5; events.push({ type: 'wild', pts: 5 }); }
  } else if (tile === T.LAVA) {
    closeChain(state, events);
    events.push({ type: 'lava' });
  } else if (tile === T.BATTERY) {
    state.energy = Math.min(CONFIG.energyMax, state.energy + CONFIG.batteryGain);
    events.push({ type: 'battery' });
  } else if (tile === T.SPEEDPICK) {
    state.speed = Math.max(state.speed, 5);
    events.push({ type: 'speedPick' });
  } else if (tile === T.SHIELD) {
    state.shield += 1;
    events.push({ type: 'shield' });
  } else if (tile === T.MAGNET) {
    state.magnet = 3;
    events.push({ type: 'magnet' });
  } else if (tile === T.DOUBLER) {
    state.doubler = true;
    events.push({ type: 'doubler' });
  } else if (tile === T.BOMB) {
    for (let c = 0; c < COLS; c++) {
      const k = state.row * COLS + c;
      state.mined.add(k);
      state.rubble.delete(k);
      state.rockHits.delete(k);
    }
    events.push({ type: 'bomb' });
  } else if (tile === T.ROCK) {
    events.push({ type: 'rock' });
  }

  // 5. End check. The battery effect runs before this check.
  if (!state.over && state.energy <= 0) {
    closeChain(state, events);
    state.over = true;
    events.push({ type: 'end' });
  }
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
  const COLS = CONFIG.cols;
  for (const d of [0, 1, 2]) {
    let nr = state.row, nc = state.col;
    if (d === 0) nc--;
    else if (d === 1) nc++;
    else nr++;
    if (nc < 0 || nc >= COLS) continue;
  if (state.narrow > 0 && (nc === 0 || nc === COLS - 1)) continue;
    const key = nr * COLS + nc;
    let tile;
    if (state.rubble && state.rubble.has(key)) {
      tile = T.EMPTY;
    } else if (state.mined && state.mined.has(key)) {
      tile = T.EMPTY;
    } else {
      tile = state.tileAt(state.seed, nr, nc);
    }
    // A rock can always be tapped to deal damage, so it counts as a legal move.
    if (tile === T.ROCK) return true;
    if (tile === T.HARDROCK && state.energy < 10) continue;
    let cost = CONFIG.cost[kindOf(tile)];
    if (state.speed > 0) cost = 0;
    let ne = state.energy - cost;
    if (tile === T.BATTERY) ne = Math.min(CONFIG.energyMax, ne + CONFIG.batteryGain);
    if (ne >= 0) return true;
  }
  return false;
}

export function applyGravity(state) {
  if (!state || !state.rubble) return [];
  const COLS = CONFIG.cols;
  const falls = [];
  let changed = true;
  // Guard against runaway loops.
  let guard = 0;
  while (changed && guard < 100000) {
    guard++;
    changed = false;
    // Process from the bottom up so rocks stack instead of overlapping.
    const keys = [...state.rubble].sort((a, b) => b - a);
    for (const key of keys) {
      const row = Math.floor(key / COLS);
      const col = key % COLS;
      if (row + 1 >= 100000) continue;
      const below = (row + 1) * COLS + col;
      // Miner counts as solid support.
      if (state.row === row + 1 && state.col === col) continue;
      const belowRubble = state.rubble.has(below);
      let belowSolid = false;
      if (!belowRubble) {
        const belowMined = state.mined && state.mined.has(below);
        if (!belowMined) {
          // Unmined tile (or out of generated range) is solid support.
          belowSolid = true;
        }
      }
      if (belowRubble || belowSolid) continue;
      // below is empty mined space: fall.
      state.rubble.delete(key);
      state.rubble.add(below);
      falls.push({ type: 'rockFall', fromRow: row, toRow: row + 1, col });
      changed = true;
    }
  }
  // Never leave rubble on the miner's cell.
  if (state.rubble && Number.isInteger(state.row) && Number.isInteger(state.col)) {
    state.rubble.delete(state.row * COLS + state.col);
  }
  return falls;
}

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
