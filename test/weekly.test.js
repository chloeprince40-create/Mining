import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/worker.js';
import { CONFIG } from '../src/engine/config.js';
import { encodeMoves, simulate, createState } from '../src/engine/engine.js';
import { getTile } from '../src/engine/gen.js';
import * as weekly from '../src/engine/weekly.js';
import * as economy from '../src/app/economy.js';
import * as weeklyRewards from '../src/app/weeklyRewards.js';
import * as competitionView from '../src/app/competitionView.js';
import * as missionView from '../src/app/missionView.js';
import * as store from '../src/app/store.js';

// Same minimal D1 adapter as test/worker.test.js.
class D1Statement {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...args) { return new D1Statement(this.db, this.sql, args); }
  first() { const row = this.db.prepare(this.sql).get(...this.params); return row === undefined ? null : row; }
  all() { return { results: this.db.prepare(this.sql).all(...this.params), success: true, meta: {} }; }
  run() {
    const info = this.db.prepare(this.sql).run(...this.params);
    const changes = Number(info.changes);
    return { success: true, meta: { changes, last_row_id: Number(info.lastInsertRowid) }, changes };
  }
}
class FakeD1 {
  constructor() { this.raw = new DatabaseSync(':memory:'); }
  prepare(sql) { return new D1Statement(this.raw, sql); }
}

const PID_A = '11111111-1111-4111-8111-111111111111';
const PID_B = '22222222-2222-4222-8222-222222222222';
const PID_C = '33333333-3333-4333-8333-333333333333';
function pidN(n) { return '66666666-6666-4666-8666-' + String(n).padStart(12, '0'); }

function req(path, { method = 'GET', body = null, headers = {}, cf = null } = {}) {
  return {
    url: 'https://vein.test' + path,
    method,
    headers: new Headers(headers),
    cf,
    text: async () => (body == null ? '' : typeof body === 'string' ? body : JSON.stringify(body)),
  };
}
async function call(env, path, opts) {
  const res = await worker.fetch(req(path, opts), env, {});
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
function makeEnv() { return { DB: new FakeD1(), ENABLE_MP: '0' }; }

// Longest valid move list for a seed (every prefix is a valid submission).
function validSequence(seed, maxLen = 30) {
  const seq = [];
  for (let i = 0; i < maxLen; i++) {
    let extended = false;
    for (const d of [2, 0, 1]) {
      const cand = [...seq, d];
      const res = simulate(seed, encodeMoves(cand));
      if (res.valid && res.moves === cand.length) {
        seq.push(d);
        extended = true;
        break;
      }
    }
    if (!extended) break;
  }
  return seq;
}

function prefixes(seed, seq) {
  const out = [];
  for (let k = 1; k <= seq.length; k++) {
    const arr = seq.slice(0, k);
    const res = simulate(seed, encodeMoves(arr));
    assert.equal(res.valid, true, 'prefix ' + k + ' must be valid');
    out.push({ arr, moves: encodeMoves(arr), res });
  }
  return out;
}

function pickLowHigh(seed) {
  const list = prefixes(seed, validSequence(seed));
  let low = list[0];
  let high = list[0];
  for (const p of list) {
    if (p.res.score > high.res.score) high = p;
    if (p.res.score < low.res.score) low = p;
  }
  assert.ok(high.res.score > low.res.score, 'need two valid runs with different scores');
  return { list, low, high };
}

test('weekly: period is UTC Monday 00:00 to Sunday 23:59, seed from period key alone', () => {
  // 2026-12-21 is a Monday, 2026-12-27 is a Sunday, 2026-12-28 is a Monday.
  assert.equal(weekly.weeklyPeriodKey(Date.parse('2026-12-21T00:00:00.000Z')), '2026-12-21');
  assert.equal(weekly.weeklyPeriodKey(Date.parse('2026-12-21T12:34:56.000Z')), '2026-12-21');
  assert.equal(weekly.weeklyPeriodKey(Date.parse('2026-12-27T23:59:59.999Z')), '2026-12-21');
  assert.equal(weekly.weeklyPeriodKey(Date.parse('2026-12-28T00:00:00.000Z')), '2026-12-28');
  assert.equal(weekly.weeklyPeriodKey(Date.parse('2026-12-28T00:00:00.001Z')), '2026-12-28');
  const b = weekly.weeklyPeriodBounds('2026-12-21');
  assert.equal(b.start, Date.parse('2026-12-21T00:00:00Z'));
  assert.equal(b.end, Date.parse('2026-12-28T00:00:00Z'));
  assert.equal(b.end - b.start, weekly.WEEK_MS);
  assert.equal(weekly.isValidPeriod('2026-12-21'), true);
  assert.equal(weekly.isValidPeriod('2026-12-22'), false, 'Tuesday is not a period start');
  assert.equal(weekly.isValidPeriod('2026-02-31'), false);
  assert.equal(weekly.isValidPeriod('nope'), false);

  // Same period gives the same seed for different players (seed takes no player id).
  const s1 = weekly.weeklySeed('2026-12-21');
  const s2 = weekly.weeklySeed(weekly.weeklyPeriodKey(Date.parse('2026-12-27T10:00:00Z')));
  assert.equal(s1, s2);
  assert.equal(weekly.weeklySeed('2026-12-21'), 'vein1|weekly|2026-12-21');
  assert.notEqual(weekly.weeklySeed('2026-12-21'), weekly.weeklySeed('2026-12-28'));
  // Reuses the existing deterministic generator: same seed, same layout.
  const stA = createState(s1);
  const stB = createState(s2);
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < CONFIG.cols; c++) {
      assert.equal(getTile(stA.seed, r, c), getTile(stB.seed, r, c));
    }
  }
});

