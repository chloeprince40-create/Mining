import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/worker.js';
import { CONFIG } from '../src/engine/config.js';
import { dailySalt, dailySeed } from '../src/engine/daily.js';
import { encodeMoves, simulate } from '../src/engine/engine.js';

// Minimal D1 adapter backed by node:sqlite (same SQLite dialect).
class D1Statement {
  constructor(db, sql, params = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }
  bind(...args) {
    return new D1Statement(this.db, this.sql, args);
  }
  first() {
    const row = this.db.prepare(this.sql).get(...this.params);
    return row === undefined ? null : row;
  }
  all() {
    return { results: this.db.prepare(this.sql).all(...this.params), success: true, meta: {} };
  }
  run() {
    const info = this.db.prepare(this.sql).run(...this.params);
    const changes = Number(info.changes);
    return { success: true, meta: { changes, last_row_id: Number(info.lastInsertRowid) }, changes };
  }
}

class FakeD1 {
  constructor() {
    this.raw = new DatabaseSync(':memory:');
  }
  prepare(sql) {
    return new D1Statement(this.raw, sql);
  }
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

const PID_A = '11111111-1111-4111-8111-111111111111';
const PID_B = '22222222-2222-4222-8222-222222222222';
const PID_C = '33333333-3333-4333-8333-333333333333';
const PID_D = '44444444-4444-4444-8444-444444444444';

function req(path, { method = 'GET', body = null, headers = {}, cf = null } = {}) {
  const h = new Headers(headers);
  return {
    url: 'https://vein.test' + path,
    method,
    headers: h,
    cf,
    text: async () => (body == null ? '' : typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

async function call(env, path, opts) {
  const res = await worker.fetch(req(path, opts), env, {});
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

function makeEnv() {
  return { DB: new FakeD1(), ENABLE_MP: '0' };
}

function scoreBody(date, pid, moves, extra = {}) {
  return { date, pid, salt: dailySalt(date), moves, ruleVersion: CONFIG.ruleVersion, ...extra };
}

test('health and config endpoints', async () => {
  const env = makeEnv();
  const health = await call(env, '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.db, true);
  assert.equal(health.data.ruleVersion, CONFIG.ruleVersion);

  const cfg = await call(env, '/api/config');
  assert.equal(cfg.status, 200);
  assert.equal(cfg.data.ruleVersion, CONFIG.ruleVersion);
  assert.equal(cfg.data.maxAttempts, CONFIG.maxAttempts);
  assert.equal(cfg.data.features.mp, false);
  assert.equal('launchDate' in cfg.data, true);
});

test('score submit verifies moves server-side and returns social summary', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const moves = encodeMoves([0, 0]);
  const expected = simulate(dailySeed(date, dailySalt(date)), moves);
  const res = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, moves), cf: { country: 'ES' } });
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.equal(res.data.score, expected.score);
  assert.equal(res.data.depth, expected.depth);
  assert.equal(res.data.attemptsUsed, 1);
  assert.equal(res.data.playersToday, 1);
  assert.equal(res.data.percentile, 100);
  assert.equal(res.data.globalRank, 1);
});

test('invalid moves and bad payloads are rejected', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const bad = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, 'not-a-pid', encodeMoves([0])) });
  assert.equal(bad.status, 400);
  assert.equal(bad.data.error, 'BAD_PID');
  const badDate = await call(env, '/api/score', { method: 'POST', body: scoreBody('2020-01-01', PID_A, encodeMoves([0])) });
  assert.equal(badDate.status, 400);
  assert.equal(badDate.data.error, 'BEFORE_LAUNCH');
  const badMove = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, 'garbage') });
  assert.equal(badMove.status, 400);
  assert.equal(badMove.data.error, 'INVALID_MOVES');
});

test('duplicate moves are idempotent and do not consume an attempt', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const body = scoreBody(date, PID_A, encodeMoves([0, 0]), { country: 'US' });
  const first = await call(env, '/api/score', { method: 'POST', body });
  assert.equal(first.status, 200);
  const again = await call(env, '/api/score', { method: 'POST', body });
  assert.equal(again.status, 200);
  assert.equal(again.data.duplicate, true);
  assert.equal(again.data.attemptsUsed, 1);
  const rows = env.DB.prepare('SELECT COUNT(*) AS c FROM scores WHERE pid = ?').bind(PID_A).first();
  assert.equal(rows.c, 1);
});

test('max attempts enforced', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const seqs = [[0], [1], [0, 0], [1, 1]];
  for (let i = 0; i < CONFIG.maxAttempts; i++) {
    const r = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, encodeMoves(seqs[i])) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
  }
  const over = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, encodeMoves(seqs[CONFIG.maxAttempts])) });
  assert.equal(over.status, 409);
  assert.equal(over.data.error, 'NO_ATTEMPTS');
});

test('stale client version is accepted and salt mismatch still returns a refreshable 409', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const moves = encodeMoves([0, 0]);
  const oldVer = await call(env, '/api/score', { method: 'POST', body: { date, pid: PID_A, moves, ruleVersion: CONFIG.ruleVersion - 1 } });
  assert.equal(oldVer.status, 200);
  assert.equal(oldVer.data.ok, true);

  const badSalt = await call(env, '/api/score', { method: 'POST', body: { date, pid: PID_A, moves, salt: 99, ruleVersion: CONFIG.ruleVersion } });
  assert.equal(badSalt.status, 409);
  assert.equal(badSalt.data.error, 'STALE_SALT');
  assert.equal(badSalt.data.salt, dailySalt(date));
});

