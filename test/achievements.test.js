import test from 'node:test';
import assert from 'node:assert/strict';
import * as achievements from '../src/engine/achievements.js';
import * as discoveries from '../src/engine/discoveries.js';
import * as economy from '../src/app/economy.js';
import * as store from '../src/app/store.js';
import * as profileStats from '../src/app/profileStats.js';
import * as profileView from '../src/app/profileView.js';
import { UPGRADE_IDS, MAX_UPGRADE_LEVEL } from '../src/engine/upgrades.js';
import { hasIcon } from '../src/app/icons.js';

function freshState(extra = {}) {
  return store.migrate({
    pid: '11111111-2222-4333-8444-555555555555',
    economy: economy.defaultEconomy(),
    discoveries: discoveries.defaultDiscoveries(),
    achievements: achievements.defaultAchievements(),
    ...extra,
  });
}

function grantFn(state) {
  return (prefix, reward, reason) => economy.grantReward(state, reward, reason, prefix);
}

function txIds(state) {
  return economy.getHistory(state).map((t) => t.id);
}

// Fill the real save field that feeds an achievement's counter up to target.
function satisfy(state, def) {
  const target = def.target;
  const ds = state.discoveries.stats;
  const dsKeys = ['rocksBroken', 'hardRocksBroken', 'bombsBig', 'gems', 'bestChain', 'magnetPulls', 'depthMaxM', 'scoreMax', 'expEnds', 'expComplete', 'expChallengeLevels', 'runs', 'chaseRuns'];
  if (dsKeys.includes(def.counter)) { ds[def.counter] = target; return; }
  if (achievements.ACHIEVEMENT_STAT_KEYS.includes(def.counter)) {
    achievements.bumpAchievementStat(state.achievements, def.counter, target);
    return;
  }
  if (def.counter === 'level') { economy.addXp(state, economy.totalXpForLevel(target) - economy.getBalance(state, 'xp'), 'test'); return; }
  if (def.counter === 'upgradesBought') {
    let left = target;
    for (const id of UPGRADE_IDS) {
      const take = Math.min(MAX_UPGRADE_LEVEL, left);
      if (take > 0) { state.upgrades[id] = take; left -= take; }
    }
    return;
  }
  if (def.counter === 'discoveriesFound') {
    for (let i = 0; i < target; i++) state.discoveries.found[discoveries.DISCOVERIES[i].id] = { day: '2026-12-27', count: 1 };
    return;
  }
  if (def.counter === 'coinsEarned') { state.economy.earned.coins = target; return; }
  if (def.counter === 'mpWins') { state.record.vsWins = target; return; }
  throw new Error('unmapped counter ' + def.counter);
}

test('achievement table: 25+, unique ids, valid categories and tiers, rewards in limits', () => {
  assert.ok(achievements.ACHIEVEMENTS.length >= 25, 'at least 25 achievements');
  assert.equal(achievements.ACHIEVEMENT_TOTAL, achievements.ACHIEVEMENTS.length);
  const ids = new Set();
  const names = new Set();
  const catIds = achievements.ACHIEVEMENT_CATEGORIES.map((c) => c.id);
  for (const def of achievements.ACHIEVEMENTS) {
    assert.ok(def.id && !ids.has(def.id), 'unique id ' + def.id);
    ids.add(def.id);
    assert.ok(catIds.includes(def.category), 'valid category ' + def.category);
    assert.ok(achievements.ACHIEVEMENT_TIERS.includes(def.tier), 'valid tier ' + def.tier);
    assert.ok(def.name && !names.has(def.name), 'unique name ' + def.name);
    names.add(def.name);
    assert.ok(def.line && def.line.length <= 70, 'short ask line ' + def.id);
    assert.ok(achievements.ACHIEVEMENT_COUNTERS.includes(def.counter), 'real counter ' + def.counter);
    assert.ok(Number.isInteger(def.target) && def.target > 0, 'positive target');
    assert.ok(hasIcon(def.icon), 'icon exists ' + def.icon);
    assert.ok(def.reward.coins >= 15 && def.reward.coins <= 300, 'coins in limits');
    assert.ok(def.reward.xp >= 5 && def.reward.xp <= 120, 'xp in limits');
    assert.ok(def.reward.crystals === 0 || def.reward.crystals === 1, 'crystals in limits');
    assert.ok(!(def.reward.coins === 0 && def.reward.xp === 0), 'reward is real');
  }
  // All three tiers are used.
  for (const t of achievements.ACHIEVEMENT_TIERS) assert.ok(achievements.ACHIEVEMENTS.some((d) => d.tier === t));
  // Every category has at least one achievement.
  for (const c of catIds) assert.ok(achievements.ACHIEVEMENTS.some((d) => d.category === c), 'category used ' + c);
});

