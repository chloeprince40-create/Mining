// build f9de02376e
import { CONFIG } from './engine/config.js';
import { dailySalt, dailySeed } from './engine/daily.js';
import { simulate } from './engine/engine.js';
import { COUNTRY_CODES } from './engine/countries.js';

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

const PID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOOSE_PID_RE = /^[0-9a-f-]{36}$/i;
const EVENT_RE = /^[a-z][a-z0-9_]{1,39}$/;
const MP_GRACE_MS = 10 * 60 * 1000;
const MP_WAITING_MEMBER_STALE_MS = 25 * 1000;
const MP_WAITING_ROOM_MAX_AGE_MS = 60 * 1000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...SECURITY },
  });
}

function err(code, status = 400, extra = null) {
  return json({ ok: false, error: code, ...(extra || {}) }, status);
}

function originOk(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

function validDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

function daysAgo(n) {
  return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
}

// Edge platforms expose country in different places. Only accept known codes.
function countryFromRequest(request) {
  const cf = request.cf && request.cf.country;
  const headers = request.headers;
  const header = headers && headers.get
    ? headers.get('cf-ipcountry') || headers.get('x-vercel-ip-country') || headers.get('x-geo-country')
    : null;
  const raw = String(cf || header || '').toUpperCase();
  return COUNTRY_CODES.has(raw) ? raw : null;
}

function cleanClientCountry(value) {
  if (typeof value !== 'string') return null;
  const c = value.toUpperCase();
  return COUNTRY_CODES.has(c) ? c : null;
}

const schemaReady = new WeakMap();

async function migrate(db) {
  const creates = [
    `CREATE TABLE IF NOT EXISTS mp_rooms (
      id TEXT PRIMARY KEY,
      seed TEXT NOT NULL,
      code TEXT,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      started_at INTEGER,
      player_count INTEGER NOT NULL DEFAULT 0,
      result_recorded INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS mp_members (
      room_id TEXT NOT NULL,
      pid TEXT NOT NULL,
      country TEXT,
      joined_at INTEGER NOT NULL,
      last_seen INTEGER NOT NULL,
      score INTEGER NOT NULL DEFAULT 0,
      depth INTEGER NOT NULL DEFAULT 0,
      chain INTEGER NOT NULL DEFAULT 0,
      energy INTEGER NOT NULL DEFAULT 100,
      items TEXT,
      alive INTEGER NOT NULL DEFAULT 1,
      row INTEGER NOT NULL DEFAULT 0,
      col INTEGER NOT NULL DEFAULT 3,
      PRIMARY KEY (room_id, pid)
    )`,
    `CREATE TABLE IF NOT EXISTS scores (
      date TEXT NOT NULL,
      pid TEXT NOT NULL,
      att INTEGER NOT NULL,
      salt INTEGER NOT NULL,
      country TEXT,
      moves TEXT NOT NULL,
      score INTEGER NOT NULL,
      depth INTEGER NOT NULL,
      longest INTEGER NOT NULL,
      submitted_at INTEGER NOT NULL,
      PRIMARY KEY (date, pid, att)
    )`,
    `CREATE TABLE IF NOT EXISTS rate (
      pid TEXT NOT NULL,
      window INTEGER NOT NULL,
      count INTEGER NOT NULL,
      PRIMARY KEY (pid, window)
    )`,
    `CREATE TABLE IF NOT EXISTS country_totals (
      date TEXT NOT NULL,
      country TEXT NOT NULL,
      n INTEGER NOT NULL DEFAULT 0,
      sum INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (date, country)
    )`,
    `CREATE TABLE IF NOT EXISTS mp_country_stats (
      country TEXT PRIMARY KEY,
      score_sum INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      day TEXT NOT NULL,
      pid TEXT,
      name TEXT NOT NULL,
      props TEXT,
      country TEXT
    )`,
  ];
  for (const sql of creates) await db.prepare(sql).run();

  const alters = [
    'ALTER TABLE mp_rooms ADD COLUMN result_recorded INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE mp_rooms ADD COLUMN code TEXT',
    'ALTER TABLE mp_members ADD COLUMN energy INTEGER NOT NULL DEFAULT 100',
    'ALTER TABLE mp_members ADD COLUMN items TEXT',
  ];
  for (const sql of alters) {
    try {
      await db.prepare(sql).run();
    } catch {
      // column already exists
    }
  }

  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_scores_date_country ON scores(date, country)',
    'CREATE INDEX IF NOT EXISTS idx_events_day ON events(day)',
  ];
  for (const sql of indexes) await db.prepare(sql).run();
}

function ensureSchema(db) {
  let p = schemaReady.get(db);
  if (!p) {
    p = migrate(db).catch((e) => {
      schemaReady.delete(db);
      throw e;
    });
    schemaReady.set(db, p);
  }
  return p;
}