test('country comes from edge when present, else validated client value', async () => {
  const env = makeEnv();
  const date = todayUtc();
  await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, encodeMoves([0]), { country: 'US' }), cf: { country: 'ES' } });
  await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_B, encodeMoves([1]), { country: 'IT' }) });
  const badCountry = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_C, encodeMoves([0]), { country: 'NOTACOUNTRY' }) });
  assert.equal(badCountry.status, 400);
  assert.equal(badCountry.data.error, 'BAD_COUNTRY');
  const a = env.DB.prepare('SELECT country FROM scores WHERE pid = ?').bind(PID_A).first();
  const b = env.DB.prepare('SELECT country FROM scores WHERE pid = ?').bind(PID_B).first();
  const c = env.DB.prepare('SELECT country FROM scores WHERE pid = ?').bind(PID_C).first();
  assert.equal(a.country, 'ES');
  assert.equal(b.country, 'IT');
  assert.equal(c, null);

  const geo = await call(env, '/api/country', { headers: { 'x-vercel-ip-country': 'FR' } });
  assert.equal(geo.data.country, 'FR');
  assert.equal(geo.data.source, 'edge');
});

test('country totals are recomputed exactly: best per player, zero scores, retries, ties', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const moves = encodeMoves([0, 0]);
  // Real submission initializes schema and creates first US player.
  const first = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, moves), cf: { country: 'US' } });
  assert.equal(first.status, 200);

  // Seed historical rows: A has a 0 first attempt then 400; B has 100; C has 100 (tie with B).
  const ins = env.DB.prepare('INSERT INTO scores (date, pid, att, salt, country, moves, score, depth, longest, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  await ins.bind(date, PID_A, 2, 0, 'US', encodeMoves([1]), 400, 10, 2, Date.now()).run();
  await ins.bind(date, PID_B, 1, 0, 'US', encodeMoves([0]), 100, 5, 1, Date.now()).run();
  await ins.bind(date, PID_C, 1, 0, 'US', encodeMoves([1, 0]), 100, 5, 1, Date.now()).run();

  // A new player D submits; this triggers recompute.
  const d = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_D, encodeMoves([2, 2])), cf: { country: 'US' } });
  assert.equal(d.status, 200);
  const row = env.DB.prepare("SELECT n, sum FROM country_totals WHERE date = ? AND country = 'US'").bind(date).first();
  // Best per player: A 400, B 100, C 100, D d.data.score
  assert.equal(row.n, 4);
  assert.equal(row.sum, 400 + 100 + 100 + d.data.score);

  // Percentile/rank for D: if D's score is lowest, rank 4 and percentile 0.
  assert.equal(d.data.playersToday, 4);
  assert.equal(d.data.globalRank, 4);
  assert.equal(d.data.percentile, 0);
  assert.equal(d.data.globalAvg, Math.round((400 + 100 + 100 + d.data.score) / 4));

  // daily endpoint reflects recomputed totals immediately (no 60s stale cache).
  const daily = await call(env, '/api/daily?date=' + date);
  assert.equal(daily.status, 200);
  assert.equal(daily.data.global.n, 4);
  const us = daily.data.countries.find((c) => c.c === 'US');
  assert.equal(us.n, 4);
  assert.equal(us.avg, (400 + 100 + 100 + d.data.score) / 4);
});

test('event analytics endpoint validates, stores and is rate-friendly', async () => {
  const env = makeEnv();
  const ok = await call(env, '/api/event', {
    method: 'POST',
    headers: { 'x-vercel-ip-country': 'BR' },
    body: { pid: PID_A, events: [
      { name: 'app_open', props: { v: 1 } },
      { name: 'run_start', props: { mode: 'daily' } },
    ] },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.accepted, 2);
  const rows = env.DB.prepare('SELECT name, country, pid FROM events ORDER BY id ASC').all();
  assert.equal(rows.results.length, 2);
  assert.equal(rows.results[0].name, 'app_open');
  assert.equal(rows.results[0].country, 'BR');
  assert.equal(rows.results[0].pid, PID_A);

  const empty = await call(env, '/api/event', { method: 'POST', body: { events: [] } });
  assert.equal(empty.status, 400);
  const bad = await call(env, '/api/event', { method: 'POST', body: { events: [{ name: 'BAD', props: {} }] } });
  assert.equal(bad.status, 400);
  const badName = await call(env, '/api/event', { method: 'POST', body: { events: [{ name: 'Bad Name!', props: {} }] } });
  assert.equal(badName.status, 400);
  assert.equal(badName.data.error, 'BAD_EVENTS');
});

test('multiplayer endpoints are disabled by default', async () => {
  const env = makeEnv();
  const join = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_A } });
  assert.equal(join.status, 503);
  assert.equal(join.data.error, 'MP_DISABLED');
  const upd = await call(env, '/api/mp/update', { method: 'POST', body: { roomId: 'r', pid: PID_A, score: 99999 } });
  assert.equal(upd.status, 503);
  const rank = await call(env, '/api/mp/ranking');
  assert.equal(rank.status, 200);
  assert.equal(rank.data.enabled, false);
});


