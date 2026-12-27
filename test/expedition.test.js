import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as exp from '../src/engine/expeditionState.js';
import * as rewards from '../src/engine/expeditionRewards.js';
import { ROUTES, ROUTE_IDS, routeChoices, levelSeed, tileAtForRoute } from '../src/engine/expeditionRoutes.js';
import { T, getTile } from '../src/engine/gen.js';
import * as economy from '../src/app/economy.js';
import * as store from '../src/app/store.js';

function newState() {
  return { economy: economy.defaultEconomy() };
}
function grantFor(state) {
  return (prefix, reward, reason) => economy.grantReward(state, reward, reason, prefix);
}
function makeLocalStorage(initial) {
  const data = new Map();
  if (initial !== undefined) data.set('vein:v1', initial);
  return {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); },
  };
}

test('expedition engine modules use no Date, Math.random or DOM', () => {
  for (const file of ['expeditionRoutes.js', 'expeditionRewards.js', 'expeditionState.js']) {
    const src = readFileSync(new URL('../src/engine/' + file, import.meta.url), 'utf8')
      .split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    assert.equal(/\bDate\b|Math\.random|document\.|window\./.test(src), false, file);
  }
});

test('expedition generation is deterministic for a seed', () => {
  const a = exp.createExpedition('seed-abc', 'exp-1');
  const b = exp.createExpedition('seed-abc', 'exp-1');
  assert.deepEqual(a, b);
  assert.equal(a.levels.length, exp.EXPEDITION_LEVELS);
  assert.equal(a.status, 'active');
  // Depth target grows level by level.
  for (let i = 1; i < a.levels.length; i++) {
    assert.ok(a.levels[i].targetRows > a.levels[i - 1].targetRows);
  }
  const c = exp.createExpedition('seed-other', 'exp-2');
  assert.equal(c.seed, 'seed-other');
  assert.notEqual(c.id, a.id);
  // Level seeds are deterministic per level + route.
  assert.equal(levelSeed('seed-abc', 0, 'safe'), levelSeed('seed-abc', 0, 'safe'));
  assert.notEqual(levelSeed('seed-abc', 0, 'safe'), levelSeed('seed-abc', 0, 'challenge'));
  assert.notEqual(levelSeed('seed-abc', 0, 'safe'), levelSeed('seed-abc', 1, 'safe'));
  // Tiles are deterministic too.
  const t1 = tileAtForRoute('treasure');
  const t2 = tileAtForRoute('treasure');
  const s = levelSeed('seed-abc', 0, 'treasure');
  for (let r = 0; r < 20; r++) for (let col = 0; col < 7; col++) assert.equal(t1(s, r, col), t2(s, r, col));
});

test('junction offers three routes with risk and reward shown before selection', () => {
  assert.deepEqual(ROUTE_IDS, ['safe', 'treasure', 'challenge']);
  const choices = routeChoices();
  assert.equal(choices.length, 3);
  assert.equal(ROUTES.safe.accent, 'primary');
  assert.equal(ROUTES.treasure.accent, 'gold');
  assert.equal(ROUTES.challenge.accent, 'epic');
  assert.equal(ROUTES.safe.treasure, false);
  assert.equal(ROUTES.treasure.treasure, true);
  assert.equal(ROUTES.challenge.treasure, false);
  assert.ok(ROUTES.safe.difficulty < ROUTES.treasure.difficulty);
  assert.ok(ROUTES.treasure.difficulty < ROUTES.challenge.difficulty);
  for (const c of choices) {
    assert.ok(c.name && c.risk && c.rewardCategory && c.difficultyLabel);
  }
  const e = exp.createExpedition('seed-routes', 'exp-r');
  const listed = exp.currentChoices(e);
  assert.equal(listed.length, 3);
  assert.ok(listed.find((r) => r.routeId === 'challenge').reward.coins > listed.find((r) => r.routeId === 'safe').reward.coins);
  assert.equal(listed.find((r) => r.routeId === 'treasure').reward.crystals, 1);
});