async function rateLimit(db, key) {
  const window = Math.floor(Date.now() / 600000);
  await db
    .prepare('INSERT INTO rate (pid, window, count) VALUES (?, ?, 1) ON CONFLICT(pid, window) DO UPDATE SET count = count + 1')
    .bind(key, window)
    .run();
  const row = await db.prepare('SELECT count FROM rate WHERE pid = ? AND window = ?').bind(key, window).first();
  const count = (row && row.count) || 0;
  if (count === 1) {
    // Housekeeping: drop windows older than one hour.
    await db.prepare('DELETE FROM rate WHERE window < ?').bind(window - 6).run();
  }
  return count;
}

// Rebuild today's per-country totals from the source of truth (best score per player per country).
async function recomputeCountryTotals(db, date) {
  await db.prepare('DELETE FROM country_totals WHERE date = ?').bind(date).run();
  await db
    .prepare(
      `INSERT INTO country_totals (date, country, n, sum)
       SELECT ?, country, COUNT(*) AS n, COALESCE(SUM(best), 0) AS sum FROM (
         SELECT country, pid, MAX(score) AS best FROM scores
         WHERE date = ? AND country IS NOT NULL
         GROUP BY country, pid
       ) GROUP BY country`,
    )
    .bind(date, date)
    .run();
}

async function scoreSummary(db, date, pid, best) {
  const all = await db.prepare('SELECT pid, MAX(score) AS best FROM scores WHERE date = ? GROUP BY pid').bind(date).all();
  const rows = all.results || [];
  const total = rows.length;
  let mine = best;
  let better = 0;
  let below = 0;
  let sum = 0;
  for (const r of rows) {
    const s = Number(r.best) || 0;
    sum += s;
    if (r.pid === pid) mine = s;
    if (s > mine) better++;
    if (s < mine) below++;
  }
  const percentile = total <= 1 ? 100 : Math.round((below / (total - 1)) * 100);
  return {
    percentile,
    globalRank: better + 1,
    playersToday: total,
    globalAvg: total > 0 ? Math.round(sum / total) : 0,
  };
}