test('multiplayer wrong join code returns NO_ROOM', async () => {
  const env = { DB: new FakeD1(), ENABLE_MP: '1' };
  // host creates room via code=nil: actually handleMpJoin without code creates random code and room with status waiting and player_count 1.
  // We test that joining with code that does not exist returns NO_ROOM 404.
  const joinRes = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_A, country: 'US', colors: {} } });
  // joinRes ok may have code; we won't rely on its code.
  const wrong = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_B, code: 'THIS_DOES_NOT_EXIST' } });
  assert.equal(wrong.status, 404);
  assert.equal(wrong.data.error, 'NO_ROOM');
  // verify correct join code from host fails if wrong code entered should not happen unless wrong code; we just test bad code.
});

test('multiplayer update records result when both players dead', async () => {
  const env = { DB: new FakeD1(), ENABLE_MP: '1' };
  // create room by host joining without code
  const create = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_A, country: 'US', colors: {} } });
  const roomId = create.data.roomId;
  // now guest tries a nonexistent code to keep it simple; instead manually insert guest member
  await env.DB.prepare('INSERT OR IGNORE INTO mp_members (room_id, pid, country, joined_at, last_seen) VALUES (?, ?, ?, ?, ?)').bind(roomId, PID_B, 'US', Date.now(), Date.now()).run();
  await env.DB.prepare('UPDATE mp_members SET country = ?, last_seen = ? WHERE room_id = ? AND pid = ?').bind('US', Date.now(), roomId, PID_B).run();
  await env.DB.prepare("UPDATE mp_rooms SET status = 'playing', player_count = 2, started_at = ? WHERE id = ?").bind(Date.now() - 10000, roomId).run();
  // update both players as dead
  await call(env, '/api/mp/update', { method: 'POST', body: { roomId, pid: PID_A, score: 423, depth: 10, chain: 0, energy: 0, alive: false, row: 0, col: 0, items: '{}' } });
  await call(env, '/api/mp/update', { method: 'POST', body: { roomId, pid: PID_B, score: 374, depth: 8, chain: 0, energy: 0, alive: false, row: 0, col: 0, items: '{}' } });
  const roomRow = env.DB.prepare('SELECT result_recorded FROM mp_rooms WHERE id = ?').bind(roomId).first();
  assert.equal(roomRow.result_recorded, 1, 'result_recorded should be 1 after both dead');
  // also verify country stats updated
  const stats = env.DB.prepare('SELECT country, score_sum, wins FROM mp_country_stats').all();
  const us = stats.results.find((r) => r.country === 'US');
  assert.ok(us, 'US should have stats');
  assert.ok(us.score_sum > 0, 'score_sum should be >0');
});
test('host join always creates a fresh room', async () => {
  const env = { DB: new FakeD1(), ENABLE_MP: '1' };
  const a = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_A, country: 'US' } });
  const b = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_B, country: 'US' } });
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.notEqual(a.data.roomId, b.data.roomId);
});

test('stale waiting room member is dropped and code dies', async () => {
  const env = { DB: new FakeD1(), ENABLE_MP: '1' };
  const create = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_A, country: 'US' } });
  const roomId = create.data.roomId;
  const code = create.data.code;
  await env.DB.prepare('UPDATE mp_members SET last_seen = ? WHERE room_id = ? AND pid = ?').bind(Date.now() - 60000, roomId, PID_A).run();
  const join = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_B, code } });
  assert.equal(join.status, 404);
  assert.equal(join.data.error, 'NO_ROOM');
  const room = env.DB.prepare('SELECT status FROM mp_rooms WHERE id = ?').bind(roomId).first();
  assert.equal(room.status, 'abandoned');
});

test('waiting room older than 60 seconds is not joinable', async () => {
  const env = { DB: new FakeD1(), ENABLE_MP: '1' };
  const create = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_A, country: 'US' } });
  const roomId = create.data.roomId;
  const code = create.data.code;
  await env.DB.prepare('UPDATE mp_rooms SET created_at = ? WHERE id = ?').bind(Date.now() - 120000, roomId).run();
  const join = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_B, code } });
  assert.equal(join.status, 404);
  assert.equal(join.data.error, 'NO_ROOM');
});

test('joining a playing room as a new player returns ROOM_STARTED', async () => {
  const env = { DB: new FakeD1(), ENABLE_MP: '1' };
  const create = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_A, country: 'US' } });
  const roomId = create.data.roomId;
  const code = create.data.code;
  await env.DB.prepare('INSERT OR IGNORE INTO mp_members (room_id, pid, country, joined_at, last_seen) VALUES (?, ?, ?, ?, ?)').bind(roomId, PID_B, 'US', Date.now(), Date.now()).run();
  await env.DB.prepare('UPDATE mp_members SET country = ?, last_seen = ? WHERE room_id = ? AND pid = ?').bind('US', Date.now(), roomId, PID_B).run();
  await env.DB.prepare("UPDATE mp_rooms SET status = 'playing', player_count = 2, started_at = ? WHERE id = ?").bind(Date.now() - 10000, roomId).run();
  const join = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_C, code } });
  assert.equal(join.status, 409);
  assert.equal(join.data.error, 'ROOM_STARTED');
});

