import * as net from './net.js';
import * as profileStatsMod from './profileStats.js';

let pid = null;
let timer = null;
let pendingState = null;

export function init(p) {
  pid = (typeof p === 'string') ? p : null;
}

function buildProfile(state) {
  const s = state && typeof state === 'object' ? state : {};
  const ps = profileStatsMod.profileStats(s);
  const achUnlocked = (s.achievements && s.achievements.unlocked && typeof s.achievements.unlocked === 'object')
    ? Object.keys(s.achievements.unlocked)
    : [];
  const upgrades = s.upgrades && typeof s.upgrades === 'object' ? s.upgrades : {};
  const upgradeLevels = Object.values(upgrades).reduce((a, b) => a + (Number(b) || 0), 0);
  const rec = s.record && typeof s.record === 'object' ? s.record : {};
  const chase = s.chaseRecord && typeof s.chaseRecord === 'object' ? s.chaseRecord : {};
  return {
    name: typeof s.name === 'string' ? s.name : null,
    joined: typeof s.joined === 'string' ? s.joined : null,
    level: ps.level && Number.isFinite(ps.level.level) ? ps.level.level : 1,
    xp: ps.level && Number.isFinite(ps.level.xpIntoLevel) ? ps.level.xpIntoLevel : 0,
    runs: ps.counters ? ps.counters.runs : 0,
    expeditions: ps.counters ? ps.counters.expEnds : 0,
    gems: ps.counters ? ps.counters.gems : 0,
    rocks: ps.counters ? ps.counters.rocksBroken : 0,
    bestChain: Math.max(Number(rec.bestChain) || 0, Number(chase.bestChain) || 0),
    coinsEarned: ps.counters ? ps.counters.coinsEarned : 0,
    mpWins: Number(rec.vsWins) || 0,
    streak: ps.counters ? (Number(s.streak && s.streak.n) || 0) : 0,
    missionsClaimed: (s.achievements && s.achievements.stats && Number(s.achievements.stats.missionsClaimed)) || 0,
    weeklyPlays: (s.achievements && s.achievements.stats && Number(s.achievements.stats.weeklyPlays)) || 0,
    bestStreak: (s.achievements && s.achievements.stats && Number(s.achievements.stats.bestStreak)) || 0,
    bestDepth: ps.bestDepth || 0,
    bestScore: ps.bestScore || 0,
    discoveries: ps.discoveries || 0,
    achievements: ps.achievements || 0,
    upgradeLevels,
    weeklyBest: ps.weeklyBest || 0,
    achievementIds: achUnlocked,
  };
}

export function schedule(state) {
  pendingState = state;
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    flush();
  }, 800);
  if (timer && typeof timer.unref === 'function') timer.unref();
}

export async function flush() {
  if (timer) { clearTimeout(timer); timer = null; }
  const state = pendingState;
  pendingState = null;
  if (!state || !pid) return;
  const profile = buildProfile(state);
  try {
    await net.saveProfile({ pid, ...profile });
  } catch {}
}

export function syncNow(state) {
  pendingState = state;
  return flush();
}