async function handleScore(request, env) {
  if (!originOk(request)) return err('BAD_ORIGIN', 403);
  let body;
  try {
    const text = await request.text();
    if (text.length > 4096) return err('TOO_LARGE', 413);
    body = JSON.parse(text);
  } catch {
    return err('BAD_JSON', 400);
  }
  const { date, pid, salt, moves, pulls, country: clientCountry, ruleVersion } = body || {};
  if (!validDate(date)) return err('BAD_DATE', 400);
  if (typeof pid !== 'string' || !LOOSE_PID_RE.test(pid)) return err('BAD_PID', 400);
  if (typeof moves !== 'string' || moves.length > 2048) return err('BAD_MOVES', 400);
  const pullList = Array.isArray(pulls) ? pulls : [];
  if (pullList.length > 500) return err('BAD_PULLS', 400);

  // Version handshake: accept runs from any client version. The server replays
  // the moves with the current engine, so a stale cached client can still
  // submit instead of losing its run.
  // (ruleVersion is ignored; salt + replay validation remain authoritative.)

  // date window: today or yesterday, >= launchDate
  const t = todayUtc();
  if (date > t) return err('FUTURE_DATE', 400);
  if (date < CONFIG.launchDate) return err('BEFORE_LAUNCH', 400);
  const dateEnd = Date.parse(date + 'T00:00:00Z') + 2 * 86400000;
  if (Date.now() > dateEnd) return err('DATE_EXPIRED', 400);

  const serverSalt = dailySalt(date);
  if (salt !== undefined && salt !== serverSalt) {
    return err('STALE_SALT', 409, { salt: serverSalt, ruleVersion: CONFIG.ruleVersion });
  }

  const db = env.DB;
  await ensureSchema(db);

  const count = await rateLimit(db, pid);
  if (count > 30) return err('RATE_LIMITED', 429);

  const seed = dailySeed(date, serverSalt);
  const res = simulate(seed, moves, pullList);
  if (!res.valid) return err('INVALID_MOVES', 400);

  // attempts
  const existing = await db
    .prepare('SELECT att, score, depth, longest, country, moves FROM scores WHERE date = ? AND pid = ? ORDER BY att ASC')
    .bind(date, pid)
    .all();
  const rows = existing.results || [];
  const used = rows.length;
  const countryClean = countryFromRequest(request) || cleanClientCountry(clientCountry);

  // duplicate-submission protection: identical moves already stored
  const dup = rows.find((r) => r.moves === moves);
  if (dup) {
    const bestRow = await db.prepare('SELECT MAX(score) AS best FROM scores WHERE date = ? AND pid = ?').bind(date, pid).first();
    const best = (bestRow && bestRow.best) || dup.score;
    const rank = await countryRank(db, date, countryClean);
    const summary = await scoreSummary(db, date, pid, best);
    return json({
      ok: true, score: dup.score, depth: dup.depth, longest: dup.longest, best,
      attemptsUsed: used, countryRank: rank, ...summary, duplicate: true,
    });
  }

  if (used >= CONFIG.maxAttempts) return err('NO_ATTEMPTS', 409);
  const att = used + 1;

  await db
    .prepare(
      'INSERT INTO scores (date, pid, att, salt, country, moves, score, depth, longest, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(date, pid, att, serverSalt, countryClean, moves, res.score, res.depth, res.longest, Date.now())
    .run();

  // Rebuild aggregates so zero scores, retries and country edits stay exact.
  await recomputeCountryTotals(db, date);
  dailyCache.delete(date);

  const bestRow = await db.prepare('SELECT MAX(score) AS best FROM scores WHERE date = ? AND pid = ?').bind(date, pid).first();
  const best = (bestRow && bestRow.best) || res.score;
  const rank = await countryRank(db, date, countryClean);
  const summary = await scoreSummary(db, date, pid, best);

  return json({
    ok: true, score: res.score, depth: res.depth, longest: res.longest, best,
    attemptsUsed: att, countryRank: rank, ...summary,
  });
}

async function countryRank(db, date, country) {
  if (!country) return null;
  // use per-country totals
  let rows = (await db.prepare('SELECT country, n, sum FROM country_totals WHERE date = ?').bind(date).all()).results || [];
  if (rows.length === 0) {
    // fallback: scan scores
    const all = await db.prepare('SELECT country, pid, score FROM scores WHERE date = ?').bind(date).all();
    const bestByPlayer = new Map();
    for (const r of all.results || []) {
      const prev = bestByPlayer.get(r.pid);
      if (!prev || r.score > prev.score) bestByPlayer.set(r.pid, r);
    }
    const byCountry = new Map();
    for (const r of bestByPlayer.values()) {
      const c = r.country;
      if (!c) continue;
      if (!byCountry.has(c)) byCountry.set(c, { n: 0, sum: 0 });
      byCountry.get(c).n++;
      byCountry.get(c).sum += r.score;
    }
    rows = [];
    for (const [c, v] of byCountry) rows.push({ country: c, n: v.n, sum: v.sum });
  }
  const stats = rows.map((r) => {
    const n = Number(r.n) || 0;
    const sum = Number(r.sum) || 0;
    return { c: r.country, n, sum, mean: n > 0 ? sum / n : 0 };
  });
  const globalSum = stats.reduce((a, s) => a + s.sum, 0);
  const globalN = stats.reduce((a, s) => a + s.n, 0);
  const globalMean = globalN > 0 ? globalSum / globalN : 0;
  const ranked = stats
    .map((s) => ({
      c: s.c,
      n: s.n,
      avg: s.mean,
      shrunk: (s.sum + CONFIG.shrinkK * globalMean) / (s.n + CONFIG.shrinkK),
    }))
    .filter((s) => s.n >= CONFIG.minPlayers)
    .sort((a, b) => b.shrunk - a.shrunk);
  const idx = ranked.findIndex((r) => r.c === country);
  return idx >= 0 ? idx + 1 : null;
}

const dailyCache = new Map();

async function handleDaily(request, env) {
  const url = new URL(request.url);
  const date = url.searchParams.get('date') || todayUtc();
  if (!validDate(date)) return err('BAD_DATE', 400);
  if (date > todayUtc()) return err('FUTURE_DATE', 400);
  if (date < CONFIG.launchDate) return err('BEFORE_LAUNCH', 400);

  const cached = dailyCache.get(date);
  if (cached && cached.exp > Date.now()) {
    return json(cached.data);
  }

  const db = env.DB;
  await ensureSchema(db);

  // read per-country totals
  const totals = await db.prepare('SELECT country, n, sum FROM country_totals WHERE date = ?').bind(date).all();
  let rows = totals.results || [];
  if (rows.length === 0) {
    // fallback scan
    const all = await db.prepare('SELECT country, pid, score FROM scores WHERE date = ?').bind(date).all();
    const bestByPlayer = new Map();
    for (const r of all.results || []) {
      const prev = bestByPlayer.get(r.pid);
      if (!prev || r.score > prev.score) bestByPlayer.set(r.pid, r);
    }
    const byCountry = new Map();
    for (const r of bestByPlayer.values()) {
      const c = r.country;
      if (!c) continue;
      if (!byCountry.has(c)) byCountry.set(c, { n: 0, sum: 0 });
      byCountry.get(c).n++;
      byCountry.get(c).sum += r.score;
    }
    rows = [];
    for (const [c, v] of byCountry) rows.push({ country: c, n: v.n, sum: v.sum });
  }

  const stats = rows.map((r) => ({ c: r.country, n: Number(r.n) || 0, sum: Number(r.sum) || 0 }));
  let globalSum = 0;
  let globalN = 0;
  for (const s of stats) {
    globalSum += s.sum;
    globalN += s.n;
  }
  const globalMean = globalN > 0 ? globalSum / globalN : 0;
  const ranked = stats
    .map((s) => ({
      c: s.c,
      n: s.n,
      avg: s.n > 0 ? s.sum / s.n : 0,
      shrunk: (s.sum + CONFIG.shrinkK * globalMean) / (s.n + CONFIG.shrinkK),
    }))
    .filter((s) => s.n >= 1)
    .sort((a, b) => (b.avg - a.avg) || (b.n - a.n) || String(a.c).localeCompare(String(b.c)));

  const data = {
    ok: true,
    date,
    countries: ranked,
    global: { avg: globalMean, n: globalN },
    minPlayers: CONFIG.minPlayers,
    shrinkK: CONFIG.shrinkK,
  };
  dailyCache.set(date, { data, exp: Date.now() + 60000 });
  return json(data);
}

function handleConfig(request, env) {
  return json({
    ok: true,
    ruleVersion: CONFIG.ruleVersion,
    launchDate: CONFIG.launchDate,
    maxAttempts: CONFIG.maxAttempts,
    features: { mp: !!(env && env.ENABLE_MP === '1') },
    now: Date.now(),
    today: todayUtc(),
  });
}

async function handleEvent(request, env) {
  if (!originOk(request)) return err('BAD_ORIGIN', 403);
  let body;
  try {
    const text = await request.text();
    if (text.length > 16384) return err('TOO_LARGE', 413);
    body = JSON.parse(text);
  } catch {
    return err('BAD_JSON', 400);
  }
  const list = body && body.events;
  if (!Array.isArray(list) || list.length === 0) return err('BAD_EVENTS', 400);
  if (list.length > 25) return err('TOO_MANY_EVENTS', 413);

  const pid = typeof body.pid === 'string' && PID_RE.test(body.pid) ? body.pid : null;
  const country = countryFromRequest(request);

  const clean = [];
  for (const ev of list) {
    if (!ev || typeof ev.name !== 'string' || !EVENT_RE.test(ev.name)) continue;
    let props = null;
    if (ev.props && typeof ev.props === 'object' && !Array.isArray(ev.props)) {
      try {
        const s = JSON.stringify(ev.props);
        if (s.length <= 500) props = s;
      } catch {}
    }
    clean.push({ name: ev.name, props });
  }
  if (clean.length === 0) return err('BAD_EVENTS', 400);

  const db = env.DB;
  await ensureSchema(db);
  if (pid) {
    const count = await rateLimit(db, 'e:' + pid);
    if (count > 300) return err('RATE_LIMITED', 429);
  }
  const now = Date.now();
  const day = todayUtc();
  const stmt = db.prepare('INSERT INTO events (ts, day, pid, name, props, country) VALUES (?, ?, ?, ?, ?, ?)');
  for (const ev of clean) {
    await stmt.bind(now, day, pid, ev.name, ev.props, country).run();
  }
  await db.prepare('DELETE FROM events WHERE day < ?').bind(daysAgo(40)).run();
  return json({ ok: true, accepted: clean.length });
}

async function handleHealth(request, env) {
  let dbOk = false;
  try {
    await env.DB.prepare('SELECT 1 AS ok').first();
    dbOk = true;
  } catch {}
  return json({
    ok: true,
    service: 'vein',
    ruleVersion: CONFIG.ruleVersion,
    time: new Date().toISOString(),
    db: dbOk,
  }, dbOk ? 200 : 503);
}

async function recordRoomResult(db, roomId, force = false, membersOverride = null) {
  try {
  const room = await db.prepare('SELECT * FROM mp_rooms WHERE id = ?').bind(roomId).first();
  if (!room || room.result_recorded) return;
  if (room.status !== 'playing' && room.status !== 'finished') return;
  let members = membersOverride;
  if (!members) {
    const mems = await db.prepare('SELECT pid, country, score, depth, alive FROM mp_members WHERE room_id = ?').bind(roomId).all();
    members = mems.results || [];
  }
  if (members.length === 0) return;
  if (!force && !members.every((m) => !m.alive)) return;
  const byCountry = new Map();
  for (const m of members) {
    const c = m.country || '?';
    if (!byCountry.has(c)) byCountry.set(c, { total: 0, bestDepth: 0 });
    const g = byCountry.get(c);
    g.total += Number(m.score) || 0;
    g.bestDepth = Math.max(g.bestDepth, Number(m.depth) || 0);
  }
  const entries = [...byCountry.entries()].map(([c, v]) => ({ country: c, total: v.total, bestDepth: v.bestDepth }));
  entries.sort((a, b) => b.total - a.total || b.bestDepth - a.bestDepth);
  let winner = null;
  let tie = false;
  if (entries.length === 1) {
    winner = entries[0].country;
  } else if (entries.length > 1) {
    const top = entries[0];
    const second = entries[1];
    if (top.total === second.total && top.bestDepth === second.bestDepth) tie = true;
    else winner = top.country;
  }
  for (const e of entries) {
    await db.prepare('INSERT INTO mp_country_stats (country, score_sum, wins) VALUES (?, ?, 0) ON CONFLICT(country) DO UPDATE SET score_sum = score_sum + ?')
      .bind(e.country, e.total, e.total).run();
  }
  if (winner && !tie) {
    await db.prepare('INSERT INTO mp_country_stats (country, score_sum, wins) VALUES (?, 0, 1) ON CONFLICT(country) DO UPDATE SET wins = wins + 1')
      .bind(winner).run();
  }
  await db.prepare('UPDATE mp_rooms SET result_recorded = 1 WHERE id = ?').bind(roomId).run();
  } catch (e) {
    console.error('recordRoomResult failed', e && e.message);
  }
}

async function pruneMembers(db, roomId, now) {
  try {
  const roomInfo = await db.prepare('SELECT status FROM mp_rooms WHERE id = ?').bind(roomId).first();
  const status = (roomInfo && roomInfo.status) || '';
  const staleMs = status === 'waiting' ? MP_WAITING_MEMBER_STALE_MS : MP_GRACE_MS;
  const cutoff = now - staleMs;
  const pre = await db.prepare('SELECT pid, country, score, depth, alive, last_seen FROM mp_members WHERE room_id = ?').bind(roomId).all();
  const preMembers = pre.results || [];
  const remaining = preMembers.filter((m) => (m.last_seen || 0) >= cutoff);
  if (status === 'playing' || status === 'finished') {
    if (remaining.length === 0 && preMembers.length > 0) {
      await recordRoomResult(db, roomId, true, preMembers);
    } else {
      await recordRoomResult(db, roomId);
    }
  }
  await db.prepare('DELETE FROM mp_members WHERE room_id = ? AND last_seen < ?').bind(roomId, cutoff).run();
  const cnt = await db.prepare('SELECT COUNT(*) AS c FROM mp_members WHERE room_id = ?').bind(roomId).first();
  const count = (cnt && cnt.c) || 0;
  await db.prepare('UPDATE mp_rooms SET player_count = ? WHERE id = ?').bind(count, roomId).run();
  if (status === 'waiting' && count === 0 && preMembers.length > 0) {
    await db.prepare("UPDATE mp_rooms SET status = 'abandoned', code = NULL, player_count = 0 WHERE id = ?").bind(roomId).run();
  } else if ((status === 'playing' || status === 'finished') && count === 0) {
    await db.prepare("UPDATE mp_rooms SET status = 'finished' WHERE id = ?").bind(roomId).run();
  }
  } catch (e) {
    console.error('pruneMembers failed', e && e.message);
  }
}

async function maybeStartRoom(db, roomId, now) {
  try {
  const room = await db.prepare('SELECT * FROM mp_rooms WHERE id = ?').bind(roomId).first();
  if (!room || room.status !== 'waiting') return;
  const cntRow = await db.prepare('SELECT COUNT(*) AS c FROM mp_members WHERE room_id = ?').bind(roomId).first();
  const count = (cntRow && cntRow.c) || 0;
  let start = false;
  if (count >= 2) start = true;
  if (start) {
    const startedAt = now + 3500;
    await db.prepare("UPDATE mp_rooms SET status = 'playing', started_at = ?, player_count = ? WHERE id = ?").bind(startedAt, count, roomId).run();
  }
  } catch (e) {
    console.error('maybeStartRoom failed', e && e.message);
  }
}

// Live rooms are disabled until scores are verified server-side. Set ENABLE_MP=1 to expose them again.
function mpEnabled(env) {
  return !!(env && env.ENABLE_MP === '1');
}

async function handleMpJoin(request, env) {
  if (!originOk(request)) return err('BAD_ORIGIN', 403);
  if (!mpEnabled(env)) return err('MP_DISABLED', 503);
  let body;
  try {
    const text = await request.text();
    if (text.length > 2048) return err('TOO_LARGE', 413);
    body = JSON.parse(text);
  } catch {
    return err('BAD_JSON', 400);
  }
  const { pid, country: clientCountry, code: joinCode } = body || {};
  const clientColors = body && body.colors && typeof body.colors === 'object' ? body.colors : null;
  const clientItems = clientColors ? JSON.stringify({ colors: clientColors }) : null;
  if (typeof pid !== 'string' || !LOOSE_PID_RE.test(pid)) return err('BAD_PID', 400);
  const countryClean = countryFromRequest(request) || cleanClientCountry(clientCountry);

  const db = env.DB;
  await ensureSchema(db);
  const now = Date.now();

  // Drop waiting rooms whose host/member is stale or that are too old to reuse.
  let staleRooms = { results: [] };
  try {
    staleRooms = await db.prepare("SELECT id FROM mp_rooms WHERE (status = 'waiting' OR status = 'abandoned') AND created_at < ?").bind(now - MP_WAITING_ROOM_MAX_AGE_MS).all();
  } catch (e) {
    console.error('staleRooms query failed', e && e.message);
    staleRooms = { results: [] };
  }
  for (const r of staleRooms.results || []) {
    try { await db.prepare('DELETE FROM mp_members WHERE room_id = ?').bind(r.id).run(); } catch (e) { console.error('prune members failed', e && e.message); }
    try { await db.prepare('DELETE FROM mp_rooms WHERE id = ?').bind(r.id).run(); } catch (e) { console.error('prune room failed', e && e.message); }
  }

  const codeClean = typeof joinCode === 'string' ? joinCode.trim().toUpperCase().replace(/\s+/g, '') : '';
  let roomId;
  if (codeClean) {
    const room = await db.prepare('SELECT * FROM mp_rooms WHERE code = ?').bind(codeClean).first();
    if (!room) return err('NO_ROOM', 404);
    if (room.status === 'playing') {
      const member = await db.prepare('SELECT pid FROM mp_members WHERE room_id = ? AND pid = ?').bind(room.id, pid).first();
      if (!member) return err('ROOM_STARTED', 409);
      roomId = room.id;
      await db.prepare('UPDATE mp_members SET country = ?, last_seen = ? WHERE room_id = ? AND pid = ?').bind(countryClean, now, roomId, pid).run();
      if (clientItems) await db.prepare('UPDATE mp_members SET items = ? WHERE room_id = ? AND pid = ?').bind(clientItems, roomId, pid).run();
      await pruneMembers(db, roomId, now);
    } else if (room.status === 'waiting') {
      if (now - room.created_at > MP_WAITING_ROOM_MAX_AGE_MS) {
        await db.prepare("UPDATE mp_rooms SET status = 'abandoned', code = NULL, player_count = 0 WHERE id = ?").bind(room.id).run();
        await db.prepare('DELETE FROM mp_members WHERE room_id = ?').bind(room.id).run();
        return err('NO_ROOM', 404);
      }
      await pruneMembers(db, room.id, now);
      const fresh = await db.prepare('SELECT * FROM mp_rooms WHERE id = ?').bind(room.id).first();
      if (!fresh || fresh.status !== 'waiting') {
        return err(fresh && fresh.status === 'playing' ? 'ROOM_STARTED' : 'NO_ROOM', fresh && fresh.status === 'playing' ? 409 : 404);
      }
      const cntRow = await db.prepare('SELECT COUNT(*) AS c FROM mp_members WHERE room_id = ?').bind(fresh.id).first();
      const count = (cntRow && cntRow.c) || 0;
      if (count >= 2) return err('ROOM_FULL', 409);
      roomId = fresh.id;
      await db.prepare('INSERT OR IGNORE INTO mp_members (room_id, pid, country, joined_at, last_seen) VALUES (?, ?, ?, ?, ?)').bind(roomId, pid, countryClean, now, now).run();
      await db.prepare('UPDATE mp_members SET country = ?, last_seen = ? WHERE room_id = ? AND pid = ?').bind(countryClean, now, roomId, pid).run();
      if (clientItems) await db.prepare('UPDATE mp_members SET items = ? WHERE room_id = ? AND pid = ?').bind(clientItems, roomId, pid).run();
      if (clientItems) await db.prepare('UPDATE mp_members SET items = ? WHERE room_id = ? AND pid = ?').bind(clientItems, roomId, pid).run();
      await pruneMembers(db, roomId, now);
      await maybeStartRoom(db, roomId, now);
    } else {
      return err('NO_ROOM', 404);
    }
  } else {
    // A host always gets a fresh room; do not reuse other players' waiting rooms.
    roomId = crypto.randomUUID();
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const seed = 'vein1|mp|' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    const code = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[b % 24]).join('');
    await db.prepare("INSERT INTO mp_rooms (id, seed, code, status, created_at, player_count) VALUES (?, ?, ?, 'waiting', ?, 1)").bind(roomId, seed, code, now).run();
    await db.prepare('INSERT INTO mp_members (room_id, pid, country, joined_at, last_seen) VALUES (?, ?, ?, ?, ?)').bind(roomId, pid, countryClean, now, now).run();
    if (clientItems) await db.prepare('UPDATE mp_members SET items = ? WHERE room_id = ? AND pid = ?').bind(clientItems, roomId, pid).run();
  }
  let r = null;
  try {
    r = await db.prepare('SELECT * FROM mp_rooms WHERE id = ?').bind(roomId).first();
  } catch (e) {
    console.error('final room fetch failed', e && e.message);
  }
  if (!r) {
    try {
      r = await db.prepare('SELECT * FROM mp_rooms WHERE id = ?').bind(roomId).first();
    } catch (e) {
      console.error('final room fetch retry failed', e && e.message);
    }
  }
  if (!r) return err('NOT_FOUND', 404);
  return json({ ok: true, roomId, seed: r.seed, code: r.code, status: r.status, startedAt: r.started_at, playerCount: r.player_count });
}