test('an existing member can rejoin a playing room', async () => {
  const env = { DB: new FakeD1(), ENABLE_MP: '1' };
  const create = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_A, country: 'US' } });
  const roomId = create.data.roomId;
  const code = create.data.code;
  await env.DB.prepare('INSERT OR IGNORE INTO mp_members (room_id, pid, country, joined_at, last_seen) VALUES (?, ?, ?, ?, ?)').bind(roomId, PID_B, 'US', Date.now(), Date.now()).run();
  await env.DB.prepare('UPDATE mp_members SET country = ?, last_seen = ? WHERE room_id = ? AND pid = ?').bind('US', Date.now(), roomId, PID_B).run();
  await env.DB.prepare("UPDATE mp_rooms SET status = 'playing', player_count = 2, started_at = ? WHERE id = ?").bind(Date.now() - 10000, roomId).run();
  const join = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_A, code } });
  assert.equal(join.status, 200);
  assert.equal(join.data.status, 'playing');
});

test('leave marks a waiting room abandoned', async () => {
  const env = { DB: new FakeD1(), ENABLE_MP: '1' };
  const create = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_A, country: 'US' } });
  const roomId = create.data.roomId;
  const code = create.data.code;
  const leave = await call(env, '/api/mp/leave', { method: 'POST', body: { roomId, pid: PID_A, role: 'host' } });
  assert.equal(leave.status, 200);
  assert.equal(leave.data.ok, true);
  const join = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_B, code } });
  assert.equal(join.status, 404);
  assert.equal(join.data.error, 'NO_ROOM');
});

test('unhandled worker errors return JSON SERVER 503', async () => {
  const env = { DB: { prepare() { throw new Error('boom'); } }, ENABLE_MP: '1' };
  const res = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_A, country: 'US' } });
  assert.equal(res.status, 503);
  assert.equal(res.data.ok, false);
  assert.equal(res.data.error, 'SERVER');
  assert.equal(typeof res.data.message, 'string');
  assert.equal('stack' in res.data, false);
});

function assertError(res, status, code) {
  assert.equal(res.status, status, JSON.stringify(res.data));
  assert.equal(res.data.ok, false);
  assert.equal(res.data.error, code);
  assert.equal(typeof res.data.message, 'string');
  assert.equal('stack' in res.data, false);
}

function pidN(n) {
  return '55555555-5555-4555-8555-' + String(n).padStart(12, '0');
}

test('score replay accepts a matching claimed score and server replay is authoritative', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const moves = encodeMoves([0, 0, 1]);
  const expected = simulate(dailySeed(date, dailySalt(date)), moves);
  const res = await call(env, '/api/score', {
    method: 'POST',
    body: scoreBody(date, PID_A, moves, { score: expected.score, depth: expected.depth, longest: expected.longest, clientScore: expected.score }),
    cf: { country: 'ES' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.score, expected.score);
  assert.equal(res.data.depth, expected.depth);
  assert.equal(res.data.longest, expected.longest);
  const row = env.DB.prepare('SELECT score, depth, longest FROM scores WHERE pid = ?').bind(PID_A).first();
  assert.equal(row.score, expected.score);
});

test('score replay rejects a forged score, depth, longest or clientScore', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const moves = encodeMoves([0, 0]);
  const expected = simulate(dailySeed(date, dailySalt(date)), moves);
  for (const field of ['score', 'clientScore', 'depth', 'longest']) {
    const actual = field === 'clientScore' ? expected.score : expected[field];
    const forged = { [field]: actual + 1 };
    const res = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, moves, forged) });
    assertError(res, 400, 'SCORE_MISMATCH');
  }
  const rows = env.DB.prepare('SELECT COUNT(*) AS c FROM scores WHERE pid = ?').bind(PID_A).first();
  assert.equal(rows.c, 0);
});

test('score replay rejects invalid moves and wrong claimed score types', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const invalid = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, 'zzzz') });
  assertError(invalid, 400, 'INVALID_MOVES');
  const wrongType = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, encodeMoves([0]), { score: '999' }) });
  assertError(wrongType, 400, 'BAD_SCORE');
  const negative = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, encodeMoves([0]), { score: -1 }) });
  assertError(negative, 400, 'BAD_SCORE');
});

test('score replay accepts legacy clients without a run id and ignores forged fields', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const moves = encodeMoves([0, 0]);
  const expected = simulate(dailySeed(date, dailySalt(date)), moves);
  const res = await call(env, '/api/score', { method: 'POST', body: { date, pid: PID_A, moves, ruleVersion: CONFIG.ruleVersion } });
  assert.equal(res.status, 200);
  assert.equal(res.data.score, expected.score);
  assert.equal(res.data.depth, expected.depth);
});

test('duplicate run id returns the first result and counts once', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const body = scoreBody(date, PID_A, encodeMoves([0, 0]), { runId: 'run-duplicate-0001' });
  const first = await call(env, '/api/score', { method: 'POST', body, cf: { country: 'US' } });
  assert.equal(first.status, 200);
  assert.equal(first.data.duplicate, undefined);
  assert.equal(first.data.attemptsUsed, 1);
  const again = await call(env, '/api/score', { method: 'POST', body, cf: { country: 'US' } });
  assert.equal(again.status, 200);
  assert.equal(again.data.duplicate, true);
  assert.equal(again.data.score, first.data.score);
  assert.equal(again.data.depth, first.data.depth);
  assert.equal(again.data.longest, first.data.longest);
  assert.equal(again.data.attemptsUsed, 1);
  const count = env.DB.prepare('SELECT COUNT(*) AS c FROM scores WHERE pid = ?').bind(PID_A).first();
  assert.equal(count.c, 1);
  const conflict = await call(env, '/api/score', { method: 'POST', body: { ...body, pid: PID_B } });
  assertError(conflict, 409, 'RUN_ID_CONFLICT');
});