test('weekly: GET empty board is honest and has the documented shape', async () => {
  const env = makeEnv();
  const res = await call(env, '/api/weekly?pid=' + PID_A);
  assert.equal(res.status, 200);
  const d = res.data;
  assert.equal(d.ok, true);
  assert.equal(d.period, weekly.weeklyPeriodKey());
  assert.equal(d.seed, weekly.weeklySeed(d.period));
  assert.equal(typeof d.serverTime, 'number');
  assert.equal(d.periodEnd, weekly.weeklyPeriodBounds(d.period).end);
  assert.deepEqual(d.entries, []);
  assert.equal(d.me, null);
  assert.equal(d.total, 0);
  const noPid = await call(env, '/api/weekly');
  assert.equal(noPid.status, 200);
  assert.equal(noPid.data.me, null);
  const badPid = await call(env, '/api/weekly?pid=not-a-pid');
  assert.equal(badPid.status, 400);
  assert.equal(badPid.data.error, 'BAD_PID');
});

test('weekly: submit verifies moves on the weekly seed, ignores client score, stores one row', async () => {
  const env = makeEnv();
  const period = weekly.weeklyPeriodKey();
  const seed = weekly.weeklySeed(period);
  const { low } = pickLowHigh(seed);
  const res = await call(env, '/api/weekly/submit', {
    method: 'POST',
    body: { pid: PID_A, moves: low.moves, runId: 'weekly-run-0001', country: 'IT', ruleVersion: CONFIG.ruleVersion },
    cf: { country: 'IT' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.ok, true);
  assert.equal(res.data.period, period);
  assert.equal(res.data.seed, seed);
  assert.equal(res.data.score, low.res.score);
  assert.equal(res.data.best, low.res.score);
  assert.equal(res.data.depth, low.res.depth);
  assert.equal(res.data.rank, 1);
  assert.equal(res.data.improved, true);
  const row = env.DB.prepare('SELECT period, pid, country, score, depth, longest, run_id FROM weekly_scores WHERE pid = ?').bind(PID_A).first();
  assert.equal(row.period, period);
  assert.equal(row.country, 'IT');
  assert.equal(row.score, low.res.score);
  assert.equal(row.depth, low.res.depth);
  assert.equal(row.run_id, 'weekly-run-0001');

  // Client-sent score is never trusted: a forged score is rejected.
  const forged = await call(env, '/api/weekly/submit', {
    method: 'POST',
    body: { pid: PID_B, moves: low.moves, runId: 'weekly-run-0002', score: low.res.score + 50 },
  });
  assert.equal(forged.status, 400);
  assert.equal(forged.data.error, 'SCORE_MISMATCH');
  assert.equal(forged.data.ok, false);
  assert.equal(typeof forged.data.message, 'string');
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM weekly_scores WHERE pid = ?').bind(PID_B).first().c, 0);
});

test('weekly: submit rejects invalid, too-long, too-fast and different-seed move lists', async () => {
  const env = makeEnv();
  const period = weekly.weeklyPeriodKey();
  const seed = weekly.weeklySeed(period);
  const invalid = await call(env, '/api/weekly/submit', { method: 'POST', body: { pid: PID_A, moves: 'zzzz' } });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.data.error, 'INVALID_MOVES');
  const tooLong = await call(env, '/api/weekly/submit', { method: 'POST', body: { pid: PID_A, moves: '2'.repeat(2049) } });
  assert.equal(tooLong.status, 400);
  assert.equal(tooLong.data.error, 'BAD_MOVES');
  const badPid = await call(env, '/api/weekly/submit', { method: 'POST', body: { pid: 'nope', moves: encodeMoves([2]) } });
  assert.equal(badPid.status, 400);
  assert.equal(badPid.data.error, 'BAD_PID');
  const badRun = await call(env, '/api/weekly/submit', { method: 'POST', body: { pid: PID_A, moves: encodeMoves([2]), runId: 'bad id!' } });
  assert.equal(badRun.status, 400);
  assert.equal(badRun.data.error, 'BAD_RUN_ID');
  const badCountry = await call(env, '/api/weekly/submit', { method: 'POST', body: { pid: PID_A, moves: encodeMoves([2]), country: 'ZZ' } });
  assert.equal(badCountry.status, 400);
  assert.equal(badCountry.data.error, 'BAD_COUNTRY');
  const big = await call(env, '/api/weekly/submit', { method: 'POST', body: { pid: PID_A, moves: encodeMoves([2]), pad: 'x'.repeat(5000) } });
  assert.equal(big.status, 413);
  assert.equal(big.data.error, 'TOO_LARGE');

  // Moves made for a different week's seed: replay against this week's seed
  // either fails as invalid or produces a different score than the claimed one.
  const otherSeed = weekly.weeklySeed('2026-12-14');
  assert.notEqual(otherSeed, seed);
  const otherSeq = validSequence(otherSeed, 14);
  let chosen = null;
  for (const p of prefixes(otherSeed, otherSeq)) {
    const cur = simulate(seed, p.moves);
    if (!cur.valid || cur.score !== p.res.score) { chosen = { p, cur }; break; }
  }
  assert.ok(chosen, 'a different period changes the replay');
  const wrongSeed = await call(env, '/api/weekly/submit', {
    method: 'POST',
    body: { pid: PID_A, moves: chosen.p.moves, score: chosen.p.res.score, runId: 'weekly-run-wrong' },
  });
  assert.equal(wrongSeed.status, 400);
  assert.ok(['INVALID_MOVES', 'SCORE_MISMATCH'].includes(wrongSeed.data.error), wrongSeed.data.error);
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM weekly_scores').first().c, 0);

  // Too-fast list: same moves with a magnet pull index far beyond the run is rejected.
  const badPulls = await call(env, '/api/weekly/submit', {
    method: 'POST',
    body: { pid: PID_A, moves: encodeMoves([2]), pulls: [{ i: 0, r: 0, c: 99 }] },
  });
  assert.equal(badPulls.status, 400);
  assert.equal(badPulls.data.error, 'BAD_PULLS');

  // Rate limits use the existing buckets and error shape.
  const window = Math.floor(Date.now() / 600000);
  await env.DB.prepare('INSERT INTO rate (pid, window, count) VALUES (?, ?, 30) ON CONFLICT(pid, window) DO UPDATE SET count = 30').bind('w:' + PID_C, window).run();
  const limited = await call(env, '/api/weekly/submit', { method: 'POST', body: { pid: PID_C, moves: encodeMoves([2]) } });
  assert.equal(limited.status, 429);
  assert.equal(limited.data.error, 'RATE_LIMITED');
  const method = await call(env, '/api/weekly', { method: 'POST', body: {} });
  assert.equal(method.status, 405);
  assert.equal(method.data.error, 'METHOD_NOT_ALLOWED');
});

test('weekly: one best score per player per period, ties keep the earlier submission', async () => {
  const env = makeEnv();
  const period = weekly.weeklyPeriodKey();
  const seed = weekly.weeklySeed(period);
  const { low, high } = pickLowHigh(seed);

  // First submission (low). Pin its submitted_at to a known earlier time.
  const first = await call(env, '/api/weekly/submit', {
    method: 'POST',
    body: { pid: PID_A, moves: low.moves, runId: 'weekly-tie-A001' },
  });
  assert.equal(first.status, 200);
  const pinned = 1700000000000;
  await env.DB.prepare('UPDATE weekly_scores SET submitted_at = ? WHERE pid = ?').bind(pinned, PID_A).run();

  // Same score again with a new run id: equal is not better, earlier row stays.
  const tie = await call(env, '/api/weekly/submit', {
    method: 'POST',
    body: { pid: PID_A, moves: low.moves, runId: 'weekly-tie-B002' },
  });
  assert.equal(tie.status, 200, JSON.stringify(tie.data));
  assert.equal(tie.data.improved, false);
  assert.equal(tie.data.best, low.res.score);
  let row = env.DB.prepare('SELECT score, moves, submitted_at, run_id FROM weekly_scores WHERE pid = ?').bind(PID_A).first();
  assert.equal(row.score, low.res.score);
  assert.equal(row.moves, low.moves);
  assert.equal(row.submitted_at, pinned, 'ties keep the earlier submission time');
  assert.equal(row.run_id, 'weekly-tie-A001');
  const rowsAfterTie = env.DB.prepare('SELECT COUNT(*) AS c FROM weekly_scores WHERE pid = ?').bind(PID_A).first().c;
  assert.equal(rowsAfterTie, 1, 'still one row per player per period');

  // Higher verified score replaces the row.
  const better = await call(env, '/api/weekly/submit', {
    method: 'POST',
    body: { pid: PID_A, moves: high.moves, runId: 'weekly-tie-C003' },
  });
  assert.equal(better.status, 200, JSON.stringify(better.data));
  assert.equal(better.data.improved, true);
  assert.equal(better.data.score, high.res.score);
  assert.equal(better.data.best, high.res.score);
  row = env.DB.prepare('SELECT score, moves, run_id FROM weekly_scores WHERE pid = ?').bind(PID_A).first();
  assert.equal(row.score, high.res.score);
  assert.equal(row.moves, high.moves);
  assert.equal(row.run_id, 'weekly-tie-C003');
  const timeAfterBetter = env.DB.prepare('SELECT submitted_at FROM weekly_scores WHERE pid = ?').bind(PID_A).first().submitted_at;
  assert.ok(timeAfterBetter > pinned);

  // A lower score afterwards does not replace the best.
  const worse = await call(env, '/api/weekly/submit', {
    method: 'POST',
    body: { pid: PID_A, moves: low.moves, runId: 'weekly-tie-D004' },
  });
  assert.equal(worse.status, 200);
  assert.equal(worse.data.improved, false);
  assert.equal(worse.data.best, high.res.score);
  row = env.DB.prepare('SELECT score, moves, submitted_at FROM weekly_scores WHERE pid = ?').bind(PID_A).first();
  assert.equal(row.score, high.res.score);
  assert.equal(row.moves, high.moves);
  assert.equal(row.submitted_at, timeAfterBetter);
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM weekly_scores WHERE pid = ?').bind(PID_A).first().c, 1);

  // Duplicate run id for the same player is idempotent; for another player it conflicts.
  const dup = await call(env, '/api/weekly/submit', {
    method: 'POST',
    body: { pid: PID_A, moves: high.moves, runId: 'weekly-tie-C003' },
  });
  assert.equal(dup.status, 200);
  assert.equal(dup.data.duplicate, true);
  assert.equal(dup.data.best, high.res.score);
  const conflict = await call(env, '/api/weekly/submit', {
    method: 'POST',
    body: { pid: PID_B, moves: high.moves, runId: 'weekly-tie-C003' },
  });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.data.error, 'RUN_ID_CONFLICT');
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM weekly_scores').first().c, 1);
});

