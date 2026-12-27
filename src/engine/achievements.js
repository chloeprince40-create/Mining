// VEIN 2.0 Achievements. Pure: no DOM, no Date, no random.
// Achievements are cumulative thresholds and habits built on counters the save
// already keeps (discovery stats, record, economy, upgrades, streak) plus three
// small honest counters (weeklyPlays, bestStreak, missionsClaimed) stored in
// S.achievements.stats and bumped by the app at the real action.
// Rewards use the stable prefix `achievement:<id>` in the economy layer.
import { foundCount } from './discoveries.js';

export const ACHIEVEMENT_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'mining', label: 'Mining' }),
  Object.freeze({ id: 'gems', label: 'Gems' }),
  Object.freeze({ id: 'depth', label: 'Depth' }),
  Object.freeze({ id: 'expedition', label: 'Expedition' }),
  Object.freeze({ id: 'habit', label: 'Habit' }),
  Object.freeze({ id: 'mastery', label: 'Mastery' }),
]);

export const ACHIEVEMENT_TIERS = Object.freeze(['bronze', 'silver', 'gold']);
export const ACHIEVEMENT_TIER_LABEL = Object.freeze({ bronze: 'Bronze', silver: 'Silver', gold: 'Gold' });

// Counters that an achievement may use. Every one is either read from an
// existing save field or from the three new achievement stats.
export const ACHIEVEMENT_COUNTERS = Object.freeze([
  'rocksBroken', 'hardRocksBroken', 'bombsBig',
  'gems', 'bestChain', 'magnetPulls',
  'depthMaxM', 'scoreMax',
  'expEnds', 'expComplete', 'expChallengeLevels',
  'runs', 'chaseRuns', 'weeklyPlays', 'bestStreak', 'missionsClaimed',
  'level', 'upgradesBought', 'discoveriesFound', 'coinsEarned', 'mpWins',
]);

// The three new counters that live in S.achievements.stats.
export const ACHIEVEMENT_STAT_KEYS = Object.freeze(['weeklyPlays', 'bestStreak', 'missionsClaimed']);

const A = (id, category, tier, name, line, counter, target, coins, xp, crystals = 0, icon = 'achievements') => ({
  id, category, tier, name, line, counter, target,
  reward: { coins, xp, crystals },
  icon,
});

