// VEIN 2.0 Daily Missions and 7-day calendar. Pure and deterministic:
// the same UTC day + player id gives the same three missions on every reload.
// Rewards are paid through the economy module by a grant callback.
import { h01 } from './rng.js';
import { CONFIG } from './config.js';

// Mission kinds. Targets and rewards match what the real engine counts.
// mode 'max' keeps the best single value (depth, score); 'sum' adds events.
export const MISSION_DEFS = Object.freeze({
  gems: {
    mode: 'sum',
    names: ['Mine {n} gems', 'Mine {n} gems', 'Mine {n} gems'],
    targets: [12, 20, 35],
    coins: [25, 40, 60],
    xp: [10, 15, 25],
  },
  depth: {
    mode: 'max',
    names: ['Reach {n} m deep', 'Reach {n} m deep', 'Reach {n} m deep'],
    targets: [25, 40, 60],
    coins: [30, 45, 70],
    xp: [12, 18, 28],
  },
  expedition: {
    mode: 'sum',
    names: ['Complete an expedition', 'Complete an expedition', 'Complete an expedition'],
    targets: [1, 1, 1],
    coins: [80, 80, 80],
    xp: [50, 50, 50],
    crystals: [1, 1, 1],
  },
  treasure: {
    mode: 'sum',
    names: ['Discover {n} treasures', 'Discover {n} treasures', 'Discover {n} treasures'],
    targets: [1, 2, 3],
    coins: [30, 45, 65],
    xp: [12, 18, 25],
  },
  run: {
    mode: 'sum',
    names: ['Complete {n} runs', 'Complete {n} runs', 'Complete {n} runs'],
    targets: [1, 2, 3],
    coins: [20, 35, 50],
    xp: [10, 15, 22],
  },
  score: {
    mode: 'max',
    names: ['Score {n} points in one run', 'Score {n} points in one run', 'Score {n} points in one run'],
    targets: [120, 200, 350],
    coins: [35, 55, 80],
    xp: [15, 22, 30],
  },
  rocks: {
    mode: 'sum',
    names: ['Break {n} rocks', 'Break {n} rocks', 'Break {n} rocks'],
    targets: [3, 5, 8],
    coins: [25, 40, 55],
    xp: [10, 15, 20],
  },
});

export const MISSION_KINDS = Object.freeze(Object.keys(MISSION_DEFS));
export const MISSIONS_PER_DAY = 3;

// Seven-day reward calendar. Day 7 gives a crystal as well.
export const CALENDAR_REWARDS = Object.freeze([
  { coins: 20, xp: 5, crystals: 0 },
  { coins: 25, xp: 8, crystals: 0 },
  { coins: 30, xp: 10, crystals: 0 },
  { coins: 40, xp: 12, crystals: 0 },
  { coins: 50, xp: 15, crystals: 0 },
  { coins: 60, xp: 18, crystals: 0 },
  { coins: 100, xp: 25, crystals: 1 },
]);
export const CALENDAR_DAYS = 7;
export const CALENDAR_EPOCH = CONFIG.launchDate || '2026-12-20';

