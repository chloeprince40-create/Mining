import { createState, step, hasLegalMove, useBomb } from '../../src/engine/engine.js';
import { dailyMap } from '../../src/engine/daily.js';
import * as darkmode from '../../src/app/darkmode.js';
import crypto from 'node:crypto';

function h01(s) {
  const buf = crypto.createHash('sha256').update(s).digest();
  return buf.readUInt32BE(0) / 0xffffffff;
}

function tileAt(state, row, col) {
  try { return state.tileAt(state.seed, row, col); } catch { return 0; }
}

// Score a possible move target. Higher is better.
function targetScore(state, dir) {
  let nr = state.row, nc = state.col;
  if (dir === 0) nc--; else if (dir === 1) nc++; else nr++;
  if (nc < 0 || nc >= 7) return -999;
  const key = nr * 7 + nc;
  let tile = 0;
  if (state.mined && state.mined.has(key)) tile = 0;
  else tile = tileAt(state, nr, nc);
  // T values: gem 5/6, battery 4, items 8-12,14,15, rock 2, rockfall 3
  if (tile === 5 || tile === 6) return 8;
  if (tile === 4) return 6;
  if (tile === 8 || tile === 9 || tile === 10 || tile === 11 || tile === 12 || tile === 14 || tile === 15) return 5;
  if (tile === 13) return 7; // geode
  if (tile === 0) return 2; // empty
  if (tile === 1) return 1; // dirt
  if (tile === 2 || tile === 7) return -1; // rock
  if (tile === 3) return -4; // rockfall
  return 0;
}

export function playRun(profile, seed, runIndex) {
  const state = createState(seed);
  const skill = profile.skill;
  let moves = 0;
  let progressMoves = 0;
  let lastDepth = 0;
  let stuck = 0;
  let itemsUsed = 0;
  let rockDeath = false;
  let darkNextDepthM = darkmode.darkTriggerDepth(seed);
  let darkUntilMove = -1;
  let darkCount = 0;
  const startEnergy = state.energy;
  while (!state.over && moves < 300) {
    if (!hasLegalMove(state)) break;
    // patience quit for low patience players on long runs
    if (profile.patience === 'low' && moves > 0 && moves - progressMoves > 18 && h01(profile.id + '|' + seed + '|' + moves) < 0.55) {
      break;
    }
    // use bomb if stuck or blocked and has bombs
    if (state.bombs > 0 && h01(profile.id + '|' + seed + '|bomb|' + moves) < (skill >= 3 ? 0.6 : 0.25)) {
      const ev = useBomb(state);
      if (ev.some(e => e.type === 'bombUse')) itemsUsed++;
    }
    const depthM = state.depth * 5;
    if (darkUntilMove >= 0 && moves >= darkUntilMove) {
      darkUntilMove = -1;
      const next = darkmode.rollNextDark(seed, depthM, moves);
      darkNextDepthM = (next == null) ? Infinity : next;
    }
    if (darkUntilMove < 0 && depthM >= darkNextDepthM) {
      const dur = darkmode.darkDurationMs(seed, depthM, moves);
      darkCount += 1;
      darkUntilMove = moves + Math.max(1, Math.ceil(dur / 1000));
    }
    // choose direction
    let candidates = [0, 1, 2].map(d => ({ d, s: targetScore(state, d) }));
    // skill-based noise
    if (skill <= 1) {
      // first-timers often just go down
      candidates = candidates.map(c => ({ ...c, s: c.d === 2 ? c.s + 3 : c.s }));
    }
    // mistakes
    if (h01(profile.id + '|' + seed + '|mistake|' + moves) < (skill >= 3 ? 0.05 : skill >= 2 ? 0.12 : 0.28)) {
      candidates[Math.floor(h01(profile.id + '|' + seed + '|md|' + moves) * 3)].s += 4;
    }
    candidates.sort((a, b) => b.s - a.s);
    const dir = candidates[0].d;
    const ev = step(state, dir);
    if (!rockDeath && (ev.some(e => e.type === 'rockfall') || ev.some(e => e.type === 'rockHit')) && state.over) rockDeath = true;
    const moved = ev.some(e => e.type === 'move');
    moves += moved ? 1 : 0;
    if (moved) {
      stuck = 0;
      if (ev.some(e => e.type === 'gem' || e.type === 'battery' || e.type === 'bomb' || e.type === 'shield')) itemsUsed += ev.filter(e => e.type === 'gem').length;
    } else {
      stuck++;
    }
    if (state.depth > lastDepth) { lastDepth = state.depth; progressMoves = moves; }
    if (stuck > 4) break;
    if (state.over) break;
  }
  return {
    score: state.score,
    depth: state.depth * 5,
    moves,
    itemsUsed,
    energyLeft: state.energy,
    over: state.over,
    quitEarly: !state.over && moves < 300,
    bestChain: state.longest,
    darkCount,
    rockDeath,
  };
}