export const ACHIEVEMENTS = Object.freeze([
  // --- Mining: rocks cracked, hard rocks, big bombs ---
  A('ach_rocks_100', 'mining', 'bronze', 'Rock Crusher', 'Crack 100 rocks.', 'rocksBroken', 100, 30, 10, 0, 'rocks'),
  A('ach_rocks_500', 'mining', 'silver', 'Stone Veteran', 'Crack 500 rocks.', 'rocksBroken', 500, 90, 30, 0, 'rocks'),
  A('ach_rocks_2000', 'mining', 'gold', 'Cavern Breaker', 'Crack 2,000 rocks.', 'rocksBroken', 2000, 220, 80, 1, 'hardrock'),
  A('ach_hard_50', 'mining', 'bronze', 'Hard Hat', 'Break 50 hard rocks.', 'hardRocksBroken', 50, 40, 12, 0, 'hardrock'),
  A('ach_hard_250', 'mining', 'silver', 'Bedrock Buster', 'Break 250 hard rocks.', 'hardRocksBroken', 250, 110, 35, 0, 'hardrock'),
  A('ach_bombs_25', 'mining', 'bronze', 'Demolition Crew', 'Clear 3 or more rocks with one bomb 25 times.', 'bombsBig', 25, 45, 15, 0, 'bomb'),

  // --- Gems: gems collected, best chain, magnet pulls ---
  A('ach_gems_250', 'gems', 'bronze', 'Gem Seeker', 'Collect 250 gems.', 'gems', 250, 35, 12, 0, 'gems'),
  A('ach_gems_1000', 'gems', 'silver', 'Gem Baron', 'Collect 1,000 gems.', 'gems', 1000, 100, 35, 0, 'gems'),
  A('ach_chain_15', 'gems', 'bronze', 'Vein Linker', 'Chain 15 gems of one colour.', 'bestChain', 15, 40, 15, 0, 'gem'),
  A('ach_chain_25', 'gems', 'gold', 'Perfect Vein', 'Chain 25 gems of one colour.', 'bestChain', 25, 200, 70, 1, 'gem'),
  A('ach_magnet_100', 'gems', 'silver', 'Magnet Collector', 'Pull 100 gems with a magnet.', 'magnetPulls', 100, 80, 28, 0, 'magnet'),

  // --- Depth: deepest point and best single-run score ---
  A('ach_depth_300', 'depth', 'bronze', 'Deep Diver', 'Reach 300 m deep.', 'depthMaxM', 300, 40, 15, 0, 'depth'),
  A('ach_depth_600', 'depth', 'silver', 'Abyss Walker', 'Reach 600 m deep.', 'depthMaxM', 600, 100, 40, 0, 'depth'),
  A('ach_depth_1000', 'depth', 'gold', 'Mine Bottom', 'Reach 1,000 m deep.', 'depthMaxM', 1000, 250, 100, 1, 'trophy'),
  A('ach_score_1000', 'depth', 'bronze', 'High Scorer', 'Score 1,000 points in one run.', 'scoreMax', 1000, 45, 15, 0, 'star'),
  A('ach_score_3000', 'depth', 'gold', 'Score Legend', 'Score 3,000 points in one run.', 'scoreMax', 3000, 220, 85, 1, 'crown'),

  // --- Expedition: finished expeditions, full clears, Challenge routes ---
  A('ach_exp_5', 'expedition', 'bronze', 'Expedition Regular', 'Finish 5 expeditions, complete or not.', 'expEnds', 5, 50, 18, 0, 'flag'),
  A('ach_exp_20', 'expedition', 'silver', 'Seasoned Explorer', 'Finish 20 expeditions.', 'expEnds', 20, 130, 45, 0, 'flag'),
  A('ach_exp_complete_3', 'expedition', 'gold', 'Route Master', 'Complete 3 full expeditions.', 'expComplete', 3, 240, 90, 1, 'trophy'),
  A('ach_exp_challenge_5', 'expedition', 'silver', 'Thrill Seeker', 'Clear 5 Challenge routes.', 'expChallengeLevels', 5, 100, 35, 0, 'hazard'),

  // --- Habit: runs, Chase, weekly challenge, streak, missions ---
  A('ach_runs_25', 'habit', 'bronze', 'Daily Grinder', 'Finish 25 runs.', 'runs', 25, 40, 14, 0, 'pickaxe'),
  A('ach_runs_100', 'habit', 'silver', 'Relentless Miner', 'Finish 100 runs.', 'runs', 100, 120, 40, 0, 'pickaxe'),
  A('ach_chase_10', 'habit', 'bronze', 'Lava Dodger', 'Finish 10 Chase runs.', 'chaseRuns', 10, 45, 15, 0, 'lava'),
  A('ach_weekly_4', 'habit', 'bronze', 'Weekly Regular', 'Submit 4 weekly runs.', 'weeklyPlays', 4, 60, 20, 0, 'competition'),
  A('ach_streak_7', 'habit', 'silver', 'Week Streak', 'Keep a 7-day streak.', 'bestStreak', 7, 110, 40, 0, 'streak'),
  A('ach_missions_50', 'habit', 'silver', 'Mission Runner', 'Claim 50 daily missions.', 'missionsClaimed', 50, 100, 35, 0, 'missions'),

  // --- Mastery: level, upgrades, collection, coins earned, multiplayer wins ---
  A('ach_level_10', 'mastery', 'bronze', 'Rising Miner', 'Reach level 10.', 'level', 10, 60, 15, 0, 'upgrades'),
  A('ach_level_25', 'mastery', 'gold', 'Vein Veteran', 'Reach level 25.', 'level', 25, 200, 60, 1, 'medal'),
  A('ach_upgrades_10', 'mastery', 'bronze', 'Workshop Hand', 'Buy 10 Workshop upgrade levels.', 'upgradesBought', 10, 50, 15, 0, 'workshop'),
  A('ach_upgrades_25', 'mastery', 'gold', 'Master Engineer', 'Buy 25 Workshop upgrade levels.', 'upgradesBought', 25, 200, 70, 1, 'workshop'),
  A('ach_discoveries_25', 'mastery', 'silver', 'Curator', 'Find 25 discoveries.', 'discoveriesFound', 25, 100, 40, 0, 'collection'),
  A('ach_discoveries_55', 'mastery', 'gold', 'Collection Complete', 'Find all 55 discoveries.', 'discoveriesFound', 55, 300, 100, 1, 'chest'),
  A('ach_coins_5000', 'mastery', 'silver', 'Vein Investor', 'Earn 5,000 coins in total.', 'coinsEarned', 5000, 120, 40, 0, 'coin'),
  A('ach_mp_5', 'mastery', 'bronze', 'Arena Winner', 'Win 5 multiplayer games.', 'mpWins', 5, 70, 25, 0, 'medal'),
]);

export const ACHIEVEMENT_BY_ID = Object.freeze(Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a])));
export const ACHIEVEMENT_TOTAL = ACHIEVEMENTS.length;

export function defaultAchievements() {
  return { unlocked: {}, stats: { weeklyPlays: 0, bestStreak: 0, missionsClaimed: 0 } };
}

