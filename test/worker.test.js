import test from 'node:test';
import assert from 'node:assert/strict';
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
  await call(env, '/api/score', { method: 'POST', body: scoreBody(date, PID_C, encodeMoves([0]), { country: 'NOTACOUNTRY' }) });
  const a = env.DB.prepare('SELECT country FROM scores WHERE pid = ?').bind(PID_A).first();
  const b = env.DB.prepare('SELECT country FROM scores WHERE pid = ?').bind(PID_B).first();
  const c = env.DB.prepare('SELECT country FROM scores WHERE pid = ?').bind(PID_C).first();
  assert.equal(a.country, 'ES');
  assert.equal(b.country, 'IT');
  assert.equal(c.country, null);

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
      { name: 'Bad Name!', props: {} },
      { name: 'x', props: {} },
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
});