test('atomic attempt limit lets only one of two parallel submissions pass', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const seqs = [[0], [1], [0, 0], [1, 1]];
  for (let i = 0; i < CONFIG.maxAttempts - 1; i++) {
    const r = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, encodeMoves(seqs[i]), { runId: 'run-seq-' + i + '-xxxx' }) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
  }
  const makeLast = (i) => scoreBody(date, PID_A, encodeMoves(seqs[i]), { runId: 'run-par-' + i + '-xxxx' });
  const results = await Promise.all([
    call(env, '/api/score', { method: 'POST', body: makeLast(2), cf: { country: 'US' } }),
    call(env, '/api/score', { method: 'POST', body: makeLast(3), cf: { country: 'US' } }),
  ]);
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [200, 409]);
  const rejected = results.find((r) => r.status === 409);
  assert.equal(rejected.data.error, 'NO_ATTEMPTS');
  const count = env.DB.prepare('SELECT COUNT(*) AS c FROM scores WHERE date = ? AND pid = ?').bind(date, PID_A).first();
  assert.equal(count.c, CONFIG.maxAttempts);
});

test('score endpoint rejects wrong types, missing fields, oversized body, bad country, date, pid and salt', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const moves = encodeMoves([0]);
  const cases = [
    [{ ...scoreBody(date, PID_A, moves), pid: 123 }, 400, 'BAD_PID'],
    [{ date, moves }, 400, 'BAD_PID'],
    [{ ...scoreBody(date, PID_A, moves), date: 20260101 }, 400, 'BAD_DATE'],
    [scoreBody('2026-02-31', PID_A, moves), 400, 'BAD_DATE'],
    [scoreBody(date, 'not-a-pid', moves), 400, 'BAD_PID'],
    [scoreBody(date, PID_A, moves, { country: 'ZZ' }), 400, 'BAD_COUNTRY'],
    [scoreBody(date, PID_A, moves, { country: 7 }), 400, 'BAD_COUNTRY'],
    [scoreBody(date, PID_A, moves, { salt: 'x' }), 400, 'BAD_SALT'],
    [{ ...scoreBody(date, PID_A, moves), moves: 12 }, 400, 'BAD_MOVES'],
    [{ ...scoreBody(date, PID_A, moves), moves: '' }, 400, 'BAD_MOVES'],
    [scoreBody(date, PID_A, moves, { pulls: 'nope' }), 400, 'BAD_PULLS'],
    [scoreBody(date, PID_A, moves, { pulls: [{ i: 0, r: 0, c: 99 }] }), 400, 'BAD_PULLS'],
    [scoreBody(date, PID_A, moves, { runId: 'bad id!' }), 400, 'BAD_RUN_ID'],
    [scoreBody(date, PID_A, moves, { runId: 42 }), 400, 'BAD_RUN_ID'],
    [scoreBody(date, PID_A, moves, { score: 1.5 }), 400, 'BAD_SCORE'],
    [scoreBody(date, PID_A, moves, { ruleVersion: '77' }), 400, 'BAD_RULE_VERSION'],
    ['{bad json', 400, 'BAD_JSON'],
    [[1, 2], 400, 'BAD_JSON'],
  ];
  for (const [body, status, code] of cases) {
    const res = await call(env, '/api/score', { method: 'POST', body });
    assertError(res, status, code);
  }
  const big = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, moves, { pad: 'x'.repeat(5000) }) });
  assertError(big, 413, 'TOO_LARGE');
  const dailyBad = await call(env, '/api/daily?date=2026-99-99');
  assertError(dailyBad, 400, 'BAD_DATE');
  const dailyEmpty = await call(env, '/api/daily?date=');
  assertError(dailyEmpty, 400, 'BAD_DATE');
  const dailyFuture = await call(env, '/api/daily?date=2999-01-01');
  assertError(dailyFuture, 400, 'FUTURE_DATE');
});