test('every achievement unlocks from its real counter and pays once across replay and reload', () => {
  for (const def of achievements.ACHIEVEMENTS) {
    const state = freshState();
    satisfy(state, def);
    const grant = grantFn(state);
    const counters = achievements.achievementCounters(state, economy.getLevelInfo(state).level);
    assert.ok(counters[def.counter] >= def.target, 'counter proves ' + def.id);
    const first = achievements.applyAchievements(state.achievements, counters, '2026-12-27', grant);
    assert.ok(first.unlocked.includes(def.id), 'unlocks ' + def.id);
    assert.ok(state.achievements.unlocked[def.id], 'flag stored ' + def.id);
    const coinsAfter = economy.getCoins(state);
    const xpAfter = economy.getBalance(state, 'xp');
    assert.ok(coinsAfter >= def.reward.coins, 'coins paid ' + def.id);
    assert.ok(xpAfter >= def.reward.xp, 'xp paid ' + def.id);
    // Stable transaction ids exist once.
    const ids = txIds(state);
    assert.ok(ids.includes(`achievement:${def.id}:coins`));
    assert.ok(ids.includes(`achievement:${def.id}:xp`));
    assert.equal(ids.filter((x) => x === `achievement:${def.id}:coins`).length, 1);
    // Replay the same action: nothing new is paid.
    const txCount = ids.length;
    const second = achievements.applyAchievements(state.achievements, achievements.achievementCounters(state, economy.getLevelInfo(state).level), '2026-12-27', grant);
    assert.equal(second.unlocked.length, 0, 'replay pays nothing ' + def.id);
    assert.equal(economy.getHistory(state).length, txCount);
    // Reload (sanitize through the store): unlocked stays, nothing pays again.
    const reloaded = store.migrate(JSON.parse(JSON.stringify(state)));
    assert.ok(reloaded.achievements.unlocked[def.id], 'unlocked survives reload ' + def.id);
    const coinsReload = economy.getCoins(reloaded);
    const xpReload = economy.getBalance(reloaded, 'xp');
    const third = achievements.applyAchievements(reloaded.achievements, achievements.achievementCounters(reloaded, economy.getLevelInfo(reloaded).level), '2026-12-27', grantFn(reloaded));
    assert.equal(third.unlocked.length, 0, 'reload pays nothing ' + def.id);
    assert.equal(economy.getCoins(reloaded), coinsReload);
    assert.equal(economy.getBalance(reloaded, 'xp'), xpReload);
  }
});