// Days since 1970-01-01 for a YYYY-MM-DD string. Pure integer math.
export function dayNumber(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return 0;
  let y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  y -= mo <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (mo + (mo > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function missionName(type, target) {
  const def = MISSION_DEFS[type];
  if (!def) return String(type || 'Mission');
  if (target === 1) {
    if (type === 'treasure') return 'Discover a treasure';
    if (type === 'run') return 'Complete 1 run';
    if (type === 'expedition') return 'Complete an expedition';
  }
  return def.names[0].replace('{n}', String(target));
}

// Deterministic three missions for one UTC day and player id.
export function createMissionsForDay(day, pid) {
  const seedKey = `${String(day)}|${String(pid || '')}`;
  // Deterministic shuffle of the kinds with h01.
  const kinds = MISSION_KINDS.slice();
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(h01(seedKey, 'm', i) * (i + 1));
    const t = kinds[i]; kinds[i] = kinds[j]; kinds[j] = t;
  }
  const chosen = kinds.slice(0, MISSIONS_PER_DAY);
  return chosen.map((type, i) => {
    const def = MISSION_DEFS[type];
    const tier = Math.min(def.targets.length - 1, Math.floor(h01(seedKey, 'tier', i, type) * def.targets.length));
    const target = def.targets[tier];
    const reward = {
      coins: def.coins[tier],
      xp: def.xp[tier],
      crystals: def.crystals ? def.crystals[tier] : 0,
    };
    return {
      id: `${day}:${type}:${i}`,
      type,
      name: missionName(type, target),
      target,
      progress: 0,
      reward,
      completed: false,
      claimed: false,
    };
  });
}

// Create or reset the day's mission list. A new day always starts at zero
// progress and no claims. The calendar block is kept (it has its own cycle).
export function ensureMissions(ms, day, pid) {
  const d = String(day || '');
  const valid = ms && typeof ms === 'object' && ms.day === d && Array.isArray(ms.list) && ms.list.length === MISSIONS_PER_DAY;
  const calendar = ms && typeof ms === 'object' && ms.calendar && typeof ms.calendar === 'object'
    ? ms.calendar
    : { cycle: null, claimed: [] };
  if (!valid) {
    return { day: d, list: createMissionsForDay(d, pid), calendar };
  }
  ms.calendar = calendar;
  return ms;
}

// Apply one real gameplay event to today's missions.
// Count types add value; depth and score keep the best single value.
export function applyMissionEvent(ms, type, value = 1) {
  if (!ms || !Array.isArray(ms.list)) return 0;
  const v = Math.max(0, Math.floor(Number(value) || 0));
  if (v <= 0) return 0;
  let changed = 0;
  for (const m of ms.list) {
    if (!m || m.type !== type) continue;
    const def = MISSION_DEFS[type] || { mode: 'sum' };
    let next;
    if (def.mode === 'max') next = Math.max(m.progress || 0, v);
    else next = (m.progress || 0) + v;
    next = Math.min(m.target, next);
    if (next !== m.progress) { m.progress = next; changed++; }
    const done = next >= m.target;
    if (done !== !!m.completed) { m.completed = done; changed++; }
  }
  return changed;
}

// Claim one mission reward. Safe to call again: the claimed flag and the stable
// transaction id in economy.js both block a second payment.
export function claimMission(ms, missionId, grant) {
  if (!ms || !Array.isArray(ms.list)) return { ok: false, error: 'no-missions' };
  const m = ms.list.find((x) => x && x.id === missionId);
  if (!m) return { ok: false, error: 'not-found' };
  if (!m.completed) return { ok: false, error: 'not-complete' };
  if (m.claimed) return { ok: false, error: 'already-claimed' };
  const res = grant(`mission:${m.id}`, m.reward, 'mission');
  if (res && (res.ok || res.error === 'duplicate')) {
    m.claimed = true;
    return { ok: true, duplicate: res.error === 'duplicate', mission: m, reward: m.reward };
  }
  return { ok: false, error: (res && res.error) || 'failed' };
}

// Seven-day calendar info for a UTC day. Missing a day never erases claimed days:
// each 7-day cycle keeps what was claimed, and a new cycle starts fresh.
export function calendarInfo(ms, day) {
  if (!ms || typeof ms !== 'object') return { cycle: 0, todayIndex: 0, days: [] };
  if (!ms.calendar || typeof ms.calendar !== 'object') ms.calendar = { cycle: null, claimed: [] };
  const delta = Math.max(0, dayNumber(day) - dayNumber(CALENDAR_EPOCH));
  const cycle = Math.floor(delta / CALENDAR_DAYS);
  const todayIndex = delta % CALENDAR_DAYS;
  if (ms.calendar.cycle !== cycle || !Array.isArray(ms.calendar.claimed)) {
    ms.calendar = { cycle, claimed: [] };
  }
  const claimed = ms.calendar.claimed;
  const days = CALENDAR_REWARDS.map((reward, index) => ({
    index,
    reward,
    current: index === todayIndex,
    claimed: claimed.includes(index),
    claimable: index === todayIndex && !claimed.includes(index),
  }));
  return { cycle, todayIndex, days };
}

// Claim today's calendar reward exactly once.
export function claimCalendarDay(ms, day, grant) {
  if (!ms || typeof ms !== 'object') return { ok: false, error: 'no-missions' };
  const info = calendarInfo(ms, day);
  const index = info.todayIndex;
  if (ms.calendar.claimed.includes(index)) return { ok: false, error: 'already-claimed' };
  const reward = CALENDAR_REWARDS[index];
  const res = grant(`calendar:${info.cycle}:${index}`, reward, 'calendar');
  if (res && (res.ok || res.error === 'duplicate')) {
    ms.calendar.claimed.push(index);
    return { ok: true, duplicate: res.error === 'duplicate', day: index, reward };
  }
  return { ok: false, error: (res && res.error) || 'failed' };
}

// Repair a saved missions block, or return null.
export function sanitizeMissions(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.day)) return null;
  const list = [];
  for (const m of Array.isArray(raw.list) ? raw.list.slice(0, MISSIONS_PER_DAY) : []) {
    if (!m || typeof m !== 'object') continue;
    if (typeof m.id !== 'string' || !MISSION_DEFS[m.type]) continue;
    const target = Math.max(1, Math.floor(Number(m.target) || 1));
    const progress = Math.max(0, Math.min(target, Math.floor(Number(m.progress) || 0)));
    const reward = m.reward && typeof m.reward === 'object' ? m.reward : {};
    list.push({
      id: m.id,
      type: m.type,
      name: missionName(m.type, target),
      target,
      progress,
      reward: {
        coins: Math.max(0, Math.floor(Number(reward.coins) || 0)),
        xp: Math.max(0, Math.floor(Number(reward.xp) || 0)),
        crystals: Math.max(0, Math.floor(Number(reward.crystals) || 0)),
      },
      completed: !!m.completed || progress >= target,
      claimed: !!m.claimed,
    });
  }
  if (list.length !== MISSIONS_PER_DAY) return null;
  const cal = raw.calendar && typeof raw.calendar === 'object' ? raw.calendar : {};
  const claimed = Array.isArray(cal.claimed)
    ? cal.claimed.filter((i) => Number.isInteger(i) && i >= 0 && i < CALENDAR_DAYS)
    : [];
  return {
    day: raw.day,
    list,
    calendar: { cycle: Number.isInteger(cal.cycle) ? cal.cycle : null, claimed: [...new Set(claimed)] },
  };
}