test('event and multiplayer endpoints validate fields and reject bad input', async () => {
  const env = { DB: new FakeD1(), ENABLE_MP: '1' };
  const badEvents = [
    [{ pid: 9, events: [{ name: 'app_open' }] }, 400, 'BAD_PID'],
    [{ pid: PID_A, events: 'none' }, 400, 'BAD_EVENTS'],
    [{ pid: PID_A, events: [{ name: 'BAD' }] }, 400, 'BAD_EVENTS'],
    [{ pid: PID_A, events: [{ name: 'app_open', props: [] }] }, 400, 'BAD_EVENT_PROPS'],
  ];
  for (const [body, status, code] of badEvents) {
    const res = await call(env, '/api/event', { method: 'POST', body });
    assertError(res, status, code);
  }
  const bigEvent = await call(env, '/api/event', { method: 'POST', body: { pid: PID_A, events: [{ name: 'app_open', props: { x: 'y'.repeat(17000) } }] } });
  assertError(bigEvent, 413, 'TOO_LARGE');
  for (const [body, status, code] of [
    [{ pid: 'nope' }, 400, 'BAD_PID'],
    [{ pid: PID_A, country: 'XX' }, 400, 'BAD_COUNTRY'],
    [{ pid: PID_A, code: 12 }, 400, 'BAD_CODE'],
    [{ pid: PID_A, colors: [] }, 400, 'BAD_COLORS'],
  ]) {
    const res = await call(env, '/api/mp/join', { method: 'POST', body });
    assertError(res, status, code);
  }
  const bigJoin = await call(env, '/api/mp/join', { method: 'POST', body: { pid: PID_A, pad: 'x'.repeat(2500) } });
  assertError(bigJoin, 413, 'TOO_LARGE');
  const roomMissing = await call(env, '/api/mp/room?roomId=r1');
  assertError(roomMissing, 400, 'BAD_PARAMS');
  const roomPid = await call(env, '/api/mp/room?roomId=r1&pid=bad');
  assertError(roomPid, 400, 'BAD_PID');
  for (const [body, status, code] of [
    [{ pid: 'bad', roomId: 'r1' }, 400, 'BAD_PID'],
    [{ pid: PID_A }, 400, 'BAD_PARAMS'],
    [{ pid: PID_A, roomId: 'r1', score: 'many' }, 400, 'BAD_PARAMS'],
    [{ pid: PID_A, roomId: 'r1', alive: 'yes' }, 400, 'BAD_PARAMS'],
    [{ pid: PID_A, roomId: 'r1', items: [] }, 400, 'BAD_ITEMS'],
  ]) {
    const res = await call(env, '/api/mp/update', { method: 'POST', body });
    assertError(res, status, code);
  }
  for (const [body, status, code] of [
    [{ pid: 'bad', roomId: 'r1' }, 400, 'BAD_PID'],
    [{ pid: PID_A }, 400, 'BAD_PARAMS'],
    [{ pid: PID_A, roomId: 'r1', role: 'boss' }, 400, 'BAD_PARAMS'],
  ]) {
    const res = await call(env, '/api/mp/leave', { method: 'POST', body });
    assertError(res, status, code);
  }
  const method = await call(env, '/api/score', { method: 'GET' });
  assertError(method, 405, 'METHOD_NOT_ALLOWED');
});

test('network and country rate limits block rotated player ids at database level', async () => {
  const env = makeEnv();
  const date = todayUtc();
  await call(env, '/api/daily?date=' + date);
  const window = Math.floor(Date.now() / 600000);
  const hash = createHash('sha256').update('vein-rate|' + window + '|42.1.2.3').digest('hex').slice(0, 32);
  await env.DB.prepare('INSERT INTO rate (pid, window, count) VALUES (?, ?, 120)').bind('n:' + hash, window).run();
  const blocked = await call(env, '/api/score', {
    method: 'POST',
    headers: { 'cf-connecting-ip': '42.1.2.3' },
    body: scoreBody(date, PID_A, encodeMoves([0])),
  });
  assertError(blocked, 429, 'RATE_LIMITED');
  // The network itself is not stored, and a different network is still allowed.
  const rateRows = env.DB.prepare('SELECT pid FROM rate').all().results;
  assert.equal(JSON.stringify(rateRows).includes('42.1.2.3'), false);
  const other = await call(env, '/api/score', {
    method: 'POST',
    headers: { 'cf-connecting-ip': '43.1.2.3' },
    body: scoreBody(date, PID_B, encodeMoves([0])),
  });
  assert.equal(other.status, 200);
  // Country bucket blocks rotated networks and pid ids.
  await env.DB.prepare('INSERT INTO rate (pid, window, count) VALUES (?, ?, 2000) ON CONFLICT(pid, window) DO UPDATE SET count = 2000').bind('c:ES', window).run();
  const blockedCountry = await call(env, '/api/score', {
    method: 'POST',
    headers: { 'cf-connecting-ip': '44.1.2.3' },
    body: scoreBody(date, PID_C, encodeMoves([0])),
    cf: { country: 'ES' },
  });
  assertError(blockedCountry, 429, 'RATE_LIMITED');
});

test('ranking math uses one query per read, keeps best run per player, and shares ties', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const moves = encodeMoves([0, 0]);
  const first = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, moves, { runId: 'run-rank-0001' }), cf: { country: 'US' } });
  assert.equal(first.status, 200);
  const S = first.data.score;
  const ins = env.DB.prepare('INSERT INTO scores (date, pid, att, salt, country, moves, score, depth, longest, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  await ins.bind(date, PID_A, 2, 0, 'US', encodeMoves([1]), 0, 0, 0, Date.now()).run();
  await ins.bind(date, PID_B, 1, 0, 'US', encodeMoves([0]), S, 1, 1, Date.now()).run();
  await ins.bind(date, PID_C, 1, 0, 'US', encodeMoves([0]), S + 100, 2, 1, Date.now()).run();
  const low = S > 0 ? S - 1 : 0;
  await ins.bind(date, PID_D, 1, 0, 'US', encodeMoves([0]), low, 0, 0, Date.now()).run();

  let scoreQueries = 0;
  const origPrepare = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql) => {
    if (/GROUP BY country, pid/.test(sql)) scoreQueries++;
    return origPrepare(sql);
  };
  const daily = await call(env, '/api/daily?date=' + date);
  assert.equal(daily.status, 200);
  assert.equal(scoreQueries, 1, 'daily ranking read must run one query');
  const us = daily.data.countries.find((c) => c.c === 'US');
  assert.equal(us.n, 4, 'A has two runs but counts once');
  assert.equal(us.avg, (S + S + S + 100 + low) / 4);

  const freshEnv = makeEnv();
  await call(freshEnv, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, moves, { runId: 'run-rank-0002' }), cf: { country: 'US' } });
  const ins2 = freshEnv.DB.prepare('INSERT INTO scores (date, pid, att, salt, country, moves, score, depth, longest, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  // Global ties: two players at S, one higher, one lower. Best run only.
  await ins2.bind(date, PID_A, 2, 0, 'US', '1', 0, 0, 0, Date.now()).run();
  await ins2.bind(date, PID_B, 1, 0, 'US', '0', S, 1, 1, Date.now()).run();
  await ins2.bind(date, PID_C, 1, 0, 'US', '0', S + 100, 2, 1, Date.now()).run();
  await ins2.bind(date, PID_D, 1, 0, 'US', '0', low, 0, 0, Date.now()).run();
  const second = await call(freshEnv, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, moves, { runId: 'run-rank-0002' }), cf: { country: 'US' } });
  // duplicate run id returns first result, not a new attempt
  assert.equal(second.data.duplicate, true);
  const summary = await call(freshEnv, '/api/score', { method: 'POST', body: scoreBody(date, pidN(1), encodeMoves([1]), { runId: 'run-rank-0004' }) });
  const X = summary.data.score;
  const all = freshEnv.DB.prepare('SELECT pid, MAX(score) AS best FROM scores WHERE date = ? GROUP BY pid').bind(date).all().results;
  const mine = all.find((r) => r.pid === pidN(1)).best;
  const better = all.filter((r) => r.best > mine).length;
  assert.equal(summary.data.globalRank, better + 1);
});