test('achievement progress never goes backwards on reload', () => {
  const state = freshState();
  satisfy(state, achievements.ACHIEVEMENT_BY_ID.ach_gems_1000);
  state.discoveries.stats.gems = 400;
  state.achievements.stats.weeklyPlays = 3;
  state.achievements.stats.missionsClaimed = 12;
  state.economy.earned.coins = 900;
  const reloaded = store.migrate(JSON.parse(JSON.stringify(state)));
  const c1 = achievements.achievementCounters(state, economy.getLevelInfo(state).level);
  const c2 = achievements.achievementCounters(reloaded, economy.getLevelInfo(reloaded).level);
  for (const key of achievements.ACHIEVEMENT_COUNTERS) {
    assert.ok(c2[key] >= c1[key], 'counter monotonic ' + key);
  }
  // Bad or missing values in raw save fall back to floors, never negative.
  const bad = store.migrate({ achievements: { unlocked: { ach_rocks_100: { day: 'nope' }, unknown_id: { day: '2026-12-27' } }, stats: { weeklyPlays: -5, bestStreak: 'x', missionsClaimed: 7.9, extra: 4 } } });
  assert.deepEqual(Object.keys(bad.achievements.unlocked), ['ach_rocks_100']);
  assert.equal(bad.achievements.unlocked.ach_rocks_100.day, '');
  assert.equal(bad.achievements.stats.weeklyPlays, 0);
  assert.equal(bad.achievements.stats.bestStreak, 0);
  assert.equal(bad.achievements.stats.missionsClaimed, 7);
  // An unlocked achievement stays unlocked on reload even if counters are reset.
  const kept = store.migrate({ achievements: { unlocked: { ach_rocks_100: { day: '2026-12-27' } }, stats: {} }, discoveries: { stats: {} } });
  const prog = achievements.achievementProgress(achievements.ACHIEVEMENT_BY_ID.ach_rocks_100, achievements.achievementCounters(kept, 1), kept.achievements);
  assert.equal(prog.unlocked, true);
  assert.equal(prog.done, true);
});

test('new honest counters: bump helper, lifetime coins/XP, streak, join date, name', () => {
  const ach = achievements.defaultAchievements();
  assert.equal(achievements.bumpAchievementStat(ach, 'weeklyPlays', 1), true);
  assert.equal(achievements.bumpAchievementStat(ach, 'weeklyPlays', 1), true);
  assert.equal(ach.stats.weeklyPlays, 2);
  assert.equal(achievements.bumpAchievementStat(ach, 'missionsClaimed', 3), true);
  assert.equal(ach.stats.missionsClaimed, 3);
  assert.equal(achievements.bumpAchievementStat(ach, 'bestStreak', 4), true);
  assert.equal(ach.stats.bestStreak, 4);
  // bestStreak takes the max, never goes down.
  assert.equal(achievements.bumpAchievementStat(ach, 'bestStreak', 2), true);
  assert.equal(ach.stats.bestStreak, 4);
  assert.equal(achievements.bumpAchievementStat(ach, 'unknown', 1), false);
  // Weekly Regular unlocks after 4 real weekly submits.
  const state = freshState();
  for (let i = 0; i < 4; i++) achievements.bumpAchievementStat(state.achievements, 'weeklyPlays', 1);
  const counters = achievements.achievementCounters(state, 1);
  assert.equal(counters.weeklyPlays, 4);
  const res = achievements.applyAchievements(state.achievements, counters, '2026-12-27', grantFn(state));
  assert.ok(res.unlocked.includes('ach_weekly_4'));
  assert.ok(txIds(state).includes('achievement:ach_weekly_4:coins'));
  // Best streak is also read from the live current streak, for old saves.
  const streakState = store.migrate({ streak: { last: '2026-12-27', n: 7 } });
  assert.equal(achievements.achievementCounters(streakState, 1).bestStreak, 7);
  // Lifetime earned coins survive sanitize.
  const eco = freshState();
  economy.addCoins(eco, 120, 'run');
  economy.addCoins(eco, 30, 'mission');
  economy.spendCoins(eco, 50, 'upgrade');
  assert.equal(eco.economy.earned.coins, 150);
  const ecoReload = store.migrate(JSON.parse(JSON.stringify(eco)));
  assert.equal(ecoReload.economy.earned.coins, 150);
  // Old save without earned block derives a floor from the positive history kept.
  const oldEco = economy.sanitizeEconomy({ coins: 40, crystals: 0, xp: 0, level: 1, tx: [{ id: 'a', kind: 'coins', amount: 90, reason: 'run', ts: 1, balance: 140 }, { id: 'b', kind: 'coins', amount: -50, reason: 'buy', ts: 2, balance: 90 }] });
  assert.deepEqual(oldEco.earned, { coins: 90, xp: 0 });
  // Join date and name store rules.
  const s = store.migrate({ joined: '2026-12-27', name: 'Ana_99', achievements: { unlocked: { ach_rocks_100: { day: '2026-12-27' } }, stats: { weeklyPlays: 2 } } });
  assert.equal(s.joined, '2026-12-27');
  assert.equal(s.name, 'Ana_99');
  assert.equal(s.achievements.stats.weeklyPlays, 2);
  const bad = store.migrate({ joined: 'yesterday', name: '<b>Bob</b>' });
  assert.equal(bad.joined, null);
  assert.equal(bad.name, null);
});