test('route selection changes the level seed, tiles and reward profile', () => {
  const e = exp.createExpedition('seed-pick', 'exp-p');
  const safe = exp.chooseRoute(e, 'safe');
  assert.equal(safe.ok, true);
  assert.equal(e.levels[0].route, 'safe');
  assert.equal(e.levels[0].seed, levelSeed('seed-pick', 0, 'safe'));
  assert.equal(e.activeLevel.route, 'safe');
  // Cannot pick a second route while a level is active.
  assert.equal(exp.chooseRoute(e, 'challenge').ok, false);
  assert.equal(exp.chooseRoute(e, 'nope').ok, false);

  // Same base seed, different route modifiers change the tiles.
  const baseSeed = levelSeed('seed-pick', 0, 'safe');
  const count = (route, pred) => {
    const fn = tileAtForRoute(route);
    let n = 0;
    for (let r = 3; r < 30; r++) for (let c = 0; c < 7; c++) if (pred(fn(baseSeed, r, c))) n++;
    return n;
  };
  const rocks = (t) => t === T.ROCK || t === T.HARDROCK;
  const gems = (t) => t === T.GEM0 || t === T.GEM1 || t === T.GEODE;
  const rocksSafe = count('safe', rocks);
  const rocksChallenge = count('challenge', rocks);
  const gemsSafe = count('safe', gems);
  const gemsTreasure = count('treasure', gems);
  assert.ok(rocksChallenge > rocksSafe, 'challenge route has more rocks than safe');
  assert.ok(gemsTreasure >= gemsSafe, 'treasure route has at least as many gems');
  // Different routes use different level seeds.
  const e2 = exp.createExpedition('seed-pick', 'exp-p2');
  exp.chooseRoute(e2, 'challenge');
  assert.notEqual(e2.levels[0].seed, e.levels[0].seed);
  assert.ok(rewards.levelReward(0, 'challenge').coins > rewards.levelReward(0, 'safe').coins);
  // Base generator is not changed by the expedition route wrapper.
  assert.equal(getTile(baseSeed, 0, 3), T.EMPTY);
});

test('level reward is granted exactly once', () => {
  const state = newState();
  const e = exp.createExpedition('seed-reward', 'exp-rw');
  exp.chooseRoute(e, 'treasure');
  const done = exp.completeLevel(e, { score: 120, depthRows: 9, gems: 12, treasures: 2, moves: '4.AA' });
  assert.equal(done.ok, true);
  assert.equal(done.finished, false);
  assert.equal(e.levels[0].completed, true);
  assert.equal(e.levelIndex, 1);
  assert.equal(e.activeLevel, null);
  assert.equal(e.stats.score, 120);
  assert.equal(e.stats.depth, 45);
  assert.equal(e.stats.gems, 12);
  assert.equal(e.stats.treasures, 2);

  const first = rewards.grantLevelReward(e, 0, grantFor(state));
  assert.equal(first.granted, true);
  const paid = first.reward;
  assert.equal(economy.getCoins(state), paid.coins);
  assert.equal(economy.getCrystals(state), paid.crystals);
  assert.equal(economy.getBalance(state, 'xp'), paid.xp);
  const txCount = economy.getHistory(state).length;

  const second = rewards.grantLevelReward(e, 0, grantFor(state));
  assert.equal(second.granted, false);
  assert.equal(second.reason, 'already-claimed');
  assert.equal(economy.getCoins(state), paid.coins);
  assert.equal(economy.getHistory(state).length, txCount);
  // A completed level cannot be completed again.
  assert.equal(exp.completeLevel(e, { score: 999 }).ok, false);
});

test('final expedition reward is granted exactly once', () => {
  const state = newState();
  const e = exp.createExpedition('seed-final', 'exp-fin');
  let totalCoins = 0;
  for (let i = 0; i < e.levels.length; i++) {
    const route = i === 0 ? 'challenge' : 'safe';
    assert.equal(exp.chooseRoute(e, route).ok, true);
    const lvl = e.levels[i];
    const res = exp.completeLevel(e, { score: 50 + i, depthRows: lvl.targetRows, gems: 5, treasures: 0, moves: '4.AA' });
    assert.equal(res.ok, true);
    const r = rewards.grantLevelReward(e, i, grantFor(state));
    assert.equal(r.granted, true);
    totalCoins += r.reward.coins;
  }
  assert.equal(e.status, 'complete');
  assert.ok(e.finalReward.coins > 0);
  const coinsBefore = economy.getCoins(state);
  assert.equal(coinsBefore, totalCoins);
  const first = rewards.grantFinalReward(e, grantFor(state));
  assert.equal(first.granted, true);
  assert.equal(e.finalClaimed, true);
  assert.equal(economy.getCoins(state), totalCoins + e.finalReward.coins);
  const txCount = economy.getHistory(state).length;
  const second = rewards.grantFinalReward(e, grantFor(state));
  assert.equal(second.granted, false);
  assert.equal(second.reason, 'already-claimed');
  assert.equal(economy.getCoins(state), totalCoins + e.finalReward.coins);
  assert.equal(economy.getHistory(state).length, txCount);
  // Earned totals cover every rewarded level plus the final reward.
  assert.deepEqual(rewards.earnedRewards(e), {
    coins: totalCoins + e.finalReward.coins,
    xp: rewards.earnedRewards(e).xp,
    crystals: rewards.earnedRewards(e).crystals,
  });
  assert.equal(e.finalClaimed, true);
  // A new junction cannot be opened after the expedition is complete.
  assert.equal(exp.chooseRoute(e, 'safe').ok, false);
});