async function handleMpRoom(request, env) {
  if (!mpEnabled(env)) return err('MP_DISABLED', 503);
  const url = new URL(request.url);
  const roomId = url.searchParams.get('roomId');
  const pid = url.searchParams.get('pid');
  if (!roomId || !pid) return err('BAD_PARAMS', 400);
  const db = env.DB;
  await ensureSchema(db);
  const now = Date.now();
  const seen = await db.prepare('SELECT last_seen FROM mp_members WHERE room_id = ? AND pid = ?').bind(roomId, pid).first();
  if (!seen || now - (seen.last_seen || 0) > 5000) {
    await db.prepare('UPDATE mp_members SET last_seen = ? WHERE room_id = ? AND pid = ?').bind(now, roomId, pid).run();
  }
  await pruneMembers(db, roomId, now);
  await maybeStartRoom(db, roomId, now);
  await recordRoomResult(db, roomId);
  const room = await db.prepare('SELECT * FROM mp_rooms WHERE id = ?').bind(roomId).first();
  if (!room) return err('NOT_FOUND', 404);
  const mems = await db.prepare('SELECT pid, country, score, depth, chain, energy, items, alive, row, col, last_seen FROM mp_members WHERE room_id = ?').bind(roomId).all();
  const members = (mems.results || []).map((m) => ({
    pid: m.pid,
    country: m.country,
    score: m.score,
    depth: m.depth,
    chain: m.chain,
    energy: m.energy,
    items: m.items,
    alive: !!m.alive,
    row: m.row,
    col: m.col,
    lastSeen: m.last_seen,
  }));
  return json({ ok: true, room: { id: room.id, seed: room.seed, status: room.status, createdAt: room.created_at, startedAt: room.started_at, playerCount: room.player_count }, members });
}

