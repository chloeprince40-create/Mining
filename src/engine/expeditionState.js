// Expedition state. Pure: no Date, no Math.random, no DOM.
// An expedition is a run of connected levels. Each completed level is saved in
// the existing local save (S.expedition) so a reopen resumes the same run.
import { CONFIG } from './config.js';
import { ROUTE_IDS, levelSeed } from './expeditionRoutes.js';
import { levelReward, finalExpeditionReward, earnedRewards } from './expeditionRewards.js';

export const EXPEDITION_LEVELS = 4;
export const EXPEDITION_VERSION = 1;

// Level target depth in rows. Depth grows each level; 5 m per row (existing config).
export function levelTargetRows(levelIndex) {
  return 8 + Math.max(0, Math.floor(Number(levelIndex) || 0)) * 4;
}

export function levelTargetMeters(levelIndex) {
  return levelTargetRows(levelIndex) * (CONFIG.metersPerRow || 5);
}

export function createExpedition(seed, id) {
  const levels = [];
  for (let i = 0; i < EXPEDITION_LEVELS; i++) {
    levels.push({
      index: i,
      targetRows: levelTargetRows(i),
      completed: false,
      route: null,
      seed: null,
      reward: null,
      rewarded: false,
      moves: null,
      score: 0,
      depth: 0,
      gems: 0,
      treasures: 0,
    });
  }
  return {
    version: EXPEDITION_VERSION,
    id: String(id || 'exp'),
    seed: String(seed || 'exp'),
    status: 'active',
    failed: false,
    levelIndex: 0,
    levels,
    activeLevel: null,
    finalReward: null,
    finalClaimed: false,
    stats: { score: 0, depth: 0, gems: 0, treasures: 0 },
  };
}

export function currentLevel(exp) {
  if (!exp || !Array.isArray(exp.levels)) return null;
  if (exp.status !== 'active') return null;
  return exp.levels[exp.levelIndex] || null;
}

export function currentChoices(exp) {
  const lvl = currentLevel(exp);
  if (!lvl) return [];
  return ROUTE_IDS.map((id) => {
    const r = levelReward(lvl.index, id);
    return { routeId: id, reward: r, ...r };
  });
}

// Pick a route for the current junction. Opens the level (activeLevel).
export function chooseRoute(exp, routeId) {
  if (!exp || exp.status !== 'active') return { ok: false, error: 'not-active' };
  if (exp.activeLevel) return { ok: false, error: 'level-in-progress' };
  const lvl = currentLevel(exp);
  if (!lvl || lvl.completed) return { ok: false, error: 'no-junction' };
  if (!ROUTE_IDS.includes(routeId)) return { ok: false, error: 'bad-route' };
  const seed = levelSeed(exp.seed, lvl.index, routeId);
  lvl.route = routeId;
  lvl.seed = seed;
  lvl.targetRows = levelTargetRows(lvl.index);
  lvl.reward = levelReward(lvl.index, routeId);
  exp.activeLevel = {
    index: lvl.index,
    route: routeId,
    seed,
    moves: '',
    score: 0,
    depth: 0,
    gems: 0,
    treasures: 0,
  };
  return { ok: true, level: lvl, active: exp.activeLevel };
}

// Save in-level progress (after each move) so a reopen resumes in place.
export function recordLevelProgress(exp, progress) {
  if (!exp || !exp.activeLevel || !progress) return false;
  const a = exp.activeLevel;
  a.moves = typeof progress.moves === 'string' ? progress.moves : (a.moves || '');
  a.score = Math.max(0, Math.floor(Number(progress.score) || 0));
  a.depth = Math.max(0, Math.floor(Number(progress.depth) || 0));
  a.gems = Math.max(0, Math.floor(Number(progress.gems) || 0));
  a.treasures = Math.max(0, Math.floor(Number(progress.treasures) || 0));
  return true;
}

function addStats(exp, r) {
  if (!exp.stats) exp.stats = { score: 0, depth: 0, gems: 0, treasures: 0 };
  exp.stats.score += Math.max(0, Math.floor(Number(r.score) || 0));
  exp.stats.depth += Math.max(0, Math.floor(Number(r.depthRows) || 0)) * (CONFIG.metersPerRow || 5);
  exp.stats.gems += Math.max(0, Math.floor(Number(r.gems) || 0));
  exp.stats.treasures += Math.max(0, Math.floor(Number(r.treasures) || 0));
}

// Finish the active level. A level is complete when the miner reached target depth.
export function completeLevel(exp, result) {
  if (!exp || !exp.activeLevel) return { ok: false, error: 'no-active-level' };
  const a = exp.activeLevel;
  const lvl = exp.levels[a.index];
  if (!lvl || lvl.completed) return { ok: false, error: 'already-complete' };
  const r = result || {};
  addStats(exp, r);
  lvl.completed = true;
  lvl.score = Math.max(0, Math.floor(Number(r.score) || 0));
  lvl.depth = Math.max(0, Math.floor(Number(r.depthRows) || 0)) * (CONFIG.metersPerRow || 5);
  lvl.gems = Math.max(0, Math.floor(Number(r.gems) || 0));
  lvl.treasures = Math.max(0, Math.floor(Number(r.treasures) || 0));
  lvl.moves = typeof r.moves === 'string' ? r.moves : (a.moves || '');
  exp.levelIndex = a.index + 1;
  exp.activeLevel = null;
  if (exp.levelIndex >= exp.levels.length) {
    exp.status = 'complete';
    exp.finalReward = finalExpeditionReward(exp);
  }
  return { ok: true, level: lvl, finished: exp.status === 'complete' };
}

