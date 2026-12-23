import { clearCache } from '../src/engine/gen.js';
import { CONFIG } from '../src/engine/config.js';
import { T, getTile, isGem, gemColor } from '../src/engine/gen.js';
import { createState, step, hasLegalMove, magnetPull } from '../src/engine/engine.js';
import { dailySeed } from '../src/engine/daily.js';

const COLS = CONFIG.cols;

function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const STYLES = ['greedyDown', 'gemChaser', 'itemHunter', 'cautious', 'chainBuilder', 'tunnelAvoider'];

function neighbors(state) {
  const out = [];
  for (const dir of [0, 1, 2]) {
    let nr = state.row, nc = state.col;
    if (dir === 0) nc--; else if (dir === 1) nc++; else nr++;
    if (nc < 0 || nc >= COLS) continue;
    const key = nr * COLS + nc;
    const mined = state.mined && state.mined.has(key);
    const tile = mined ? T.EMPTY : getTile(state.seed, nr, nc);
    out.push({ dir, nr, nc, tile, key, mined });
  }
  return out;
}

function pickMove(state, style) {
  const nbrs = neighbors(state);
  if (nbrs.length === 0) return null;
  // legal filter by energy
  const legal = nbrs.filter(n => {
    let t = n.tile;
    const rock = t === T.ROCK || t === T.HARDROCK;
    if (rock) {
      const hits = (state.rockHits && state.rockHits.get(n.key)) || 0;
      const hp = (t === T.HARDROCK ? 2 : 0) + 2 + Math.floor(0); // placeholder, real in engine
      // use engine rockHpAt
      return true;
    }
    return true;
  });
  // We'll just let engine decide legality; pick candidate and verify step produces move/rockHit
  let choice = null;
  if (style === 'greedyDown') {
    choice = nbrs.find(n => n.dir === 2) || nbrs[0];
  } else if (style === 'gemChaser') {
    // prefer gem neighbor; then down
    const gems = nbrs.filter(n => isGem(n.tile));
    if (gems.length) {
      // pick gem matching chain color if possible
      const match = gems.find(n => gemColor(n.tile) === state.chain.color);
      choice = match || gems[0];
    } else {
      choice = nbrs.find(n => n.dir === 2) || nbrs[0];
    }
  } else if (style === 'itemHunter') {
    const items = nbrs.filter(n => [T.SHIELD, T.MAGNET, T.DOUBLER, T.BOMB, T.SPEEDPICK, T.BATTERY, T.GEODE].includes(n.tile));
    if (items.length) choice = items[0];
    else choice = nbrs.find(n => n.dir === 2) || nbrs[0];
  } else if (style === 'cautious') {
    // prefer lowest cost, avoid rockfall, prefer down
    let best = null, bestCost = Infinity;
    for (const n of nbrs) {
      let cost = CONFIG.cost[ (n.tile===T.ROCK||n.tile===T.HARDROCK)?'rock':(n.tile===T.ROCKFALL?'rockfall':'empty') ] || 1;
      // adjust rock cost
      if (n.tile === T.ROCK || n.tile === T.HARDROCK) cost = CONFIG.cost.rock;
      if (n.tile === T.ROCKFALL) cost = CONFIG.cost.rockfall;
      if (n.tile === T.BATTERY) cost = 0; // beneficial
      if (cost < bestCost || (cost === bestCost && n.dir === 2)) { bestCost = cost; best = n; }
    }
    choice = best;
  } else if (style === 'chainBuilder') {
    // prefer gem matching current chain color; else start new chain with a gem; avoid breaking
    const match = nbrs.find(n => isGem(n.tile) && gemColor(n.tile) === state.chain.color && state.chain.color !== -1);
    if (match) choice = match;
    else {
      const gem = nbrs.find(n => isGem(n.tile));
      if (gem) choice = gem;
      else choice = nbrs.find(n => n.dir === 2) || nbrs[0];
    }
  } else if (style === 'tunnelAvoider') {
    // avoid rockfall tiles; prefer empty/dirt/gem; down
    const safe = nbrs.filter(n => n.tile !== T.ROCKFALL && n.tile !== T.HARDROCK);
    if (safe.length) {
      const down = safe.find(n => n.dir === 2);
      choice = down || safe[0];
    } else {
      choice = nbrs.find(n => n.dir === 2) || nbrs[0];
    }
  }
  return choice ? choice.dir : 2;
}