async function handleMpUpdate(request, env) {
  if (!originOk(request)) return err('BAD_ORIGIN', 403);
  if (!mpEnabled(env)) return err('MP_DISABLED', 503);
  let body;
  try {
    const text = await request.text();
    if (text.length > 2048) return err('TOO_LARGE', 413);
    body = JSON.parse(text);
  } catch {
    return err('BAD_JSON', 400);
  }
  const { roomId, pid, score, depth, chain, alive, row, col, energy, items } = body || {};
  if (!roomId || typeof pid !== 'string' || !LOOSE_PID_RE.test(pid)) return err('BAD_PARAMS', 400);
  const db = env.DB;
  await ensureSchema(db);
  const now = Date.now();
  // Do not let a late in-flight update resurrect a dead player: if already dead,
  // ignore any update claiming alive, and keep the best score/depth.
  const cur = await db.prepare('SELECT alive, score, depth FROM mp_members WHERE room_id = ? AND pid = ?').bind(roomId, pid).first();
  const incomingAlive = !!alive;
  if (cur && cur.alive === 0 && incomingAlive) {
    await db.prepare('UPDATE mp_members SET last_seen = ? WHERE room_id = ? AND pid = ?').bind(now, roomId, pid).run();
    await pruneMembers(db, roomId, now);
    await recordRoomResult(db, roomId);
    return json({ ok: true });
  }
  const newAlive = (cur && cur.alive === 0) ? 0 : (incomingAlive ? 1 : 0);
  const newScore = Math.max(Number(score) || 0, (cur && Number(cur.score)) || 0);
  const newDepth = Math.max(Number(depth) || 0, (cur && Number(cur.depth)) || 0);
  const result = await db
    .prepare('UPDATE mp_members SET score = ?, depth = ?, chain = ?, energy = ?, items = ?, alive = ?, row = ?, col = ?, last_seen = ? WHERE room_id = ? AND pid = ?')
    .bind(newScore, newDepth, Number(chain) || 0, Number(energy) || 0, typeof items === 'string' ? items : (items == null ? null : JSON.stringify(items)), newAlive, Number(row) || 0, Number(col) || 0, now, roomId, pid)
    .run();
  const changes = (result && result.meta && result.meta.changes) || 0;
  if (!changes) return err('NOT_MEMBER', 403);
  await pruneMembers(db, roomId, now);
  await recordRoomResult(db, roomId);
  return json({ ok: true });
}