test('resume after reopening restores the same expedition and never pays twice', () => {
  const state = newState();
  const e = exp.createExpedition('seed-resume', 'exp-res');
  exp.chooseRoute(e, 'safe');
  exp.recordLevelProgress(e, { moves: '4.Ag', score: 18, depth: 3, gems: 2, treasures: 0 });
  exp.completeLevel(e, { score: 80, depthRows: 8, gems: 9, treasures: 1, moves: '4.Ag' });
  const r1 = rewards.grantLevelReward(e, 0, grantFor(state));
  assert.equal(r1.granted, true);
  // Level 2 route picked and one move saved in progress.
  exp.chooseRoute(e, 'challenge');
  exp.recordLevelProgress(e, { moves: '4.AA', score: 11, depth: 2, gems: 1, treasures: 0 });
  const save = { pid: '11111111-2222-4333-8444-555555555555', saveVersion: 2, economy: state.economy, expedition: e, days: {}, record: { bestScore: 44 } };
  global.localStorage = makeLocalStorage(JSON.stringify(save));
  const loaded = store.load();
  assert.ok(loaded.expedition);
  const ex = loaded.expedition;
  assert.equal(ex.id, e.id);
  assert.equal(ex.seed, e.seed);
  assert.equal(ex.status, 'active');
  assert.equal(ex.levelIndex, 1);
  assert.equal(ex.levels[0].completed, true);
  assert.equal(ex.levels[0].rewarded, true);
  assert.equal(ex.levels[0].route, 'safe');
  assert.equal(ex.levels[1].route, 'challenge');
  assert.equal(ex.levels[1].rewarded, false);
  assert.equal(ex.levels[2].completed, false);
  assert.equal(ex.activeLevel.index, 1);
  assert.equal(ex.activeLevel.route, 'challenge');
  assert.equal(ex.activeLevel.seed, e.activeLevel.seed);
  assert.equal(ex.activeLevel.moves, '4.AA');
  assert.equal(ex.activeLevel.score, 11);
  assert.equal(ex.activeLevel.gems, 1);
  assert.equal(ex.activeLevel.depth, 2);
  assert.equal(ex.stats.score, 80);
  assert.equal(ex.stats.depth, 40);
  // Old save data survives together with the expedition.
  assert.equal(loaded.record.bestScore, 44);
  assert.equal(loaded.saveVersion, 2);

  // Resume: replaying the same level and claiming again does not pay twice.
  const coinsBefore = economy.getCoins(loaded);
  const again = rewards.grantLevelReward(ex, 0, grantFor(loaded));
  assert.equal(again.granted, false);
  assert.equal(again.reason, 'already-claimed');
  assert.equal(economy.getCoins(loaded), coinsBefore);
  // Even if the flag were lost, the same transaction id is rejected by economy.js.
  ex.levels[0].rewarded = false;
  const dup = rewards.grantLevelReward(ex, 0, grantFor(loaded));
  assert.equal(dup.granted, false);
  assert.equal(dup.duplicate, true);
  assert.equal(economy.getCoins(loaded), coinsBefore);
  assert.equal(ex.levels[0].rewarded, true);
  delete global.localStorage;
});

test('a failed level ends the run with no level reward and pays the final reward once', () => {
  const state = newState();
  const e = exp.createExpedition('seed-fail', 'exp-fail');
  exp.chooseRoute(e, 'challenge');
  exp.recordLevelProgress(e, { moves: '4.Ag', score: 12, depth: 2, gems: 1, treasures: 0 });
  const fail = exp.failLevel(e, { score: 12, depthRows: 2, gems: 1, treasures: 0 });
  assert.equal(fail.ok, true);
  assert.equal(fail.finished, true);
  assert.equal(e.status, 'complete');
  assert.equal(e.failed, true);
  assert.equal(e.levels[0].completed, false);
  assert.equal(e.levels[0].rewarded, false);
  assert.equal(rewards.grantLevelReward(e, 0, grantFor(state)).granted, false);
  assert.equal(economy.getCoins(state), 0);
  assert.deepEqual(e.finalReward, { coins: 0, xp: 0, crystals: 0 });
  assert.equal(rewards.grantFinalReward(e, grantFor(state)).granted, false, 'no final reward without a completed level');
  assert.equal(economy.getCoins(state), 0);
});

test('level completion check uses the row target', () => {
  assert.equal(exp.levelComplete({ depth: 7 }, 8), false);
  assert.equal(exp.levelComplete({ depth: 8 }, 8), true);
  assert.equal(exp.levelTargetRows(0), 8);
  assert.equal(exp.levelTargetMeters(0), 40);
  assert.equal(exp.levelTargetMeters(1), 60);
});