// The run ended early (out of energy or no legal move). No level reward,
// but the expedition ends and gets its final reward for completed levels.
export function failLevel(exp, result) {
  if (!exp || !exp.activeLevel) return { ok: false, error: 'no-active-level' };
  const a = exp.activeLevel;
  addStats(exp, result || {});
  exp.activeLevel = null;
  exp.status = 'complete';
  exp.failed = true;
  exp.finalReward = finalExpeditionReward(exp);
  return { ok: true, finished: true };
}

export function earned(exp) {
  return earnedRewards(exp);
}

// Repair a saved expedition block, or return null.
export function sanitizeExpedition(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || typeof raw.seed !== 'string') return null;
  const status = raw.status === 'complete' ? 'complete' : 'active';
  const levels = [];
  const src = Array.isArray(raw.levels) ? raw.levels : [];
  for (let i = 0; i < EXPEDITION_LEVELS; i++) {
    const l = src[i] && typeof src[i] === 'object' ? src[i] : {};
    const route = ROUTE_IDS.includes(l.route) ? l.route : null;
    const completed = !!l.completed;
    const ix = Math.max(0, Math.floor(Number(l.index) || i));
    levels.push({
      index: i,
      targetRows: levelTargetRows(i),
      completed,
      route,
      seed: typeof l.seed === 'string' ? l.seed : null,
      reward: l.reward && typeof l.reward === 'object'
        ? {
            coins: Math.max(0, Math.floor(Number(l.reward.coins) || 0)),
            xp: Math.max(0, Math.floor(Number(l.reward.xp) || 0)),
            crystals: Math.max(0, Math.floor(Number(l.reward.crystals) || 0)),
            category: typeof l.reward.category === 'string' ? l.reward.category : '',
          }
        : (route ? levelReward(i, route) : null),
      rewarded: completed && !!l.rewarded,
      moves: typeof l.moves === 'string' ? l.moves : null,
      score: Math.max(0, Math.floor(Number(l.score) || 0)),
      depth: Math.max(0, Math.floor(Number(l.depth) || 0)),
      gems: Math.max(0, Math.floor(Number(l.gems) || 0)),
      treasures: Math.max(0, Math.floor(Number(l.treasures) || 0)),
    });
    void ix;
  }
  let levelIndex = Math.max(0, Math.min(EXPEDITION_LEVELS, Math.floor(Number(raw.levelIndex) || 0)));
  // The first incomplete level is always the current one.
  const firstOpen = levels.findIndex((l) => !l.completed);
  levelIndex = firstOpen < 0 ? EXPEDITION_LEVELS : Math.min(levelIndex, firstOpen);
  if (levels.some((l) => l.completed) && levelIndex < firstOpen) levelIndex = firstOpen;

  let activeLevel = null;
  if (status === 'active' && raw.activeLevel && typeof raw.activeLevel === 'object') {
    const a = raw.activeLevel;
    const idx = Math.floor(Number(a.index));
    const lvl = levels[idx];
    if (lvl && !lvl.completed && ROUTE_IDS.includes(a.route) && typeof a.seed === 'string') {
      activeLevel = {
        index: idx,
        route: a.route,
        seed: a.seed,
        moves: typeof a.moves === 'string' ? a.moves : '',
        score: Math.max(0, Math.floor(Number(a.score) || 0)),
        depth: Math.max(0, Math.floor(Number(a.depth) || 0)),
        gems: Math.max(0, Math.floor(Number(a.gems) || 0)),
        treasures: Math.max(0, Math.floor(Number(a.treasures) || 0)),
      };
      lvl.route = a.route;
      lvl.seed = a.seed;
      lvl.reward = lvl.reward || levelReward(idx, a.route);
    }
  }

  const stats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
  const out = {
    version: EXPEDITION_VERSION,
    id: raw.id,
    seed: raw.seed,
    status,
    failed: status === 'complete' && !!raw.failed,
    levelIndex,
    levels,
    activeLevel,
    finalReward: null,
    finalClaimed: status === 'complete' && !!raw.finalClaimed,
    stats: {
      score: Math.max(0, Math.floor(Number(stats.score) || 0)),
      depth: Math.max(0, Math.floor(Number(stats.depth) || 0)),
      gems: Math.max(0, Math.floor(Number(stats.gems) || 0)),
      treasures: Math.max(0, Math.floor(Number(stats.treasures) || 0)),
    },
  };
  if (status === 'complete') {
    const fr = raw.finalReward && typeof raw.finalReward === 'object' ? raw.finalReward : finalExpeditionReward(out);
    out.finalReward = {
      coins: Math.max(0, Math.floor(Number(fr.coins) || 0)),
      xp: Math.max(0, Math.floor(Number(fr.xp) || 0)),
      crystals: Math.max(0, Math.floor(Number(fr.crystals) || 0)),
    };
  }
  return out;
}

// True when the miner reached the level depth target.
export function levelComplete(state, targetRows) {
  if (!state) return false;
  return (Number(state.depth) || 0) >= Math.max(1, Math.floor(Number(targetRows) || 1));
}