test('achievement and discovery rewards do not double-pay the same action', () => {
  const state = freshState();
  // Set up: 99 rocks already cracked, earlier rock discoveries found.
  state.discoveries.stats.rocksBroken = 99;
  for (const id of ['rock_first', 'rock_5', 'rock_25']) state.discoveries.found[id] = { day: '2026-12-26', count: 1 };
  const grant = grantFn(state);
  // One real rock_break action: discovery rock_100 (60c + 30xp) and achievement
  // ach_rocks_100 (30c + 10xp) both trigger from the same event.
  const ev = { type: 'rock_break' };
  const dres = discoveries.applyDiscoveryEvent(state.discoveries, ev, '2026-12-27', grant);
  assert.ok(dres.unlocked.includes('rock_100'));
  const ares = achievements.applyAchievements(state.achievements, achievements.achievementCounters(state, economy.getLevelInfo(state).level), '2026-12-27', grant);
  assert.ok(ares.unlocked.includes('ach_rocks_100'));
  assert.equal(economy.getCoins(state), 90);
  assert.equal(economy.getBalance(state, 'xp'), 40);
  const ids = txIds(state);
  assert.equal(ids.filter((x) => x === 'discovery:rock_100:coins').length, 1);
  assert.equal(ids.filter((x) => x === 'achievement:ach_rocks_100:coins').length, 1);
  assert.equal(new Set(ids).size, ids.length, 'no duplicate transaction ids');
  // Replay the event: neither pays again.
  const coins = economy.getCoins(state);
  const xp = economy.getBalance(state, 'xp');
  const txCount = economy.getHistory(state).length;
  discoveries.applyDiscoveryEvent(state.discoveries, ev, '2026-12-27', grant);
  achievements.applyAchievements(state.achievements, achievements.achievementCounters(state, economy.getLevelInfo(state).level), '2026-12-27', grant);
  assert.equal(economy.getCoins(state), coins);
  assert.equal(economy.getBalance(state, 'xp'), xp);
  assert.equal(economy.getHistory(state).length, txCount);
});

test('XP grants and level rewards pay once, including through achievement XP', () => {
  // Curve sanity: no stall after level 10 and not too fast early.
  assert.equal(economy.xpToNextLevel(1), 80);
  assert.equal(economy.xpToNextLevel(10), 188);
  assert.equal(economy.xpToNextLevel(25), 368);
  assert.equal(economy.totalXpForLevel(10), 1152);
  assert.equal(economy.totalXpForLevel(25), 5232);
  const state = freshState();
  const grant = grantFn(state);
  // Achievement whose XP reward pushes from level 1 into level 2.
  state.discoveries.stats.rocksBroken = 100;
  const res = achievements.applyAchievements(state.achievements, achievements.achievementCounters(state, 1), '2026-12-27', grant);
  assert.ok(res.unlocked.includes('ach_rocks_100'));
  // ach_rocks_100 pays 10 XP; add the rest of level 1 and check pay once.
  economy.addXp(state, 70, 'run');
  assert.equal(economy.getLevelInfo(state).level, 2);
  economy.payLevelRewards(state);
  const coins = economy.getCoins(state);
  economy.payLevelRewards(state);
  assert.equal(economy.getCoins(state), coins);
  const ids = txIds(state);
  assert.equal(ids.filter((x) => x === 'level:2').length, 1);
  assert.equal(ids.filter((x) => x === 'achievement:ach_rocks_100:xp').length, 1);
  // Per-level reward matches the helper and crystal comes every 5th level.
  const rw2 = economy.levelRewardFor(2);
  assert.equal(rw2.coins, 30);
  assert.equal(rw2.crystals, 0);
  assert.equal(economy.levelRewardFor(5).crystals, 1);
  assert.equal(coins, 60); // 30 from ach_rocks_100 + 30 from level 2, each once
});

