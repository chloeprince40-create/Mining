import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../src/worker.js';
import * as store from '../src/app/store.js';
import * as analytics from '../src/app/analytics.js';
import * as net from '../src/app/net.js';
import { DatabaseSync } from 'node:sqlite';

class D1Statement {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...args) { return new D1Statement(this.db, this.sql, args); }
  first() { const row = this.db.prepare(this.sql).get(...this.params); return row === undefined ? null : row; }
  all() { return { results: this.db.prepare(this.sql).all(...this.params), success: true, meta: {} }; }
  run() { const info = this.db.prepare(this.sql).run(...this.params); const changes = Number(info.changes); return { success: true, meta: { changes, last_row_id: Number(info.lastInsertRowid) }, changes }; }
}
class FakeD1 {
  constructor() { this.raw = new DatabaseSync(':memory:'); }
  prepare(sql) { return new D1Statement(this.raw, sql); }
}

const PID_A = '11111111-1111-4111-8111-111111111111';

function req(path, { method = 'GET', body = null, headers = {} } = {}) {
  const h = new Headers(headers);
  return {
    url: 'https://vein.test' + path,
    method,
    headers: h,
    cf: { country: 'IT' },
    text: async () => (body == null ? '' : typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

async function call(env, path, opts) {
  const res = await worker.fetch(req(path, opts), env, {});
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

function makeEnv() {
  return { DB: new FakeD1(), ENABLE_MP: '0', ADMIN_TOKEN: 'test-admin-token' };
}

function todayUtc() { return new Date().toISOString().slice(0, 10); }
function daysAgo(n) { return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10); }

test('profile: write round-trips through GET', async () => {
  const env = makeEnv();
  const body = {
    pid: PID_A,
    name: 'Miner',
    level: 3,
    xp: 42,
    runs: 5,
    expeditions: 2,
    gems: 7,
    rocks: 9,
    bestChain: 4,
    bestDepth: 120,
    bestScore: 321,
    discoveries: 6,
    achievements: 2,
    upgradeLevels: 5,
    weeklyBest: 99,
    achievementIds: ['ach_rocks_100'],
  };
  const post = await call(env, '/api/profile', { method: 'POST', body });
  assert.equal(post.status, 200);
  assert.equal(post.data.ok, true);
  const get = await call(env, '/api/profile?pid=' + PID_A);
  assert.equal(get.status, 200);
  const p = get.data.profile;
  assert.equal(p.name, 'Miner');
  assert.equal(p.level, 3);
  assert.equal(p.xp, 42);
  assert.equal(p.runs, 5);
  assert.equal(p.bestScore, 321);
  assert.equal(p.bestDepth, 120);
  assert.equal(p.discoveries, 6);
  assert.equal(p.achievements, 2);
  assert.equal(p.upgradeLevels, 5);
  assert.equal(p.weeklyBest, 99);
  assert.ok(Array.isArray(p.achievementIds));
  assert.ok(p.achievementIds.includes('ach_rocks_100'));
});

test('profile: lowering a lifetime counter keeps the stored value, raising is accepted', async () => {
  const env = makeEnv();
  await call(env, '/api/profile', { method: 'POST', body: { pid: PID_A, bestScore: 100 } });
  const lower = await call(env, '/api/profile', { method: 'POST', body: { pid: PID_A, bestScore: 50 } });
  assert.equal(lower.status, 200);
  assert.equal(lower.data.profile.bestScore, 100);
  const get = await call(env, '/api/profile?pid=' + PID_A);
  assert.equal(get.data.profile.bestScore, 100);
  const raise = await call(env, '/api/profile', { method: 'POST', body: { pid: PID_A, bestScore: 150 } });
  assert.equal(raise.status, 200);
  const get2 = await call(env, '/api/profile?pid=' + PID_A);
  assert.equal(get2.data.profile.bestScore, 150);
});

test('profile: oversized, unknown field and bad pid are rejected', async () => {
  const env = makeEnv();
  const badPid = await call(env, '/api/profile', { method: 'POST', body: { pid: 'nope', name: 'Xx' } });
  assert.equal(badPid.status, 400);
  assert.equal(badPid.data.error, 'BAD_PID');
  const unknown = await call(env, '/api/profile', { method: 'POST', body: { pid: PID_A, foo: 1 } });
  assert.equal(unknown.status, 400);
  assert.equal(unknown.data.error, 'BAD_PROFILE');
  const oversized = await call(env, '/api/profile', { method: 'POST', body: { pid: PID_A, pad: 'x'.repeat(9000) } });
  assert.equal(oversized.status, 413);
  assert.equal(oversized.data.error, 'TOO_LARGE');
  const badGet = await call(env, '/api/profile?pid=nope');
  assert.equal(badGet.status, 400);
  assert.equal(badGet.data.error, 'BAD_PID');
});

test('events: valid batch stored, over 20 rejected, unknown name dropped, extras stripped', async () => {
  const env = makeEnv();
  const ok = await call(env, '/api/events', {
    method: 'POST',
    body: { pid: PID_A, events: [
      { name: 'app_open', props: { v: 1 }, extra: 'x' },
      { name: 'run_start', props: { mode: 'daily' } },
    ] },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.accepted, 2);
  const rows = env.DB.prepare('SELECT name FROM events ORDER BY id ASC').all();
  assert.equal(rows.results.length, 2);
  assert.equal(rows.results[0].name, 'app_open');

  const tooMany = Array.from({ length: 21 }, () => ({ name: 'app_open' }));
  const big = await call(env, '/api/events', { method: 'POST', body: { pid: PID_A, events: tooMany } });
  assert.equal(big.status, 413);
  assert.equal(big.data.error, 'TOO_MANY_EVENTS');

  const mixed = await call(env, '/api/events', {
    method: 'POST',
    body: { pid: PID_A, events: [
      { name: 'app_open' },
      { name: 'not_a_real_event' },
      { name: 'run_end', props: { score: 5, freeText: 'hello' } },
    ] },
  });
  assert.equal(mixed.status, 200);
  assert.equal(mixed.data.accepted, 2);
});

test('admin analytics: requires token and is bounded by limit and from/to', async () => {
  const env = makeEnv();
  await call(env, '/api/events', { method: 'POST', body: { pid: PID_A, events: [{ name: 'app_open' }, { name: 'run_start' }] } });
  const noToken = await call(env, '/api/admin/analytics');
  assert.equal(noToken.status, 401);
  const withToken = await call(env, '/api/admin/analytics?limit=1', { headers: { 'x-admin-token': 'test-admin-token' } });
  assert.equal(withToken.status, 200);
  assert.ok(Array.isArray(withToken.data.events));
  assert.ok(withToken.data.events.length <= 1);
  assert.ok(Array.isArray(withToken.data.days));
  const filtered = await call(env, '/api/admin/analytics?from=2999-01-01&to=2999-01-01', { headers: { 'x-admin-token': 'test-admin-token' } });
  assert.equal(filtered.status, 200);
  assert.equal(filtered.data.total, 0);
});

test('admin cleanup: deletes old events and old weekly rows, keeps fresh ones', async () => {
  const env = makeEnv();
  const oldDay = '2020-01-01';
  await call(env, '/api/profile?pid=' + PID_A);
  await env.DB.prepare('INSERT INTO events (ts, day, pid, name, props, country) VALUES (?, ?, ?, ?, ?, ?)').bind(Date.now(), oldDay, PID_A, 'app_open', null, 'IT').run();
  await env.DB.prepare('INSERT INTO events (ts, day, pid, name, props, country) VALUES (?, ?, ?, ?, ?, ?)').bind(Date.now(), todayUtc(), PID_A, 'app_open', null, 'IT').run();
  await env.DB.prepare('INSERT INTO weekly_scores (period, pid, country, moves, pulls, score, depth, longest, submitted_at, updated_at, run_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind('2020-01-01', PID_A, 'IT', '0', null, 10, 1, 1, Date.now(), Date.now(), null).run();
  await env.DB.prepare('INSERT INTO weekly_scores (period, pid, country, moves, pulls, score, depth, longest, submitted_at, updated_at, run_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(todayUtc(), PID_A, 'IT', '0', null, 10, 1, 1, Date.now(), Date.now(), null).run();

  env.ADMIN_TOKEN = 'test-admin-token';
  const cleanup = await call(env, '/api/admin/cleanup', { method: 'POST', headers: { authorization: 'Bearer test-admin-token' } });
  assert.equal(cleanup.status, 200);
  assert.equal(env.DB.prepare("SELECT COUNT(*) AS c FROM events WHERE day = '2020-01-01'").first().c, 0);
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM events WHERE day = ?').bind(todayUtc()).first().c, 1);
  assert.equal(env.DB.prepare("SELECT COUNT(*) AS c FROM weekly_scores WHERE period = '2020-01-01'").first().c, 0);
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS c FROM weekly_scores WHERE period = ?').bind(todayUtc()).first().c, 1);
});

test('client: analytics debounce groups changes into one send', async () => {
  const originalFetch = global.fetch;
  let calls = 0;
  let sent = null;
  global.fetch = async (_url, opts) => {
    calls += 1;
    try { sent = JSON.parse(opts.body).events; } catch {}
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  analytics.init(PID_A);
  analytics.track('app_open');
  analytics.track('run_start');
  analytics.track('run_end');
  analytics.flush();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls, 1);
  assert.equal(sent.length, 3);
  global.fetch = originalFetch;
});

test('client: profile merge keeps the higher value', () => {
  const local = { record: { bestScore: 10, bestDepth: 5 }, name: 'Local' };
  const server = { profile: { bestScore: 20, bestDepth: 3, name: 'ServerName' } };
  const merged = store.mergeProfile(local, server);
  assert.equal(merged.record.bestScore, 20);
  assert.equal(merged.record.bestDepth, 5);
  assert.equal(merged.name, 'Local');

  const local2 = { record: { bestScore: 20, bestDepth: 0 } };
  const merged2 = store.mergeProfile(local2, { bestScore: 5 });
  assert.equal(merged2.record.bestScore, 20);
});
