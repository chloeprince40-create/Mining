import test from 'node:test';
import assert from 'node:assert/strict';
import * as economy from '../src/app/economy.js';
import * as store from '../src/app/store.js';

function newState() {
  return { economy: economy.defaultEconomy() };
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

test('economy: add and spend coins, crystals and xp', () => {
  const s = newState();
  assert.equal(economy.getCoins(s), 0);
  const a = economy.addCoins(s, 120, 'run reward');
  assert.equal(a.ok, true);
  assert.equal(economy.getCoins(s), 120);
  const b = economy.spendCoins(s, 30, 'upgrade');
  assert.equal(b.ok, true);
  assert.equal(economy.getCoins(s), 90);
  const c = economy.addCrystals(s, 3, 'geode');
  assert.equal(c.ok, true);
  assert.equal(economy.getCrystals(s), 3);
  assert.equal(economy.spendCrystals(s, 1, 'craft').ok, true);
  assert.equal(economy.getCrystals(s), 2);
  assert.equal(economy.getHistory(s).length, 4);
  assert.equal(economy.getHistory(s).at(-1).reason, 'craft');
});

test('economy: balance never goes negative', () => {
  const s = newState();
  economy.addCoins(s, 50, 'start');
  const res = economy.spendCoins(s, 80, 'too expensive');
  assert.equal(res.ok, false);
  assert.equal(res.error, 'insufficient');
  assert.equal(economy.getCoins(s), 50);
  const zero = economy.applyTransaction(s, { id: 'tx-zero', kind: 'coins', amount: 0, reason: 'noop' });
  assert.equal(zero.ok, false);
  assert.equal(zero.error, 'bad-amount');
  const neg = economy.applyTransaction(s, { id: 'tx-neg', kind: 'xp', amount: -5, reason: 'bad' });
  assert.equal(neg.ok, false);
  assert.equal(economy.getBalance(s, 'xp'), 0);
  assert.equal(economy.getHistory(s).length, 1);
});

test('economy: duplicate transaction id is rejected', () => {
  const s = newState();
  const first = economy.addCoins(s, 10, 'daily', 'tx-abc');
  assert.equal(first.ok, true);
  const second = economy.addCoins(s, 10, 'daily', 'tx-abc');
  assert.equal(second.ok, false);
  assert.equal(second.error, 'duplicate');
  assert.equal(economy.getCoins(s), 10, 'balance changes only once');
  assert.equal(economy.getHistory(s).length, 1);
  // Same id with another currency is also a duplicate.
  const other = economy.addCrystals(s, 1, 'daily', 'tx-abc');
  assert.equal(other.ok, false);
  assert.equal(other.error, 'duplicate');
  assert.equal(economy.getCrystals(s), 0);
});

test('economy: grantReward is idempotent per bundle id', () => {
  const s = newState();
  const r1 = economy.grantReward(s, { coins: 25, crystals: 1, xp: 40 }, 'mission', 'mission-7');
  assert.equal(r1.ok, true);
  assert.equal(economy.getCoins(s), 25);
  assert.equal(economy.getCrystals(s), 1);
  assert.equal(economy.getBalance(s, 'xp'), 40);
  const r2 = economy.grantReward(s, { coins: 25, crystals: 1, xp: 40 }, 'mission', 'mission-7');
  assert.equal(r2.ok, false);
  assert.equal(economy.getCoins(s), 25);
  assert.equal(economy.getBalance(s, 'xp'), 40);
});

test('economy: XP thresholds are central and level follows total XP', () => {
  const s = newState();
  // Piece 7 curve: 80 + 12 per level (level 1 = 80, level 2 = 92, level 10 = 188).
  assert.equal(economy.xpToNextLevel(1), 80);
  assert.equal(economy.xpToNextLevel(2), 92);
  assert.equal(economy.xpToNextLevel(10), 188);
  assert.equal(economy.levelFromXp(0).level, 1);
  assert.equal(economy.levelFromXp(79).level, 1);
  assert.equal(economy.levelFromXp(80).level, 2);
  assert.equal(economy.levelFromXp(171).level, 2);
  assert.equal(economy.levelFromXp(172).level, 3);
  economy.addXp(s, 80, 'dig');
  assert.equal(economy.getLevelInfo(s).level, 2);
  assert.equal(s.economy.level, 2);
  economy.addXp(s, 92, 'dig');
  assert.equal(economy.getLevelInfo(s).level, 3);
  assert.equal(economy.totalXpForLevel(3), 172);
  const hist = economy.getHistory(s).at(-1);
  assert.equal(hist.kind, 'xp');
  assert.equal(hist.balance, 172);
  // Lifetime counters grow on positive grants only.
  assert.equal(s.economy.earned.xp, 172);
  economy.addCoins(s, 55, 'dig');
  assert.equal(s.economy.earned.coins, 55);
  economy.spendCoins(s, 20, 'buy');
  assert.equal(s.economy.earned.coins, 55);
});

test('economy: old save migrates to version 2 and keeps all old data', () => {
  const old = JSON.stringify({
    pid: '11111111-2222-4333-8444-555555555555',
    country: 'US',
    lang: 'fr',
    mute: true,
    vibe: false,
    tutorialDone: true,
    streak: { last: '2026-12-26', n: 4 },
    ore: 73,
    record: { bestScore: 55, bestDepth: 210, bestChain: 9, vsWins: 2, vsLosses: 1, bestTier: 2 },
    chaseRecord: { bestScore: 12, bestDepth: 25, bestChain: 5 },
    bestTier: 2,
    unlocks: ['gold-suit'],
    badges: ['first-run'],
    colors: { skin: '#112233', hatStyle: 'cap', pickaxe: 'gold' },
    days: {
      '2026-12-26': {
        salt: 3,
        best: 55,
        submitted: true,
        attempts: [{ moves: '4.AA', score: 55, depth: 4, longest: 3, runId: 'run-keep-0001' }],
      },
    },
    run: { date: '2026-12-26', salt: 3, moves: '4.AA', seed: 'vein1|2026-12-26|3' },
    pending: [{ date: '2026-12-26', runId: 'run-keep-0001', moves: '4.AA', ruleVersion: 77 }],
  });
  global.localStorage = makeLocalStorage(old);
  const s = store.load();
  assert.equal(s.saveVersion, 2);
  // Old values survive untouched.
  assert.equal(s.pid, '11111111-2222-4333-8444-555555555555');
  assert.equal(s.country, 'US');
  assert.equal(s.lang, 'fr');
  assert.equal(s.mute, true);
  assert.equal(s.vibe, false);
  assert.equal(s.tutorialDone, true);
  assert.equal(s.streak.n, 4);
  assert.equal(s.record.bestScore, 55);
  assert.equal(s.record.bestDepth, 210);
  assert.equal(s.record.bestChain, 9);
  assert.equal(s.chaseRecord.bestScore, 12);
  assert.equal(s.bestTier, 2);
  assert.deepEqual(s.unlocks, ['gold-suit']);
  assert.deepEqual(s.badges, ['first-run']);
  assert.equal(s.colors.skin, '#112233');
  assert.equal(s.colors.hatStyle, 'cap');
  assert.equal(s.colors.pickaxe, 'gold');
  assert.equal(s.days['2026-12-26'].attempts[0].runId, 'run-keep-0001');
  assert.equal(s.run.moves, '4.AA');
  assert.equal(s.pending.length, 1);
  // Old ore (73) becomes coins exactly once.
  assert.equal(economy.getCoins(s), 73);
  assert.equal(economy.getCrystals(s), 0);
  assert.equal(economy.getLevelInfo(s).level, 1);
  assert.equal(s.economy.tx.length, 0);
  // Save and load again: migration does not add the ore again.
  store.save(s);
  const s2 = store.load();
  assert.equal(economy.getCoins(s2), 73);
  assert.equal(s2.record.bestScore, 55);
  delete global.localStorage;
});

test('economy: a corrupt economy block is repaired and never negative', () => {
  const bad = JSON.stringify({
    pid: '11111111-2222-4333-8444-555555555555',
    economy: { coins: -50, crystals: 'x', xp: -10, tx: [{ id: 'a', kind: 'coins', amount: 5, balance: 5 }, { id: 'a', kind: 'coins', amount: 5, balance: 10 }] },
  });
  global.localStorage = makeLocalStorage(bad);
  const s = store.load();
  assert.equal(s.economy.coins, 0);
  assert.equal(s.economy.crystals, 0);
  assert.equal(s.economy.xp, 0);
  assert.equal(s.economy.tx.length, 1, 'duplicate ids are dropped on load');
  delete global.localStorage;
});

test('economy: state without an economy block gets one lazily', () => {
  const s = { ore: 12 };
  assert.equal(economy.getCoins(s), 12);
  assert.equal(economy.addCoins(s, 8, 'bonus').ok, true);
  assert.equal(economy.getCoins(s), 20);
});