test('profile statistics read the real save, never placeholders', () => {
  const state = store.migrate({
    record: { bestScore: 702, bestDepth: 140, bestChain: 9, vsWins: 2, vsLosses: 1 },
    chaseRecord: { bestScore: 389, bestDepth: 135, bestChain: 14 },
    weekly: { period: '2026-12-21', best: 509, depth: 280, longest: 9, rank: 1 },
    discoveries: { found: { rock_first: { day: '2026-12-27', count: 1 }, run_first: { day: '2026-12-27', count: 1 } }, stats: { rocksBroken: 60, gems: 42, runs: 7, expEnds: 3 } },
    achievements: { unlocked: { ach_rocks_100: { day: '2026-12-27' } }, stats: { weeklyPlays: 2, bestStreak: 4, missionsClaimed: 6 } },
    economy: { ...economy.defaultEconomy(), coins: 123, crystals: 1, xp: 100, earned: { coins: 500, xp: 100 } },
    streak: { last: '2026-12-27', n: 4 },
    joined: '2026-12-27',
    name: 'Ana_99',
  });
  const ps = profileStats.profileStats(state);
  assert.equal(ps.bestDepth, 140); // max of record and chaseRecord
  assert.equal(ps.bestScore, 702);
  assert.equal(ps.runs, 7);
  assert.equal(ps.expeditions, 3);
  assert.equal(ps.gems, 42);
  assert.equal(ps.rocks, 60);
  assert.equal(ps.discoveries, 2);
  assert.equal(ps.discoveriesTotal, 55);
  assert.equal(ps.achievements, 1);
  assert.equal(ps.achievementsTotal, 34);
  assert.equal(ps.weeklyBest, 509);
  assert.equal(ps.weeklyPeriod, '2026-12-21');
  assert.equal(ps.mpWins, 2);
  assert.equal(ps.streak, 4);
  assert.equal(ps.coinsEarned, 500);
  assert.equal(ps.level.level, 2); // 100 XP with the Piece 7 curve
  assert.equal(ps.level.xpToNextLevel, 92);
  assert.equal(ps.level.xpIntoLevel, 20);
  // Changing the real save changes the profile numbers.
  state.record.bestDepth = 333;
  state.discoveries.stats.runs = 8;
  assert.equal(profileStats.profileStats(state).bestDepth, 333);
  assert.equal(profileStats.profileStats(state).runs, 8);
  // Chase best depth counts when it is higher.
  state.chaseRecord.bestDepth = 500;
  assert.equal(profileStats.profileStats(state).bestDepth, 500);
});

test('name sanitising accepts clean names and rejects empty, too long and HTML', () => {
  assert.equal(profileStats.sanitizePlayerName('Al'), 'Al');
  assert.equal(profileStats.sanitizePlayerName('  Ana_99  '), 'Ana_99');
  assert.equal(profileStats.sanitizePlayerName('Bob & Co'), 'Bob Co');
  assert.equal(profileStats.sanitizePlayerName('Jean-Luc.D'), 'Jean-Luc.D');
  assert.equal(profileStats.sanitizePlayerName('a'.repeat(16)), 'a'.repeat(16));
  for (const bad of ['', '   ', 'A', 'a'.repeat(17), '<b>Bob</b>', 'Bob<script>alert(1)</script>', '<img src=x>', 'Bob>', 'Bob<', null, undefined, 123, '!!!', '😀😀']) {
    assert.equal(profileStats.sanitizePlayerName(bad), null, 'rejects ' + JSON.stringify(bad));
  }
});

