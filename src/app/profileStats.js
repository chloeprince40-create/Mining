// VEIN 2.0 player name sanitising, profile statistics and achievement grouping.
// Pure helpers: read only the real save, never invent numbers.
import * as economy from './economy.js';
import { foundCount, DISCOVERY_TOTAL } from '../engine/discoveries.js';
import {
  ACHIEVEMENTS, ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_TOTAL,
  achievementCounters, achievementProgress,
} from '../engine/achievements.js';

// Player name: 2-16 characters, no HTML, stored locally only.
// Rejects empty, too short, too long, or any HTML markup; strips control and
// disallowed characters, collapses spaces and trims.
export function sanitizePlayerName(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  if (/[<>]/.test(text)) return null;
  if (text.length > 16) return null;
  const cleaned = text
    .replace(/[^\p{L}\p{N} _.-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 2 || cleaned.length > 16) return null;
  return cleaned;
}

function unlockedCount(state) {
  const unl = state && state.achievements && state.achievements.unlocked;
  if (!unl || typeof unl !== 'object') return 0;
  let n = 0;
  for (const def of ACHIEVEMENTS) if (unl[def.id]) n += 1;
  return n;
}

export function profileStats(state) {
  const s = state && typeof state === 'object' ? state : {};
  const level = economy.getLevelInfo(s);
  const counters = achievementCounters(s, level.level);
  const rec = s.record && typeof s.record === 'object' ? s.record : {};
  const chase = s.chaseRecord && typeof s.chaseRecord === 'object' ? s.chaseRecord : {};
  const w = s.weekly && typeof s.weekly === 'object' ? s.weekly : null;
  const n = (v) => {
    const x = Math.floor(Number(v));
    return Number.isFinite(x) && x > 0 ? x : 0;
  };
  return {
    level,
    counters,
    bestDepth: Math.max(n(rec.bestDepth), n(chase.bestDepth)),
    bestScore: Math.max(n(rec.bestScore), n(chase.bestScore)),
    runs: counters.runs,
    expeditions: counters.expEnds,
    gems: counters.gems,
    rocks: counters.rocksBroken,
    discoveries: foundCount(s.discoveries),
    discoveriesTotal: DISCOVERY_TOTAL,
    achievements: unlockedCount(s),
    achievementsTotal: ACHIEVEMENT_TOTAL,
    weeklyBest: w ? n(w.best) : 0,
    weeklyPeriod: w && typeof w.period === 'string' ? w.period : null,
    mpWins: n(rec.vsWins),
    streak: n(s.streak && s.streak.n),
    coinsEarned: counters.coinsEarned,
  };
}

// Achievement cards grouped by category, unlocked first inside each category.
export function achievementViewData(state) {
  const s = state && typeof state === 'object' ? state : {};
  const level = economy.getLevelInfo(s);
  const counters = achievementCounters(s, level.level);
  const ach = s.achievements && typeof s.achievements === 'object' ? s.achievements : null;
  const groups = ACHIEVEMENT_CATEGORIES.map((cat) => {
    const defs = ACHIEVEMENTS.filter((d) => d.category === cat.id);
    const items = defs.map((def) => {
      const prog = achievementProgress(def, counters, ach);
      const pct = Math.max(0, Math.min(1, prog.target > 0 ? prog.value / prog.target : 0));
      return { def, value: prog.value, target: prog.target, unlocked: prog.unlocked, done: prog.done, pct };
    });
    items.sort((a, b) => (Number(b.unlocked) - Number(a.unlocked)) || (Number(b.done) - Number(a.done)));
    return {
      id: cat.id,
      label: cat.label,
      total: items.length,
      unlocked: items.filter((it) => it.unlocked).length,
      items,
    };
  });
  return { groups, unlockedCount: unlockedCount(s), total: ACHIEVEMENT_TOTAL };
}