async function handleMpLeave(request, env) {
  if (!originOk(request)) return err('BAD_ORIGIN', 403);
  if (!mpEnabled(env)) return err('MP_DISABLED', 503);
  let body;
  try {
    const text = await request.text();
    if (text.length > 2048) return err('TOO_LARGE', 413);
    body = JSON.parse(text);
  } catch {
    return err('BAD_JSON', 400);
  }
  const { roomId, pid, role } = body || {};
  if (!roomId || typeof pid !== 'string' || !LOOSE_PID_RE.test(pid)) return err('BAD_PARAMS', 400);
  const db = env.DB;
  await ensureSchema(db);
  const now = Date.now();
  await db.prepare('DELETE FROM mp_members WHERE room_id = ? AND pid = ?').bind(roomId, pid).run();
  const room = await db.prepare('SELECT status FROM mp_rooms WHERE id = ?').bind(roomId).first();
  if (room && room.status === 'waiting') {
    const cntRow = await db.prepare('SELECT COUNT(*) AS c FROM mp_members WHERE room_id = ?').bind(roomId).first();
    const count = (cntRow && cntRow.c) || 0;
    if (count === 0 || role === 'host') {
      await db.prepare("UPDATE mp_rooms SET status = 'abandoned', code = NULL, player_count = 0 WHERE id = ?").bind(roomId).run();
      await db.prepare('DELETE FROM mp_members WHERE room_id = ?').bind(roomId).run();
    } else {
      await db.prepare('UPDATE mp_rooms SET player_count = ? WHERE id = ?').bind(count, roomId).run();
    }
  } else if (room && (room.status === 'playing' || room.status === 'finished')) {
    await pruneMembers(db, roomId, now);
  }
  return json({ ok: true });
}