test('ranking query with ties shares global and country ranks', async () => {
  const env = makeEnv();
  const date = todayUtc();
  // Create the schema, then seed two countries with an identical best score and one lower country.
  const init = await call(env, '/api/event', { method: 'POST', body: { pid: PID_A, events: [{ name: 'app_open' }] } });
  assert.equal(init.status, 200);
  const ins = env.DB.prepare('INSERT INTO scores (date, pid, att, salt, country, moves, score, depth, longest, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const pid of [PID_A, pidN(2), pidN(3), pidN(4), pidN(5)]) await ins.bind(date, pid, 1, 0, 'US', '0', 100, 1, 1, Date.now()).run();
  for (const pid of [PID_B, pidN(12), pidN(13), pidN(14), pidN(15)]) await ins.bind(date, pid, 1, 0, 'FR', '0', 100, 1, 1, Date.now()).run();
  for (const pid of [pidN(21), pidN(22), pidN(23), pidN(24), pidN(25)]) await ins.bind(date, pid, 1, 0, 'DE', '0', 50, 1, 1, Date.now()).run();

  const moveStr = encodeMoves([0, 0]);
  const expected = simulate(dailySeed(date, dailySalt(date)), moveStr);
  assert.equal(expected.score, 0, 'two moves on the empty top row score 0');

  // A US player whose best is tied at 100 shares rank 1 globally and by country.
  const us = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, moveStr, { runId: 'run-tie-us-0001' }), cf: { country: 'US' } });
  assert.equal(us.status, 200, JSON.stringify(us.data));
  assert.equal(us.data.best, 100, 'best run per player is kept');
  assert.equal(us.data.globalRank, 1, 'ties share the same global rank');
  assert.equal(us.data.playersToday, 15);
  assert.equal(us.data.percentile, 36, 'only the five lower players count as below');
  assert.equal(us.data.globalAvg, Math.round((500 + 500 + 250) / 15));
  assert.equal(us.data.countryRank, 1, 'US and FR are tied on the shrunk average');

  // The FR player also gets country rank 1 for the same tie.
  const fr = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_B, moveStr, { runId: 'run-tie-fr-0001' }), cf: { country: 'FR' } });
  assert.equal(fr.status, 200, JSON.stringify(fr.data));
  assert.equal(fr.data.globalRank, 1);
  assert.equal(fr.data.countryRank, 1);

  // A country below minPlayers has no country rank, and a new low player ranks last.
  const ca = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_C, moveStr, { runId: 'run-tie-ca-0001' }), cf: { country: 'CA' } });
  assert.equal(ca.status, 200, JSON.stringify(ca.data));
  assert.equal(ca.data.countryRank, null);
  assert.equal(ca.data.playersToday, 16);
  assert.equal(ca.data.globalRank, 16, '15 players are ahead of a score of 0');
  assert.equal(ca.data.percentile, 0);
});

test('daily ranking sorts ties by average, then players, then country code', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const init = await call(env, '/api/event', { method: 'POST', body: { pid: PID_A, events: [{ name: 'app_open' }] } });
  assert.equal(init.status, 200);
  const ins = env.DB.prepare('INSERT INTO scores (date, pid, att, salt, country, moves, score, depth, longest, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (let i = 1; i <= 5; i++) await ins.bind(date, pidN(10 + i), 1, 0, 'US', '0', 100, 1, 1, Date.now()).run();
  for (let i = 1; i <= 5; i++) await ins.bind(date, pidN(20 + i), 1, 0, 'FR', '0', 100, 1, 1, Date.now()).run();
  await ins.bind(date, pidN(30), 1, 0, 'CA', '0', 100, 1, 1, Date.now()).run();
  const daily = await call(env, '/api/daily?date=' + date);
  assert.equal(daily.status, 200);
  assert.deepEqual(daily.data.countries.map((c) => c.c), ['FR', 'US', 'CA']);
  assert.equal(daily.data.countries[0].avg, 100);
  assert.equal(daily.data.countries[2].n, 1);
});