import { rockHpAt } from '../src/engine/engine.js';

function runSession(seed, style) {
  clearCache();
  const state = createState(seed);
  const log = {
    seed, style, moves: 0, score: 0, depth: 0, chain: 0, items: {},
    itemEffects: { shieldBlock: 0, magnet: 0, doubled: 0, bombClear: 0, speedPick: 0, geode: 0, battery: 0 },
    energyUpNoBattery: 0,
    stuckWhileAlive: false,
    illegalMove: false,
    exception: null,
    scoreDepthMismatch: false,
    noLegalWhileAlive: false,
    result: 'ok',
    prevScore: 0, prevDepth: 0, prevEnergy: state.energy,
  };
  const itemNames = ['shield','magnet','doubler','bomb','speedPick','battery','geode'];
  for (const n of itemNames) log.items[n] = 0;

  let guard = 0;
  let prevScore = 0, prevDepth = 0, prevEnergy = state.energy;
  while (!state.over && guard < 5000) {
    guard++;
    if (!hasLegalMove(state)) {
      log.noLegalWhileAlive = true;
      log.stuckWhileAlive = true;
      break;
    }
    const dir = pickMove(state, style);
    let energyBefore = state.energy;
    let scoreBefore = state.score;
    let depthBefore = state.depth;
    let ev;
    try {
      ev = step(state, dir);
    } catch (e) {
      log.exception = e.message;
      log.result = 'exception';
      break;
    }
    if (!Array.isArray(ev)) { log.illegalMove = true; break; }
    // empty events while not over and not a wall? 
    if (ev.length === 0 && !state.over) {
      // could be invalid dir; flag
      log.illegalMove = true;
    }
    // track item pickups
    for (const e of ev) {
      if (e.type === 'shield') { log.items.shield++; }
      if (e.type === 'magnet') { log.items.magnet++; }
      if (e.type === 'doubler') { log.items.doubler++; }
      if (e.type === 'bomb') { log.items.bomb++; }
      if (e.type === 'speedPick') { log.items.speedPick++; }
      if (e.type === 'geode') { log.items.geode++; log.itemEffects.geode++; }
      if (e.type === 'battery') { log.items.battery++; log.itemEffects.battery++; }
      if (e.type === 'shieldBlock') { log.itemEffects.shieldBlock++; }
      if (e.type === 'doubled') { log.itemEffects.doubled++; }
      if (e.type === 'bombClear') { log.itemEffects.bombClear++; }
      if (e.type === 'magnetPull') { log.itemEffects.magnet++; }
    }
    // energy up without battery/milestone
    if (state.energy > energyBefore && !ev.some(e => e.type === 'battery' || e.type === 'milestone')) {
      log.energyUpNoBattery++;
    }
    // score/depth monotonic
    if (state.score < prevScore || state.depth < prevDepth) {
      log.scoreDepthMismatch = true;
    }
    prevScore = state.score;
    prevDepth = state.depth;
    // Simulate app magnet timer: pull one adjacent same-colour gem while magnet active.
    if (state.magnet > 0 && state.chain && state.chain.color >= 0) {
      try {
        let best = null, bestDist = 99;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const rr = state.row + dr, cc = state.col + dc;
            if (rr < 0 || cc < 0 || cc >= COLS) continue;
            const key2 = rr * COLS + cc;
            if (state.mined && state.mined.has(key2)) continue;
            const t2 = getTile(state.seed, rr, cc);
            if (t2 !== T.GEM0 + state.chain.color) continue;
            const d = Math.abs(dr) + Math.abs(dc);
            if (d < bestDist) { bestDist = d; best = { r: rr, c: cc }; }
          }
        }
        if (best) {
          const evs = magnetPull(state, best.r, best.c);
          for (const e of evs) {
            if (e.type === 'magnetPull') log.itemEffects.magnet++;
            if (e.type === 'doubled') log.itemEffects.doubled++;
          }
        }
      } catch (e) { log.exception = 'magnetPull: ' + e.message; }
    }
    log.moves = state.moves.length;
  }
  // final
  log.score = state.score;
  log.depth = state.depth;
  log.chain = state.chain.len;
  log.moves = state.moves.length;
  if (state.over) log.result = 'died/ended';
  else if (log.noLegalWhileAlive) log.result = 'stuck';
  else log.result = 'guard';
  // check item visibility: if item collected but no state change? For shield/magnet/doubler/bomb/speedPick, the pickup event itself is the state change (counter++). Track collected counts already. "visibly changed state" — we consider pickup event as change. For shieldBlock needs shield>0 and rockfall. Hard to guarantee in random runs; just report counts.
  return { state, log };
}