async function handleMpRanking(request, env) {
  const db = env.DB;
  await ensureSchema(db);
  const rows = await db.prepare('SELECT country, score_sum, wins FROM mp_country_stats ORDER BY score_sum DESC, wins DESC').all();
  const countries = (rows.results || []).map((r) => ({ c: r.country, sum: r.score_sum, wins: r.wins }));
  return json({ ok: true, countries, enabled: mpEnabled(env) });
}

export default {
  async fetch(request, env, ctx) {
    try {
    const url = new URL(request.url);
    if (url.pathname === '/api/score' && request.method === 'POST') {
      return await handleScore(request, env);
    }
    if (url.pathname === '/api/daily' && request.method === 'GET') {
      return await handleDaily(request, env);
    }
    if (url.pathname === '/api/config' && request.method === 'GET') {
      return await handleConfig(request, env);
    }
    if (url.pathname === '/api/event' && request.method === 'POST') {
      return await handleEvent(request, env);
    }
    if (url.pathname === '/api/health' && request.method === 'GET') {
      return await handleHealth(request, env);
    }
    if (url.pathname === '/api/country' && request.method === 'GET') {
      const c = countryFromRequest(request);
      return json({ ok: true, country: c, source: c ? 'edge' : null });
    }
    if (url.pathname === '/api/mp/join' && request.method === 'POST') {
      return await handleMpJoin(request, env);
    }
    if (url.pathname === '/api/mp/room' && request.method === 'GET') {
      return await handleMpRoom(request, env);
    }
    if (url.pathname === '/api/mp/update' && request.method === 'POST') {
      return await handleMpUpdate(request, env);
    }
    if ((url.pathname === '/api/mp/leave' || url.pathname === '/api/mp/abandon' || url.pathname === '/api/mp/cancel') && request.method === 'POST') {
      return await handleMpLeave(request, env);
    }
    if (url.pathname === '/api/mp/ranking' && request.method === 'GET') {
      return await handleMpRanking(request, env);
    }
    // static assets
    if (env.ASSETS) {
      try {
        return await env.ASSETS.fetch(request);
      } catch (e) {
        console.error('asset fetch failed', e && e.message);
        return err('SERVER', 503);
      }
    }
    return new Response('Not found', { status: 404, headers: SECURITY });
    } catch (e) {
      console.error('worker fetch failed', e && (e.stack || e.message));
      return err('SERVER', 503);
    }
  },
};