test('housekeeping deletes old daily, rate, event and monitoring rows and is idempotent', async () => {
  const env = makeEnv();
  const date = todayUtc();
  await call(env, '/api/daily?date=' + date);
  const oldDate = '2020-01-01';
  const now = Date.now();
  const ins = env.DB.prepare('INSERT INTO scores (date, pid, att, salt, country, moves, score, depth, longest, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  await ins.bind(oldDate, PID_A, 1, 0, 'US', '0', 10, 1, 1, now).run();
  await ins.bind(date, PID_A, 1, 0, 'US', '0', 10, 1, 1, now).run();
  await env.DB.prepare('INSERT INTO country_totals (date, country, n, sum) VALUES (?, ?, 1, 10)').bind(oldDate, 'US').run();
  await env.DB.prepare('INSERT INTO country_totals (date, country, n, sum) VALUES (?, ?, 1, 10)').bind(date, 'US').run();
  await env.DB.prepare('INSERT INTO rate (pid, window, count) VALUES (?, ?, 1)').bind('old', Math.floor(now / 600000) - 20).run();
  await env.DB.prepare('INSERT INTO rate (pid, window, count) VALUES (?, ?, 1)').bind('new', Math.floor(now / 600000)).run();
  await env.DB.prepare('INSERT INTO events (ts, day, pid, name, props, country) VALUES (?, ?, ?, ?, ?, ?)').bind(now, '2020-01-01', PID_A, 'app_open', null, 'US').run();
  await env.DB.prepare('INSERT INTO events (ts, day, pid, name, props, country) VALUES (?, ?, ?, ?, ?, ?)').bind(now, date, PID_A, 'app_open', null, 'US').run();
  await env.DB.prepare('INSERT INTO monitoring (day, kind, code, count, last_ts) VALUES (?, ?, ?, 1, ?)').bind('2020-01-01', 'score_fail', 'X', now).run();
  await env.DB.prepare('INSERT INTO monitoring (day, kind, code, count, last_ts) VALUES (?, ?, ?, 1, ?)').bind(date, 'score_fail', 'Y', now).run();
  await worker.scheduled({}, env, {});
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM scores WHERE date = ?').bind(oldDate).first().c, 0);
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM scores WHERE date = ?').bind(date).first().c, 1);
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM country_totals WHERE date = ?').bind(oldDate).first().c, 0);
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM country_totals WHERE date = ?').bind(date).first().c, 1);
  assert.equal(env.DB.prepare("SELECT COUNT(*) AS c FROM rate WHERE pid = 'old'").first().c, 0);
  assert.equal(env.DB.prepare("SELECT COUNT(*) AS c FROM rate WHERE pid = 'new'").first().c, 1);
  assert.equal(env.DB.prepare("SELECT COUNT(*) AS c FROM events WHERE day = '2020-01-01'").first().c, 0);
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM events WHERE day = ?').bind(date).first().c, 1);
  assert.equal(env.DB.prepare("SELECT COUNT(*) AS c FROM monitoring WHERE day = '2020-01-01'").first().c, 0);
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM monitoring WHERE day = ?').bind(date).first().c, 1);
  // Second run is a no-op.
  await worker.scheduled({}, env, {});
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM scores WHERE date = ?').bind(date).first().c, 1);

  env.ADMIN_TOKEN = 'test-admin-token';
  const cleanup = await call(env, '/api/admin/cleanup', { method: 'POST', headers: { authorization: 'Bearer test-admin-token' } });
  assert.equal(cleanup.status, 200);
  assert.equal(cleanup.data.ok, true);
  assert.equal(typeof cleanup.data.deleted.scores, 'number');
});

test('admin monitoring counts failed submissions and needs the environment token', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const moves = encodeMoves([0, 0]);
  const expected = simulate(dailySeed(date, dailySalt(date)), moves);
  const bad = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, moves, { score: expected.score + 5 }) });
  assertError(bad, 400, 'SCORE_MISMATCH');
  const noToken = await call(env, '/api/admin/monitoring');
  assertError(noToken, 503, 'ADMIN_DISABLED');
  env.ADMIN_TOKEN = 'secret-token';
  const wrong = await call(env, '/api/admin/monitoring', { headers: { authorization: 'Bearer nope' } });
  assertError(wrong, 401, 'UNAUTHORIZED');
  const badDate = await call(env, '/api/admin/monitoring?date=2026-02-31', { headers: { authorization: 'Bearer secret-token' } });
  assertError(badDate, 400, 'BAD_DATE');
  const ok = await call(env, '/api/admin/monitoring?date=' + date, { headers: { authorization: 'Bearer secret-token' } });
  assert.equal(ok.status, 200);
  const hit = ok.data.monitoring.find((m) => m.kind === 'score_fail' && m.code === 'SCORE_MISMATCH');
  assert.ok(hit);
  assert.equal(hit.count, 1);
});

test('database errors are logged to monitoring when the database survives', async () => {
  const env = makeEnv();
  const date = todayUtc();
  const seeded = await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_A, encodeMoves([0])) });
  assert.equal(seeded.status, 200);
  const orig = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql) => {
    if (/GROUP BY country, pid/.test(sql)) throw new Error('disk full');
    return orig(sql);
  };
  const res = await call(env, '/api/daily?date=' + date);
  assertError(res, 503, 'SERVER');
  env.DB.prepare = orig;
  const rows = env.DB.prepare('SELECT kind, code, count FROM monitoring WHERE kind = ?').bind('db_error').all().results;
  assert.ok(rows.some((r) => r.code === 'SERVER' && r.count >= 1));
});