// Run 30 sessions
const baseDate = '2026-12-20';
const sessions = [];
for (let i = 0; i < 30; i++) {
  const date = addDays(baseDate, i);
  const salt = i; // varied salt
  const seed = `vein1|${date}|${salt}`;
  const style = STYLES[i % STYLES.length];
  const { log } = runSession(seed, style);
  sessions.push(log);
}

// Print summary
console.log('SEED | MOVES | SCORE | RESULT | items(shield/magnet/doubler/bomb/speed/geode/batt) | effects(shieldBlock/magnetPull/doubled/bombClear/geode/battery) | flags');
for (const l of sessions) {
  const items = [l.items.shield,l.items.magnet,l.items.doubler,l.items.bomb,l.items.speedPick,l.items.geode,l.items.battery].join('/');
  const eff = [l.itemEffects.shieldBlock,l.itemEffects.magnet,l.itemEffects.doubled,l.itemEffects.bombClear,l.itemEffects.geode,l.itemEffects.battery].join('/');
  const flags = [];
  if (l.exception) flags.push('EXC:' + l.exception);
  if (l.illegalMove) flags.push('ILLEGAL');
  if (l.noLegalWhileAlive) flags.push('STUCK');
  if (l.scoreDepthMismatch) flags.push('MISMATCH');
  if (l.energyUpNoBattery) flags.push('ENERGYUPx' + l.energyUpNoBattery);
  console.log(`${l.seed} | ${l.moves} | ${l.score} | ${l.result} | ${items} | ${eff} | ${flags.join(',') || 'none'}`);
}

// Aggregate bugs
console.log('\n=== AGGREGATE ===');
console.log('sessions:', sessions.length);
console.log('min moves:', Math.min(...sessions.map(s=>s.moves)));
console.log('avg moves:', (sessions.reduce((a,s)=>a+s.moves,0)/sessions.length).toFixed(1));
console.log('exceptions:', sessions.filter(s=>s.exception).length);
console.log('illegal moves:', sessions.filter(s=>s.illegalMove).length);
console.log('stuck:', sessions.filter(s=>s.noLegalWhileAlive).length);
console.log('mismatch:', sessions.filter(s=>s.scoreDepthMismatch).length);
console.log('energyUpNoBattery total:', sessions.reduce((a,s)=>a+s.energyUpNoBattery,0));
console.log('item totals:', ['shield','magnet','doubler','bomb','speedPick','geode','battery'].map(n=>n+':'+sessions.reduce((a,s)=>a+s.items[n],0)).join(' '));
console.log('effect totals:', Object.keys(sessions[0].itemEffects).map(k=>k+':'+sessions.reduce((a,s)=>a+s.itemEffects[k],0)).join(' '));