test('profile and achievement views render honest data and every achievement', () => {
  const state = store.migrate({
    name: 'Ana_99',
    joined: '2026-12-27',
    country: 'IT',
    record: { bestScore: 702, bestDepth: 140, vsWins: 2 },
    discoveries: { found: { rock_first: { day: '2026-12-27', count: 1 } }, stats: { rocksBroken: 100, runs: 3 } },
    achievements: { unlocked: { ach_rocks_100: { day: '2026-12-27' } } },
    economy: { ...economy.defaultEconomy(), coins: 77, xp: 100 },
  });
  const ps = profileStats.profileStats(state);
  const html = profileView.profileHtml({
    name: state.name, hasName: true, joined: state.joined, country: state.country,
    coins: 77, crystals: 0,
    level: { ...ps.level, xp: 100 },
    nextReward: economy.levelRewardFor(ps.level.level + 1),
    stats: ps, editing: false, editError: '',
  });
  assert.ok(html.includes('Ana_99'));
  assert.ok(html.includes('Lv 2'));
  assert.ok(html.includes('Joined 2026-12-27'));
  assert.ok(html.includes('IT'));
  assert.ok(html.includes('140 m'));
  assert.ok(html.includes('702'));
  assert.ok(html.includes('1 / 55'));
  assert.ok(html.includes('1 / 34'));
  assert.ok(html.includes('509') === false, 'no invented weekly value when save has no weekly');
  assert.ok(html.includes('No weekly run yet'));
  assert.ok(html.includes('Multipleplayer') === false);
  assert.ok(html.includes('data-prof-action="edit-name"'));
  assert.ok(html.includes('data-prof-action="open-miner"'));
  assert.ok(html.includes('data-prof-action="open-achievements"'));
  assert.ok(html.includes('20 / 92 XP to Level 3'));
  // Achievement list: all 34 cards, grouped, unlock marked, reward and progress shown.
  const data = profileStats.achievementViewData(state);
  assert.equal(data.total, 34);
  assert.equal(data.unlockedCount, 1);
  assert.equal(data.groups.length, achievements.ACHIEVEMENT_CATEGORIES.length);
  const mining = data.groups.find((g) => g.id === 'mining');
  assert.equal(mining.items[0].def.id, 'ach_rocks_100', 'unlocked first inside its category');
  assert.equal(mining.items[0].unlocked, true);
  const locked = mining.items.find((it) => it.def.id === 'ach_rocks_500');
  assert.equal(locked.value, 100);
  assert.equal(locked.target, 500);
  assert.equal(locked.unlocked, false);
  const ahtml = profileView.achievementsHtml({ ...data, coins: 77, crystals: 0 });
  for (const def of achievements.ACHIEVEMENTS) assert.ok(ahtml.includes(`data-ach-id="${def.id}"`), 'card ' + def.id);
  assert.equal((ahtml.match(/data-ach-id="/g) || []).length, 34);
  assert.ok(ahtml.includes('1 / 34 unlocked'));
  assert.ok(ahtml.includes('Unlocked'));
  assert.ok(ahtml.includes('100 / 500'));
  assert.ok(ahtml.includes('Crack 500 rocks.'));
  assert.ok(ahtml.includes('Start with any goal below'), 'zero-progress guidance present');
  // Zero-progress save stays honest.
  const zero = profileStats.achievementViewData(store.migrate({}));
  assert.equal(zero.unlockedCount, 0);
  const zhtml = profileView.achievementsHtml({ ...zero, coins: 0, crystals: 0 });
  assert.ok(zhtml.includes('0 / 34 unlocked'));
  assert.ok(!zhtml.includes('data-ach-state="unlocked"'));
  assert.equal((zhtml.match(/data-ach-id="/g) || []).length, 34);
  // Editing state shows the form and error message; stored name is escaped in the view.
  const edit = profileView.profileHtml({
    name: 'Ana_99', hasName: true, joined: '2026-12-27', country: 'IT', coins: 0, crystals: 0,
    level: { ...ps.level, xp: 100 }, nextReward: economy.levelRewardFor(3),
    stats: ps, editing: true, editError: 'Name must be 2-16 characters.',
  });
  assert.ok(edit.includes('profileNameInput'));
  assert.ok(edit.includes('Name must be 2-16 characters.'));
  const escaped = profileView.profileHtml({
    name: '<b>x</b>', hasName: true, joined: '2026-12-27', country: '', coins: 0, crystals: 0,
    level: { ...ps.level, xp: 100 }, nextReward: economy.levelRewardFor(3),
    stats: ps, editing: false, editError: '',
  });
  assert.ok(!escaped.includes('<b>x</b>'));
  assert.ok(escaped.includes('&lt;b&gt;x&lt;/b&gt;'));
});