export function playerDay(profile, date) {
  const dm = dailyMap(date);
  const seed = dm.seed;
  const habitRuns = profile.habit === 'hardcore' ? 3 : profile.habit === 'regular' ? 2 : 1;
  const maxRuns = profile.patience === 'low' ? Math.max(1, habitRuns - 1) : habitRuns;
  const runs = [];
  let quitReason = null;
  let bestDepth = 0, bestScore = 0, totalMoves = 0, totalItems = 0, totalDark = 0;
  for (let r = 0; r < maxRuns; r++) {
    const run = playRun(profile, seed, r);
    runs.push(run);
    bestDepth = Math.max(bestDepth, run.depth);
    bestScore = Math.max(bestScore, run.score);
    totalMoves += run.moves;
    totalItems += run.itemsUsed;
    totalDark += (run.darkCount || 0);
    if (run.quitEarly) {
      quitReason = assignQuitReason(profile, run, bestDepth, bestScore, totalMoves);
      break;
    }
  }
  if (!quitReason) {
    // satisfaction threshold
    let sat = 0;
    if (bestDepth >= 20) sat += 2;
    if (bestScore > 0) sat += 2;
    if (totalMoves >= 8) sat += 1;
    if (totalItems > 0) sat += 1;
    if (bestDepth >= 40) sat += 1;
    if (profile.patience === 'low' && bestDepth < 30) sat -= 1;
    if (profile.phone === 'low') sat -= 0.5;
    if (profile.phone === 'low' && bestDepth > 50) sat -= 0.5;
    if (sat < 5) {
      quitReason = assignQuitReason(profile, runs[runs.length-1], bestDepth, bestScore, totalMoves);
    }
  }
  return { seed, runs, bestDepth, bestScore, totalMoves, totalItems, totalDark, quitReason, maxRuns };
}

function assignQuitReason(profile, run, bestDepth, bestScore, totalMoves) {
  if (bestScore === 0) return 'no clear goal';
  if (bestDepth < 15) return 'no visible progress';
  if (!run || run.moves < 5) return 'too hard or confusing';
  if (profile.phone === 'low' && bestDepth > 40) return 'small screen strain';
  if (profile.source === 'tiktok' && bestScore < 60) return 'felt cheap or shallow';
  if (totalMoves < 8) return 'unclear controls';
  if (profile.patience === 'low' && bestDepth < 40) return 'too slow to reward';
  if (profile.habit === 'casual' && bestDepth > 60) return 'too long for a session';
  if (profile.age > 50 && bestDepth > 50) return 'too complex';
  if (profile.source === 'store' && bestScore < 40) return 'did not match store promise';
  if (profile.source === 'reddit' && bestDepth < 30) return 'community hype not met';
  return 'lost interest';
}

export function willReturn(profile, dayIndex, result, prevResult) {
  if (!result.quitReason) return true;
  // stated reasons to come back
  if (profile.source === 'friend' && result.bestDepth >= 40 && h01(profile.id + '|invite|' + dayIndex) > 0.92) return true;
  if (profile.source === 'ranking' && result.bestDepth >= 100) return true;
  return false;
}