export function sanitizeAchievements(raw) {
  const base = defaultAchievements();
  if (!raw || typeof raw !== 'object') return base;
  const unl = raw.unlocked && typeof raw.unlocked === 'object' ? raw.unlocked : {};
  for (const def of ACHIEVEMENTS) {
    const u = unl[def.id];
    if (!u || typeof u !== 'object') continue;
    base.unlocked[def.id] = { day: typeof u.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(u.day) ? u.day : '' };
  }
  const st = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
  for (const k of ACHIEVEMENT_STAT_KEYS) {
    const n = Math.floor(Number(st[k]));
    base.stats[k] = Number.isFinite(n) && n > 0 ? n : 0;
  }
  return base;
}

// Bump one of the small new counters at the real action. Monotonic: values
// only grow, so progress never goes backwards on reload.
export function bumpAchievementStat(ach, key, amount = 1) {
  if (!ach || typeof ach !== 'object') return false;
  if (!ACHIEVEMENT_STAT_KEYS.includes(key)) return false;
  if (!ach.stats || typeof ach.stats !== 'object') ach.stats = { weeklyPlays: 0, bestStreak: 0, missionsClaimed: 0 };
  const cur = Math.max(0, Math.floor(Number(ach.stats[key]) || 0));
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (n <= 0) return false;
  ach.stats[key] = key === 'bestStreak' ? Math.max(cur, n) : cur + n;
  return true;
}

// Derive every achievement counter from the real save. `level` comes from the
// economy layer (pass economy.getLevelInfo(state).level).
export function achievementCounters(state, level = 1) {
  const s = state && typeof state === 'object' ? state : {};
  const ds = (s.discoveries && typeof s.discoveries === 'object' && s.discoveries.stats) || {};
  const as = (s.achievements && typeof s.achievements === 'object' && s.achievements.stats) || {};
  const rec = s.record && typeof s.record === 'object' ? s.record : {};
  const eco = s.economy && typeof s.economy === 'object' ? s.economy : {};
  const n = (v) => {
    const x = Math.floor(Number(v));
    return Number.isFinite(x) && x > 0 ? x : 0;
  };
  let upgradesBought = 0;
  if (s.upgrades && typeof s.upgrades === 'object') {
    for (const k of Object.keys(s.upgrades)) upgradesBought += n(s.upgrades[k]);
  }
  const streakN = s.streak && typeof s.streak === 'object' ? n(s.streak.n) : 0;
  const earnedCoins = eco.earned && typeof eco.earned === 'object' ? n(eco.earned.coins) : 0;
  return {
    rocksBroken: n(ds.rocksBroken),
    hardRocksBroken: n(ds.hardRocksBroken),
    bombsBig: n(ds.bombsBig),
    gems: n(ds.gems),
    bestChain: n(ds.bestChain),
    magnetPulls: n(ds.magnetPulls),
    depthMaxM: n(ds.depthMaxM),
    scoreMax: n(ds.scoreMax),
    expEnds: n(ds.expEnds),
    expComplete: n(ds.expComplete),
    expChallengeLevels: n(ds.expChallengeLevels),
    runs: n(ds.runs),
    chaseRuns: n(ds.chaseRuns),
    weeklyPlays: n(as.weeklyPlays),
    bestStreak: Math.max(n(as.bestStreak), streakN),
    missionsClaimed: n(as.missionsClaimed),
    level: Math.max(1, n(level)),
    upgradesBought,
    discoveriesFound: foundCount(s.discoveries),
    coinsEarned: earnedCoins,
    mpWins: n(rec.vsWins),
  };
}

export function achievementProgress(def, counters, ach) {
  const target = Math.max(1, Math.floor(Number(def && def.target) || 1));
  const raw = Math.max(0, Math.floor(Number(counters && counters[def.counter]) || 0));
  const value = Math.min(target, raw);
  const unlocked = !!(ach && ach.unlocked && ach.unlocked[def.id]);
  return { value, target, unlocked, done: unlocked || value >= target };
}

// Unlock every achievement whose real counter reached its target and pay its
// reward once with the stable prefix `achievement:<id>`.
export function applyAchievements(ach, counters, day, grant) {
  const unlocked = [];
  if (!ach || typeof ach !== 'object') return { unlocked };
  if (!ach.unlocked || typeof ach.unlocked !== 'object') ach.unlocked = {};
  const validDay = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '';
  for (const def of ACHIEVEMENTS) {
    if (ach.unlocked[def.id]) continue;
    const cur = Math.floor(Number(counters && counters[def.counter]) || 0);
    if (cur < def.target) continue;
    let res = { ok: true };
    if (typeof grant === 'function') {
      try { res = grant(`achievement:${def.id}`, def.reward, 'achievement') || { ok: true }; } catch { res = { ok: true }; }
    }
    // A duplicate transaction means the reward was already paid before a
    // save loss: mark it unlocked but pay nothing. Other errors retry later.
    if (res && res.ok === false && res.error !== 'duplicate') continue;
    ach.unlocked[def.id] = { day: validDay };
    unlocked.push(def.id);
  }
  return { unlocked };
}