test('weekly: GET returns top entries (max 50), period, seed, server time and caller own rank/best', async () => {
  const env = makeEnv();
  const period = weekly.weeklyPeriodKey();
  await call(env, '/api/weekly'); // creates schema
  const ins = env.DB.prepare(
    'INSERT INTO weekly_scores (period, pid, country, moves, pulls, score, depth, longest, submitted_at, updated_at, run_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  // 55 players: player n has score 6000 - n*10, earlier submission wins ties.
  for (let n = 1; n <= 55; n++) {
    await ins.bind(period, pidN(n), n % 2 ? 'IT' : 'FR', '2', '[]', 6000 - n * 10, n * 5, 1, 1000 + n, 1000 + n, 'weekly-rank-' + n).run();
  }
  // A tie: player 56 has the same score as player 1 but submitted later, so ranks after.
  await ins.bind(period, pidN(56), 'IT', '2', '[]', 5990, 5, 1, 5000, 5000, 'weekly-rank-56').run();
  const res = await call(env, '/api/weekly?pid=' + pidN(55));
  assert.equal(res.status, 200);
  const d = res.data;
  assert.equal(d.ok, true);
  assert.equal(d.period, period);
  assert.equal(d.seed, weekly.weeklySeed(period));
  assert.equal(typeof d.serverTime, 'number');
  assert.equal(d.total, 56);
  assert.equal(d.entries.length, 50, 'top entries are bounded to 50');
  assert.equal(d.entries[0].rank, 1);
  assert.equal(d.entries[0].pid, pidN(1));
  assert.equal(d.entries[0].score, 5990);
  assert.equal(d.entries[0].country, 'IT');
  assert.equal(d.entries[0].depth, 5);
  assert.equal(d.entries[1].pid, pidN(56), 'tie rank 2 goes to the later submission');
  assert.equal(d.entries[1].score, 5990);
  assert.equal(d.entries[1].rank, 2);
  assert.equal(d.entries[2].pid, pidN(2), 'next score follows the tie');
  assert.equal(d.entries[2].rank, 3);
  assert.equal(d.entries[49].rank, 50);
  // Own rank is computed over the whole period, even outside the top 50.
  assert.ok(d.me);
  assert.equal(d.me.pid, pidN(55));
  assert.equal(d.me.best, 6000 - 55 * 10);
  assert.equal(d.me.score, 6000 - 55 * 10);
  assert.equal(d.me.rank, 56, '54 higher players plus the 5990 tie ahead');
  // No own row for a player who has not submitted.
  const none = await call(env, '/api/weekly?pid=' + PID_A);
  assert.equal(none.status, 200);
  assert.equal(none.data.me, null);
  assert.equal(none.data.entries.length, 50);
  // Another period does not leak into this board.
  await ins.bind('2026-12-14', PID_A, 'IT', '2', '[]', 999999, 1, 1, 1, 1, 'weekly-old-001').run();
  const again = await call(env, '/api/weekly?pid=' + PID_A);
  assert.equal(again.data.me, null);
  assert.equal(again.data.entries.some((e) => e.score === 999999), false);
});

test('weekly: rewards claim once per period with stable transaction ids', () => {
  const state = { economy: economy.defaultEconomy() };
  const period = '2026-12-21';
  const first = weeklyRewards.claimWeeklyRewards(state, period, 1);
  assert.equal(first.claimed, true);
  assert.equal(economy.getCoins(state), 20 + 120);
  assert.equal(economy.getBalance(state, economy.CURRENCIES.XP), 10 + 50);
  assert.equal(economy.getCrystals(state), 1);
  const ids = economy.getHistory(state, 50).map((t) => t.id);
  assert.equal(ids.filter((id) => id === 'weekly:2026-12-21:participation').length, 1);
  assert.equal(ids.filter((id) => id === 'weekly:2026-12-21:placement').length, 1);
  const coins = economy.getCoins(state);
  const xp = economy.getBalance(state, economy.CURRENCIES.XP);
  const crystals = economy.getCrystals(state);

  // Second claim in the same period pays nothing.
  const second = weeklyRewards.claimWeeklyRewards(state, period, 1);
  assert.equal(second.claimed, false);
  assert.deepEqual(second.granted, []);
  assert.equal(economy.getCoins(state), coins);
  assert.equal(economy.getBalance(state, economy.CURRENCIES.XP), xp);
  assert.equal(economy.getCrystals(state), crystals);
  assert.equal(economy.getHistory(state, 50).filter((t) => t.id === 'weekly:2026-12-21:placement').length, 1);

  // Reload (sanitize) keeps the history, so a third claim still pays nothing.
  const reloaded = { economy: economy.sanitizeEconomy(JSON.parse(JSON.stringify(state.economy))) };
  const third = weeklyRewards.claimWeeklyRewards(reloaded, period, 1);
  assert.equal(third.claimed, false);
  assert.equal(economy.getCoins(reloaded), coins);

  // A new period pays again with its own stable ids (plus any level-up reward).
  const next = weeklyRewards.claimWeeklyRewards(state, '2026-12-28', 2);
  assert.equal(next.claimed, true);
  assert.ok(next.granted.some((g) => g.id === 'weekly:2026-12-28:participation'));
  assert.ok(next.granted.some((g) => g.id === 'weekly:2026-12-28:placement'));
  assert.ok(economy.getCoins(state) >= coins + 20 + 80);
  assert.equal(economy.getBalance(state, economy.CURRENCIES.XP), xp + 10 + 35);
  assert.equal(economy.getHistory(state, 50).filter((t) => t.id === 'weekly:2026-12-28:participation').length, 1);
  assert.equal(economy.getHistory(state, 50).filter((t) => t.id === 'weekly:2026-12-28:placement').length, 1);
});

test('weekly: placement tiers are by absolute rank, honest with few players', () => {
  // Rank 1 gets the top tier even if only one or two players submitted.
  assert.deepEqual(weekly.weeklyRewardFor(1).placement, { coins: 120, xp: 50, crystals: 1 });
  assert.deepEqual(weekly.weeklyRewardFor(2).placement, { coins: 80, xp: 35, crystals: 0 });
  assert.deepEqual(weekly.weeklyRewardFor(3).placement, { coins: 50, xp: 25, crystals: 0 });
  assert.deepEqual(weekly.weeklyRewardFor(4).placement, { coins: 30, xp: 15, crystals: 0 });
  assert.deepEqual(weekly.weeklyRewardFor(10).placement, { coins: 30, xp: 15, crystals: 0 });
  assert.equal(weekly.weeklyRewardFor(11).placement, null);
  assert.equal(weekly.weeklyRewardFor(null).placement, null);
  assert.deepEqual(weekly.weeklyRewardFor(11).participation, { coins: 20, xp: 10 });
  // A two-player week: second place still gets its placement reward.
  const second = { economy: economy.defaultEconomy() };
  const res = weeklyRewards.claimWeeklyRewards(second, '2026-12-28', 2);
  assert.equal(res.claimed, true);
  assert.equal(economy.getCoins(second), 20 + 80);
  assert.equal(economy.getBalance(second, economy.CURRENCIES.XP), 10 + 35);
  assert.equal(economy.getCrystals(second), 0);
  // Rank 11+ gets participation only.
  const low = { economy: economy.defaultEconomy() };
  weeklyRewards.claimWeeklyRewards(low, '2026-12-28', 11);
  assert.equal(economy.getCoins(low), 20);
  assert.equal(economy.getBalance(low, economy.CURRENCIES.XP), 10);
  assert.equal(economy.hasTransaction(low, 'weekly:2026-12-28:placement'), false);
});

test('weekly: store sanitizes the local weekly result and Competition nav shows all four tabs', () => {
  const raw = { weekly: { period: '2026-12-21', best: 321, depth: 140, longest: 6, rank: 2, junk: 'x' } };
  const clean = store.migrate(raw);
  assert.deepEqual(clean.weekly, { period: '2026-12-21', best: 321, depth: 140, longest: 6, rank: 2 });
  const bad = store.migrate({ weekly: { period: 'not-a-date', best: 10 } });
  assert.equal(bad.weekly, null);
  const old = store.migrate({ ore: 5 });
  assert.equal(old.weekly, null);
  assert.equal(old.saveVersion, 2);

  const items = missionView.navItems();
  assert.equal(items.length, 4);
  assert.deepEqual(items.map((i) => i.id), ['home', 'workshop', 'collection', 'competition']);
  const nav = missionView.navHtml('competition');
  assert.ok(nav.includes('data-nav="competition"'));
  assert.ok(nav.includes('is-active" data-nav="competition"'));
  assert.ok(nav.includes('Competition</span>'));
});

test('weekly: Competition view renders Daily board, local Chase board, weekly states and offline lines', () => {
  const base = {
    tab: 'daily',
    coins: 150,
    crystals: 2,
    country: 'IT',
    pid: PID_A,
    winsNote: 'Wins = multiplayer games won today',
    daily: {
      status: 'ready',
      date: '2026-12-27',
      countries: [{ c: 'IT', n: 3, avg: 120 }, { c: 'FR', n: 2, avg: 90 }],
      winsByCountry: { IT: 1 },
      totalPlayers: 5,
      localBest: 0,
    },
    chase: { bestScore: 0, bestDepth: 0 },
    weekly: { status: 'idle', period: '2026-12-21', seed: 'vein1|weekly|2026-12-21', remainingMs: 3600000, local: { period: '2026-12-21', best: 0, depth: 0, longest: 0, rank: null } },
  };
  const dailyHtml = competitionView.competitionHtml(base);
  assert.ok(dailyHtml.includes('COMPETITION'));
  assert.ok(dailyHtml.includes('id="competitionBack"'));
  assert.ok(dailyHtml.includes('data-comp-tab="daily"'));
  assert.ok(dailyHtml.includes('data-comp-tab="weekly"'));
  assert.ok(dailyHtml.includes('Wins = multiplayer games won today'));
  assert.ok(dailyHtml.includes('>IT<') && dailyHtml.includes('>FR<'));
  assert.ok(dailyHtml.includes('cmpRow is-me'), 'own country row is highlighted');
  assert.equal((dailyHtml.match(/cmpRow is-me/g) || []).length, 1, 'only own Daily row is highlighted');
  assert.ok(dailyHtml.includes('No Chase score on this device yet'), 'honest empty Chase board');
  assert.ok(dailyHtml.includes('id="cmpCoins"'));

  // Filled local Chase board: same presentation (rank, name, score) and own row highlighted.
  const chaseHtml = competitionView.competitionHtml({ ...base, chase: { bestScore: 420, bestDepth: 150 } });
  assert.ok(chaseHtml.includes('<span class="cmpPos">1</span>'));
  assert.ok(chaseHtml.includes('You · IT'));
  assert.ok(chaseHtml.includes('150 m'));
  assert.ok(chaseHtml.includes('<span class="cmpNum">420</span>'));
  assert.ok(chaseHtml.includes('cmpRow is-me'));
  assert.equal(chaseHtml.includes('No Chase score on this device yet'), false);

  // Daily offline: own local result and a plain can't-reach line, no invented rows.
  const offDaily = competitionView.competitionHtml({
    ...base,
    daily: { status: 'offline', date: '2026-12-27', countries: [], winsByCountry: {}, totalPlayers: 0, localBest: 250 },
  });
  assert.ok(offDaily.includes("Can't reach the board now."));
  assert.ok(offDaily.includes('<span class="cmpNum">250</span>'));
  assert.ok(offDaily.includes('You · IT'));
  const offDailyEmpty = competitionView.competitionHtml({
    ...base,
    daily: { status: 'offline', date: '2026-12-27', countries: [], winsByCountry: {}, totalPlayers: 0, localBest: 0 },
  });
  assert.ok(offDailyEmpty.includes("Can't reach the board now."));
  assert.ok(offDailyEmpty.includes('No local score today yet'));
  assert.equal(/cmpRow is-me/.test(offDailyEmpty), false);

  // Weekly ready and empty: seed, period, countdown, Play this week button, honest empty state.
  const weeklyEmpty = competitionView.competitionHtml({
    ...base,
    tab: 'weekly',
    weekly: { status: 'ready', period: '2026-12-21', seed: 'vein1|weekly|2026-12-21', remainingMs: 86400000 + 3723000, entries: [], me: null, total: 0, local: { period: '2026-12-21', best: 0, depth: 0, longest: 0, rank: null } },
  });
  assert.ok(weeklyEmpty.includes('Period 2026-12-21'));
  assert.ok(weeklyEmpty.includes('seed vein1|weekly|2026-12-21'));
  assert.ok(weeklyEmpty.includes('data-comp-countdown>1d 01:02:03<'));
  assert.ok(weeklyEmpty.includes('Play this week'));
  assert.ok(weeklyEmpty.includes('data-comp-action="play-weekly"'));
  assert.ok(weeklyEmpty.includes('No verified scores this week yet'));

  // Weekly ready with entries and own row.
  const weeklyFilled = competitionView.competitionHtml({
    ...base,
    tab: 'weekly',
    weekly: {
      status: 'ready',
      period: '2026-12-21',
      seed: 'vein1|weekly|2026-12-21',
      remainingMs: 65000,
      total: 2,
      entries: [
        { rank: 1, pid: PID_B, country: 'FR', score: 500, depth: 125, longest: 4 },
        { rank: 2, pid: PID_A, country: 'IT', score: 300, depth: 100, longest: 3 },
      ],
      me: { rank: 2, pid: PID_A, country: 'IT', score: 300, best: 300, depth: 100, longest: 3 },
      local: { period: '2026-12-21', best: 300, depth: 100, longest: 3, rank: 2 },
    },
  });
  assert.ok(weeklyFilled.includes('Play again this week'));
  assert.ok(weeklyFilled.includes('2 submitted'));
  assert.ok(weeklyFilled.includes('cmpRow is-me'));
  assert.equal((weeklyFilled.match(/cmpRow is-me/g) || []).length, 1);
  assert.ok(weeklyFilled.includes('<span class="cmpNum">500</span>'));
  assert.ok(weeklyFilled.includes('<span class="cmpNum">300</span>'));
  assert.ok(weeklyFilled.includes('FR'));
  assert.ok(weeklyFilled.includes('You · IT'));
  assert.ok(weeklyFilled.includes('data-comp-countdown>00:01:05<'));

  // Own row outside the top 50 is still shown.
  const outside = competitionView.competitionHtml({
    ...base,
    tab: 'weekly',
    weekly: {
      status: 'ready', period: '2026-12-21', seed: 'vein1|weekly|2026-12-21', remainingMs: 1000, total: 51,
      entries: [{ rank: 1, pid: PID_B, country: 'FR', score: 500, depth: 125, longest: 4 }],
      me: { rank: 51, pid: PID_A, country: 'IT', score: 10, best: 10, depth: 10, longest: 1 },
      local: { period: '2026-12-21', best: 10, depth: 10, longest: 1, rank: 51 },
    },
  });
  assert.equal((outside.match(/cmpRow is-me/g) || []).length, 1);
  assert.ok(outside.includes('<span class="cmpPos">51</span>'));

  // Weekly offline: local own result and can't-reach line.
  const weeklyOff = competitionView.competitionHtml({
    ...base,
    tab: 'weekly',
    weekly: { status: 'offline', period: '2026-12-21', seed: 'vein1|weekly|2026-12-21', remainingMs: 1000, entries: [], me: null, total: 0, local: { period: '2026-12-21', best: 333, depth: 90, longest: 2, rank: null } },
  });
  assert.ok(weeklyOff.includes("Can't reach the board now."));
  assert.ok(weeklyOff.includes('<span class="cmpNum">333</span>'));
  assert.ok(weeklyOff.includes('You · IT'));
  assert.ok(weeklyOff.includes('Play again this week'));
  const weeklyOffEmpty = competitionView.competitionHtml({
    ...base,
    tab: 'weekly',
    weekly: { status: 'offline', period: '2026-12-21', seed: 'vein1|weekly|2026-12-21', remainingMs: 1000, entries: [], me: null, total: 0, local: { period: '2026-12-14', best: 333, depth: 90, longest: 2, rank: null } },
  });
  assert.ok(weeklyOffEmpty.includes("Can't reach the board now."));
  assert.ok(weeklyOffEmpty.includes('No weekly score saved yet'));
  assert.ok(weeklyOffEmpty.includes('Play this week'));

  // Countdown formatting.
  assert.equal(competitionView.countdownText(0), 'Week ended');
  assert.equal(competitionView.countdownText(-5), 'Week ended');
  assert.equal(competitionView.countdownText(65000), '00:01:05');
  assert.equal(competitionView.countdownText(2 * 86400000 + 3661000), '2d 01:01:01');
});
