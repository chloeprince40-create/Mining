// build f9de02376e
import { CONFIG } from './engine/config.js';
import { dailySalt, dailySeed } from './engine/daily.js';
import { weeklyPeriodKey, weeklyPeriodBounds, weeklySeed } from './engine/weekly.js';
import { simulate } from './engine/engine.js';
import { COUNTRY_CODES } from './engine/countries.js';

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

const PID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RUN_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const EVENT_RE = /^[a-z][a-z0-9_]{1,39}$/;
const MP_GRACE_MS = 10 * 60 * 1000;
const MP_WAITING_MEMBER_STALE_MS = 25 * 1000;
const MP_WAITING_ROOM_MAX_AGE_MS = 60 * 1000;
const RATE_WINDOW_MS = 600000;
const RATE_LIMITS = { pid: 30, network: 120, country: 2000 };
const RETENTION = { scoresDays: 30, eventsDays: 40, monitoringDays: 90 };

const ERR_MESSAGES = {
  BAD_ORIGIN: 'Origin is not allowed',
  TOO_LARGE: 'Request body is too large',
  BAD_JSON: 'Body must be valid JSON',
  BAD_DATE: 'Date must be a real YYYY-MM-DD date',
  FUTURE_DATE: 'Date is in the future',
  BEFORE_LAUNCH: 'Date is before launch',
  DATE_EXPIRED: 'Date is closed for submissions',
  BAD_PID: 'Player id must be a UUID',
  BAD_MOVES: 'Moves must be a non-empty string within the size limit',
  BAD_PULLS: 'Pulls must be a list of valid pull records',
  BAD_SALT: 'Salt must be an integer',
  BAD_COUNTRY: 'Country must be a valid two-letter code',
  BAD_RUN_ID: 'Run id must be 8-64 letters, digits, dash or underscore',
  BAD_SCORE: 'Score must be a non-negative integer',
  BAD_RULE_VERSION: 'Rule version must be an integer',
  TOO_MANY_EVENTS: 'Too many events in one batch',
  SCORE_MISMATCH: 'Submitted score does not match the replay',
  INVALID_MOVES: 'Move list is not valid for this daily mine',
  STALE_SALT: 'Daily salt changed; refresh and retry',
  RATE_LIMITED: 'Too many requests',
  NO_ATTEMPTS: 'No attempts left for this date',
  RUN_ID_CONFLICT: 'Run id belongs to another player or date',
  BAD_EVENTS: 'Events must be a list of valid event records',
  BAD_EVENT_PROPS: 'Event props must be an object within the size limit',
  BAD_PARAMS: 'Missing or invalid parameters',
  BAD_CODE: 'Room code is invalid',
  BAD_COLORS: 'Colors payload is invalid',
  BAD_ITEMS: 'Items payload is invalid',
  NO_ROOM: 'Room was not found',
  ROOM_STARTED: 'Room has already started',
  ROOM_FULL: 'Room is full',
  NOT_MEMBER: 'Player is not in this room',
  MP_DISABLED: 'Multiplayer is disabled',
  NOT_FOUND: 'Not found',
  METHOD_NOT_ALLOWED: 'Method is not allowed for this path',
  UNAUTHORIZED: 'Missing or invalid admin token',
  ADMIN_DISABLED: 'Admin endpoint is not configured',
  SERVER: 'Server error',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...SECURITY },
  });
}

function err(code, status = 400, extra = null) {
  return json({ ok: false, error: code, message: ERR_MESSAGES[code] || 'Request failed', ...(extra || {}) }, status);
}

async function readJsonBody(request, maxBytes) {
  const cl = request.headers && request.headers.get ? request.headers.get('content-length') : null;
  if (cl && Number(cl) > maxBytes) return { errorCode: 'TOO_LARGE', errorStatus: 413 };
  let text;
  try {
    text = await request.text();
  } catch {
    return { errorCode: 'BAD_JSON', errorStatus: 400 };
  }
  if (text.length > maxBytes) return { errorCode: 'TOO_LARGE', errorStatus: 413 };
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return { errorCode: 'BAD_JSON', errorStatus: 400 };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { errorCode: 'BAD_JSON', errorStatus: 400 };
  return { body };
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
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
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

function countryInput(value) {
  if (value === undefined || value === null || value === '') return { ok: true, value: null };
  if (typeof value !== 'string') return { ok: false };
  const c = value.toUpperCase();
  if (!COUNTRY_CODES.has(c)) return { ok: false };
  return { ok: true, value: c };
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
      run_id TEXT,
      PRIMARY KEY (date, pid, att)
    )`,
    `CREATE TABLE IF NOT EXISTS monitoring (
      day TEXT NOT NULL,
      kind TEXT NOT NULL,
      code TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      last_ts INTEGER NOT NULL,
      PRIMARY KEY (day, kind, code)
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
    `CREATE TABLE IF NOT EXISTS weekly_scores (
      period TEXT NOT NULL,
      pid TEXT NOT NULL,
      country TEXT,
      moves TEXT NOT NULL,
      pulls TEXT,
      score INTEGER NOT NULL,
      depth INTEGER NOT NULL,
      longest INTEGER NOT NULL,
      submitted_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      run_id TEXT,
      PRIMARY KEY (period, pid)
    )`,
    `CREATE TABLE IF NOT EXISTS players (
      pid TEXT PRIMARY KEY,
      name TEXT,
      joined TEXT,
      level INTEGER NOT NULL DEFAULT 1,
      xp INTEGER NOT NULL DEFAULT 0,
      runs INTEGER NOT NULL DEFAULT 0,
      expeditions INTEGER NOT NULL DEFAULT 0,
      gems INTEGER NOT NULL DEFAULT 0,
      rocks INTEGER NOT NULL DEFAULT 0,
      best_chain INTEGER NOT NULL DEFAULT 0,
      coins_earned INTEGER NOT NULL DEFAULT 0,
      mp_wins INTEGER NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      missions_claimed INTEGER NOT NULL DEFAULT 0,
      weekly_plays INTEGER NOT NULL DEFAULT 0,
      best_streak INTEGER NOT NULL DEFAULT 0,
      best_depth INTEGER NOT NULL DEFAULT 0,
      best_score INTEGER NOT NULL DEFAULT 0,
      discoveries INTEGER NOT NULL DEFAULT 0,
      achievements INTEGER NOT NULL DEFAULT 0,
      upgrade_levels INTEGER NOT NULL DEFAULT 0,
      weekly_best INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS player_achievements (
      pid TEXT NOT NULL,
      achievement_id TEXT NOT NULL,
      unlocked_at INTEGER NOT NULL,
      PRIMARY KEY (pid, achievement_id)
    )`,
  ];
  for (const sql of creates) await db.prepare(sql).run();

  const alters = [
    'ALTER TABLE mp_rooms ADD COLUMN result_recorded INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE mp_rooms ADD COLUMN code TEXT',
    'ALTER TABLE mp_members ADD COLUMN energy INTEGER NOT NULL DEFAULT 100',
    'ALTER TABLE mp_members ADD COLUMN items TEXT',
    'ALTER TABLE scores ADD COLUMN run_id TEXT',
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
    'CREATE INDEX IF NOT EXISTS idx_scores_date_pid_score ON scores(date, pid, score DESC)',
    'CREATE INDEX IF NOT EXISTS idx_scores_date_country_pid_score ON scores(date, country, pid, score DESC)',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_scores_run_unique ON scores(run_id) WHERE run_id IS NOT NULL',
    'CREATE INDEX IF NOT EXISTS idx_rate_window ON rate(window)',
    'CREATE INDEX IF NOT EXISTS idx_events_day ON events(day)',
    'CREATE INDEX IF NOT EXISTS idx_mp_country_stats_rank ON mp_country_stats(score_sum DESC, wins DESC)',
    'CREATE INDEX IF NOT EXISTS idx_weekly_period_rank ON weekly_scores(period, score DESC, submitted_at ASC, pid ASC)',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_weekly_run_unique ON weekly_scores(run_id) WHERE run_id IS NOT NULL',
    'CREATE INDEX IF NOT EXISTS idx_players_updated_at ON players(updated_at)',
    'CREATE INDEX IF NOT EXISTS idx_player_achievements_pid ON player_achievements(pid)',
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

async function bumpRate(db, key, window) {
  const row = await db
    .prepare('INSERT INTO rate (pid, window, count) VALUES (?, ?, 1) ON CONFLICT(pid, window) DO UPDATE SET count = count + 1 RETURNING count')
    .bind(key, window)
    .first();
  return (row && Number(row.count)) || 1;
}

// Kept for event analytics rate limiting. Returns the new count for this window.
async function rateLimit(db, key) {
  const window = Math.floor(Date.now() / RATE_WINDOW_MS);
  const count = await bumpRate(db, key, window);
  if (count === 1) {
    await db.prepare('DELETE FROM rate WHERE window < ?').bind(window - 6).run();
  }
  return count;
}

// Hash the network for rate limiting only. The raw address is never stored or logged.
async function networkRateKey(request, window) {
  const headers = request.headers;
  const raw = (headers && headers.get
    ? headers.get('cf-connecting-ip') || String(headers.get('x-forwarded-for') || '').split(',')[0].trim()
    : '') || '';
  if (!raw) return null;
  const data = new TextEncoder().encode('vein-rate|' + window + '|' + raw);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
  return 'n:' + hex;
}

async function legacyRunId(date, pid, moves, pulls) {
  const canonical = JSON.stringify((pulls || []).map((p) => ({ i: p.i || 0, r: p.r || 0, c: p.c || 0 })));
  const data = new TextEncoder().encode('legacy|' + date + '|' + pid + '|' + moves + '|' + canonical);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
  return 'L' + hex;
}

async function bumpMonitoring(db, kind, code, day) {
  const now = Date.now();
  await db.prepare(
    'INSERT INTO monitoring (day, kind, code, count, last_ts) VALUES (?, ?, ?, 1, ?) ON CONFLICT(day, kind, code) DO UPDATE SET count = count + 1, last_ts = excluded.last_ts',
  ).bind(day || todayUtc(), kind, String(code || ''), now).run();
}

async function monitor(env, kind, code) {
  const db = env && env.DB;
  if (!db) return;
  try {
    await ensureSchema(db);
    await bumpMonitoring(db, kind, code);
  } catch {}
}

function dayCutoff(now, days) {
  return new Date(now - days * 86400000).toISOString().slice(0, 10);
}

async function housekeeping(db, now = Date.now()) {
  const window = Math.floor(now / RATE_WINDOW_MS);
  const deleted = {};
  deleted.scores = Number((await db.prepare('DELETE FROM scores WHERE date < ?').bind(dayCutoff(now, RETENTION.scoresDays)).run()).meta?.changes) || 0;
  deleted.countryTotals = Number((await db.prepare('DELETE FROM country_totals WHERE date < ?').bind(dayCutoff(now, RETENTION.scoresDays)).run()).meta?.changes) || 0;
  deleted.rate = Number((await db.prepare('DELETE FROM rate WHERE window < ?').bind(window - 6).run()).meta?.changes) || 0;
  deleted.events = Number((await db.prepare('DELETE FROM events WHERE day < ?').bind(dayCutoff(now, RETENTION.eventsDays)).run()).meta?.changes) || 0;
  deleted.weekly = Number((await db.prepare('DELETE FROM weekly_scores WHERE period < ?').bind(dayCutoff(now, RETENTION.eventsDays)).run()).meta?.changes) || 0;
  deleted.monitoring = Number((await db.prepare('DELETE FROM monitoring WHERE day < ?').bind(dayCutoff(now, RETENTION.monitoringDays)).run()).meta?.changes) || 0;
  return deleted;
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
  // One query per ranking read. Ties share the same rank.
  const row = await db.prepare(
    `WITH best AS (SELECT pid, MAX(score) AS score FROM scores WHERE date = ? GROUP BY pid)
     SELECT COUNT(*) AS total, COALESCE(SUM(score), 0) AS sum,
       COALESCE(SUM(CASE WHEN score > COALESCE((SELECT score FROM best WHERE pid = ?), ?) THEN 1 ELSE 0 END), 0) AS better,
       COALESCE(SUM(CASE WHEN score < COALESCE((SELECT score FROM best WHERE pid = ?), ?) THEN 1 ELSE 0 END), 0) AS below
     FROM best`,
  ).bind(date, pid, best, pid, best).first();
  const total = Number(row && row.total) || 0;
  const sum = Number(row && row.sum) || 0;
  const better = Number(row && row.better) || 0;
  const below = Number(row && row.below) || 0;
  const percentile = total <= 1 ? 100 : Math.round((below / (total - 1)) * 100);
  return {
    percentile,
    globalRank: better + 1,
    playersToday: total,
    globalAvg: total > 0 ? Math.round(sum / total) : 0,
  };
}

function validPull(p) {
  return !!p && typeof p === 'object' && !Array.isArray(p)
    && Number.isInteger(p.i) && p.i >= 0 && p.i <= 10000
    && Number.isInteger(p.r) && p.r >= 0 && p.r <= 10000
    && Number.isInteger(p.c) && p.c >= 0 && p.c < CONFIG.cols;
}

async function handleScore(request, env) {
  const fail = async (code, status, extra) => {
    await monitor(env, 'score_fail', code);
    return err(code, status, extra);
  };
  if (!originOk(request)) return fail('BAD_ORIGIN', 403);
  const parsed = await readJsonBody(request, 4096);
  if (parsed.errorCode) return fail(parsed.errorCode, parsed.errorStatus);
  const body = parsed.body;
  const { date, moves, pulls, country: clientCountry, runId: clientRunId } = body;
  if (typeof body.pid !== 'string' || !PID_RE.test(body.pid)) return fail('BAD_PID', 400);
  if (!validDate(date)) return fail('BAD_DATE', 400);
  if (typeof moves !== 'string' || moves.length === 0 || moves.length > 2048) return fail('BAD_MOVES', 400);
  if (body.salt !== undefined && !Number.isInteger(body.salt)) return fail('BAD_SALT', 400);
  let pullList = [];
  if (pulls !== undefined) {
    if (!Array.isArray(pulls) || pulls.length > 500 || !pulls.every(validPull)) return fail('BAD_PULLS', 400);
    pullList = pulls;
  }
  const cc = countryInput(clientCountry);
  if (!cc.ok) return fail('BAD_COUNTRY', 400);
  if (clientRunId !== undefined && (typeof clientRunId !== 'string' || !RUN_ID_RE.test(clientRunId))) return fail('BAD_RUN_ID', 400);
  if (body.ruleVersion !== undefined && !Number.isInteger(body.ruleVersion)) return fail('BAD_RULE_VERSION', 400);
  for (const field of ['score', 'clientScore', 'depth', 'longest']) {
    const v = body[field];
    if (v !== undefined && (!Number.isInteger(v) || v < 0)) return fail('BAD_SCORE', 400);
  }
  const pid = body.pid.toLowerCase();

  // Version handshake: accept runs from any client version. The server replays
  // the moves with the current engine, so a stale cached client can still
  // submit instead of losing its run.

  const t = todayUtc();
  if (date > t) return fail('FUTURE_DATE', 400);
  if (date < CONFIG.launchDate) return fail('BEFORE_LAUNCH', 400);
  const dateEnd = Date.parse(date + 'T00:00:00Z') + 2 * 86400000;
  if (Date.now() > dateEnd) return fail('DATE_EXPIRED', 400);

  const serverSalt = dailySalt(date);
  if (body.salt !== undefined && body.salt !== serverSalt) {
    return fail('STALE_SALT', 409, { salt: serverSalt, ruleVersion: CONFIG.ruleVersion });
  }

  const db = env.DB;
  await ensureSchema(db);
  const countryClean = countryFromRequest(request) || cc.value;
  const window = Math.floor(Date.now() / RATE_WINDOW_MS);
  if ((await bumpRate(db, pid, window)) > RATE_LIMITS.pid) return fail('RATE_LIMITED', 429);
  const netKey = await networkRateKey(request, window);
  if (netKey && (await bumpRate(db, netKey, window)) > RATE_LIMITS.network) return fail('RATE_LIMITED', 429);
  if (countryClean && (await bumpRate(db, 'c:' + countryClean, window)) > RATE_LIMITS.country) return fail('RATE_LIMITED', 429);

  const seed = dailySeed(date, serverSalt);
  const res = simulate(seed, moves, pullList);
  if (!res.valid) return fail('INVALID_MOVES', 400);
  for (const [field, actual] of [['score', res.score], ['clientScore', res.score], ['depth', res.depth], ['longest', res.longest]]) {
    if (body[field] !== undefined && body[field] !== actual) return fail('SCORE_MISMATCH', 400, { field });
  }

  const runId = clientRunId || await legacyRunId(date, pid, moves, pullList);
  const dupRow = await db.prepare('SELECT date, pid, att, score, depth, longest FROM scores WHERE run_id = ?').bind(runId).first();
  if (dupRow) {
    if (dupRow.date !== date || dupRow.pid !== pid) return fail('RUN_ID_CONFLICT', 409);
    const dupBest = dupRow.score;
    const rank = await countryRank(db, date, countryClean);
    const summary = await scoreSummary(db, date, pid, dupBest);
    return json({
      ok: true, score: dupRow.score, depth: dupRow.depth, longest: dupRow.longest, best: dupBest,
      attemptsUsed: dupRow.att, countryRank: rank, ...summary, duplicate: true,
    });
  }

  // Atomic attempt guard: one conditional INSERT decides and reserves the attempt.
  let changes = 0;
  try {
    const ins = await db.prepare(
      `INSERT INTO scores (date, pid, att, salt, country, moves, score, depth, longest, submitted_at, run_id)
       SELECT ?, ?, COALESCE(MAX(att), 0) + 1, ?, ?, ?, ?, ?, ?, ?, ?
       FROM scores WHERE date = ? AND pid = ?
       HAVING COUNT(*) < ?`,
    ).bind(date, pid, serverSalt, countryClean, moves, res.score, res.depth, res.longest, Date.now(), runId, date, pid, CONFIG.maxAttempts).run();
    changes = Number(ins && ((ins.meta && ins.meta.changes) || ins.changes)) || 0;
  } catch (e) {
    const raced = await db.prepare('SELECT date, pid, att, score, depth, longest FROM scores WHERE run_id = ?').bind(runId).first();
    if (raced && raced.date === date && raced.pid === pid) {
      const rank = await countryRank(db, date, countryClean);
      const summary = await scoreSummary(db, date, pid, raced.score);
      return json({
        ok: true, score: raced.score, depth: raced.depth, longest: raced.longest, best: raced.score,
        attemptsUsed: raced.att, countryRank: rank, ...summary, duplicate: true,
      });
    }
    const msg = String((e && e.message) || '');
    if (!/UNIQUE/i.test(msg)) throw e;
  }
  if (!changes) {
    const raced = await db.prepare('SELECT date, pid, att, score, depth, longest FROM scores WHERE run_id = ?').bind(runId).first();
    if (raced && raced.date === date && raced.pid === pid) {
      const rank = await countryRank(db, date, countryClean);
      const summary = await scoreSummary(db, date, pid, raced.score);
      return json({
        ok: true, score: raced.score, depth: raced.depth, longest: raced.longest, best: raced.score,
        attemptsUsed: raced.att, countryRank: rank, ...summary, duplicate: true,
      });
    }
    return fail('NO_ATTEMPTS', 409);
  }
  const saved = await db.prepare('SELECT att FROM scores WHERE run_id = ?').bind(runId).first();
  const att = saved ? saved.att : 1;

  // Rebuild aggregates so zero scores, retries and country edits stay exact.
  await recomputeCountryTotals(db, date);
  dailyCacheFor(db).delete(date);

  const bestRow = await db.prepare('SELECT MAX(score) AS best FROM scores WHERE date = ? AND pid = ?').bind(date, pid).first();
  const best = bestRow && bestRow.best != null ? bestRow.best : res.score;
  const rank = await countryRank(db, date, countryClean);
  const summary = await scoreSummary(db, date, pid, best);

  return json({
    ok: true, score: res.score, depth: res.depth, longest: res.longest, best,
    attemptsUsed: att, countryRank: rank, ...summary,
  });
}

async function rankingRows(db, date) {
  // One query: best score per player per country, without double counting.
  const res = await db.prepare(
    `WITH best AS (
       SELECT country, pid, MAX(score) AS best FROM scores
       WHERE date = ? AND country IS NOT NULL
       GROUP BY country, pid
     )
     SELECT country, COUNT(*) AS n, COALESCE(SUM(best), 0) AS sum FROM best GROUP BY country`,
  ).bind(date).all();
  return res.results || [];
}

async function countryRank(db, date, country) {
  if (!country) return null;
  const rows = await rankingRows(db, date);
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
    .sort((a, b) => (b.shrunk - a.shrunk) || (b.n - a.n) || String(a.c).localeCompare(String(b.c)));
  const mine = ranked.find((r) => r.c === country);
  if (!mine) return null;
  return 1 + ranked.filter((r) => r.shrunk > mine.shrunk).length;
}

const dailyCache = new WeakMap();

function dailyCacheFor(db) {
  let m = dailyCache.get(db);
  if (!m) { m = new Map(); dailyCache.set(db, m); }
  return m;
}

async function handleDaily(request, env) {
  const url = new URL(request.url);
  const rawDate = url.searchParams.get('date');
  const date = rawDate === null ? todayUtc() : rawDate;
  if (!validDate(date)) return err('BAD_DATE', 400);
  if (date > todayUtc()) return err('FUTURE_DATE', 400);
  if (date < CONFIG.launchDate) return err('BEFORE_LAUNCH', 400);

  const cache = dailyCacheFor(env.DB);
  const cached = cache.get(date);
  if (cached && cached.exp > Date.now()) {
    return json(cached.data);
  }

  const db = env.DB;
  await ensureSchema(db);

  // Ranking read: one query, best per player per country, no double counting.
  const rows = await rankingRows(db, date);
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
  cache.set(date, { data, exp: Date.now() + 60000 });
  return json(data);
}

// VEIN 2.0 weekly challenge: one deterministic mine per UTC week, one best
// verified score per player per period. Period comes from server time only.
const WEEKLY_TOP_LIMIT = 50;

async function weeklyRankFor(db, period, pid, row) {
  const ahead = await db.prepare(
    `SELECT COUNT(*) AS c FROM weekly_scores WHERE period = ? AND (
       score > ? OR (score = ? AND (submitted_at < ? OR (submitted_at = ? AND pid < ?)))
     )`,
  ).bind(period, row.score, row.score, row.submitted_at, row.submitted_at, pid).first();
  return (Number(ahead && ahead.c) || 0) + 1;
}

async function handleWeekly(request, env) {
  const url = new URL(request.url);
  const pidRaw = url.searchParams.get('pid');
  if (pidRaw !== null && pidRaw !== '' && !PID_RE.test(pidRaw)) return err('BAD_PID', 400);
  const pid = pidRaw ? pidRaw.toLowerCase() : null;
  const db = env.DB;
  await ensureSchema(db);
  const now = Date.now();
  const period = weeklyPeriodKey(now);
  const bounds = weeklyPeriodBounds(period);
  const seed = weeklySeed(period);
  const rows = await db.prepare(
    `SELECT pid, country, score, depth, longest, submitted_at FROM weekly_scores
     WHERE period = ? ORDER BY score DESC, submitted_at ASC, pid ASC LIMIT ?`,
  ).bind(period, WEEKLY_TOP_LIMIT).all();
  const entries = (rows.results || []).map((r, i) => ({
    rank: i + 1,
    pid: r.pid,
    country: r.country || null,
    score: Number(r.score) || 0,
    depth: Number(r.depth) || 0,
    longest: Number(r.longest) || 0,
  }));
  const totalRow = await db.prepare('SELECT COUNT(*) AS c FROM weekly_scores WHERE period = ?').bind(period).first();
  const total = Number(totalRow && totalRow.c) || 0;
  let me = null;
  if (pid) {
    const mine = await db.prepare(
      'SELECT pid, country, score, depth, longest, submitted_at FROM weekly_scores WHERE period = ? AND pid = ?',
    ).bind(period, pid).first();
    if (mine) {
      const rank = await weeklyRankFor(db, period, pid, mine);
      me = {
        rank,
        pid,
        country: mine.country || null,
        score: Number(mine.score) || 0,
        best: Number(mine.score) || 0,
        depth: Number(mine.depth) || 0,
        longest: Number(mine.longest) || 0,
      };
    }
  }
  return json({ ok: true, period, seed, serverTime: now, periodStart: bounds.start, periodEnd: bounds.end, total, entries, me });
}

async function handleWeeklySubmit(request, env) {
  const fail = async (code, status, extra) => {
    await monitor(env, 'weekly_fail', code);
    return err(code, status, extra);
  };
  if (!originOk(request)) return fail('BAD_ORIGIN', 403);
  const parsed = await readJsonBody(request, 4096);
  if (parsed.errorCode) return fail(parsed.errorCode, parsed.errorStatus);
  const body = parsed.body;
  const { moves, pulls, country: clientCountry, runId: clientRunId } = body;
  if (typeof body.pid !== 'string' || !PID_RE.test(body.pid)) return fail('BAD_PID', 400);
  if (typeof moves !== 'string' || moves.length === 0 || moves.length > 2048) return fail('BAD_MOVES', 400);
  let pullList = [];
  if (pulls !== undefined) {
    if (!Array.isArray(pulls) || pulls.length > 500 || !pulls.every(validPull)) return fail('BAD_PULLS', 400);
    pullList = pulls;
  }
  const cc = countryInput(clientCountry);
  if (!cc.ok) return fail('BAD_COUNTRY', 400);
  if (clientRunId !== undefined && (typeof clientRunId !== 'string' || !RUN_ID_RE.test(clientRunId))) return fail('BAD_RUN_ID', 400);
  if (body.ruleVersion !== undefined && !Number.isInteger(body.ruleVersion)) return fail('BAD_RULE_VERSION', 400);
  for (const field of ['score', 'clientScore', 'depth', 'longest']) {
    const v = body[field];
    if (v !== undefined && (!Number.isInteger(v) || v < 0)) return fail('BAD_SCORE', 400);
  }
  const pid = body.pid.toLowerCase();
  const db = env.DB;
  await ensureSchema(db);
  const countryClean = countryFromRequest(request) || cc.value;
  const window = Math.floor(Date.now() / RATE_WINDOW_MS);
  if ((await bumpRate(db, 'w:' + pid, window)) > RATE_LIMITS.pid) return fail('RATE_LIMITED', 429);
  const netKey = await networkRateKey(request, window);
  if (netKey && (await bumpRate(db, netKey, window)) > RATE_LIMITS.network) return fail('RATE_LIMITED', 429);
  if (countryClean && (await bumpRate(db, 'c:' + countryClean, window)) > RATE_LIMITS.country) return fail('RATE_LIMITED', 429);

  // The server decides the period from its own clock, never from the client.
  const now = Date.now();
  const period = weeklyPeriodKey(now);
  const seed = weeklySeed(period);
  const res = simulate(seed, moves, pullList);
  if (!res.valid) return fail('INVALID_MOVES', 400);
  for (const [field, actual] of [['score', res.score], ['clientScore', res.score], ['depth', res.depth], ['longest', res.longest]]) {
    if (body[field] !== undefined && body[field] !== actual) return fail('SCORE_MISMATCH', 400, { field });
  }

  const runId = clientRunId || await legacyRunId('weekly|' + period, pid, moves, pullList);
  const respond = async (duplicate, didImprove) => {
    const bestRow = await db.prepare(
      'SELECT pid, country, score, depth, longest, submitted_at FROM weekly_scores WHERE period = ? AND pid = ?',
    ).bind(period, pid).first();
    const rank = await weeklyRankFor(db, period, pid, bestRow);
    const totalRow = await db.prepare('SELECT COUNT(*) AS c FROM weekly_scores WHERE period = ?').bind(period).first();
    return json({
      ok: true,
      period,
      seed,
      serverTime: now,
      score: res.score,
      depth: res.depth,
      longest: res.longest,
      best: Number(bestRow.score) || 0,
      bestDepth: Number(bestRow.depth) || 0,
      bestLongest: Number(bestRow.longest) || 0,
      rank,
      total: Number(totalRow && totalRow.c) || 0,
      improved: !!didImprove,
      ...(duplicate ? { duplicate: true } : {}),
    });
  };

  const dupRow = await db.prepare('SELECT period, pid FROM weekly_scores WHERE run_id = ?').bind(runId).first();
  if (dupRow) {
    if (dupRow.period !== period || dupRow.pid !== pid) return fail('RUN_ID_CONFLICT', 409);
    return respond(true, false);
  }
  const prev = await db.prepare('SELECT score FROM weekly_scores WHERE period = ? AND pid = ?').bind(period, pid).first();
  const improved = !prev || res.score > (Number(prev.score) || 0);
  try {
    // One best row per player per period: a higher verified score replaces it,
    // an equal or lower score keeps the earlier row and its earlier submission time.
    await db.prepare(
      `INSERT INTO weekly_scores (period, pid, country, moves, pulls, score, depth, longest, submitted_at, updated_at, run_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(period, pid) DO UPDATE SET
         country = excluded.country,
         moves = excluded.moves,
         pulls = excluded.pulls,
         score = excluded.score,
         depth = excluded.depth,
         longest = excluded.longest,
         submitted_at = excluded.submitted_at,
         updated_at = excluded.updated_at,
         run_id = excluded.run_id
       WHERE excluded.score > weekly_scores.score`,
    ).bind(period, pid, countryClean, moves, JSON.stringify(pullList), res.score, res.depth, res.longest, now, now, runId).run();
  } catch (e) {
    const raced = await db.prepare('SELECT period, pid FROM weekly_scores WHERE run_id = ?').bind(runId).first();
    if (raced) {
      if (raced.period !== period || raced.pid !== pid) return fail('RUN_ID_CONFLICT', 409);
      return respond(true, false);
    }
    throw e;
  }
  return respond(false, improved);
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
    try { await bumpMonitoring(db, 'db_error', 'MP_RESULT'); } catch {}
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
    try { await bumpMonitoring(db, 'db_error', 'MP_PRUNE'); } catch {}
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
    try { await bumpMonitoring(db, 'db_error', 'MP_START'); } catch {}
  }
}

// Live rooms are disabled until scores are verified server-side. Set ENABLE_MP=1 to expose them again.
function mpEnabled(env) {
  return !!(env && env.ENABLE_MP === '1');
}

async function handleMpJoin(request, env) {
  if (!originOk(request)) return err('BAD_ORIGIN', 403);
  if (!mpEnabled(env)) return err('MP_DISABLED', 503);
  const parsed = await readJsonBody(request, 2048);
  if (parsed.errorCode) return err(parsed.errorCode, parsed.errorStatus);
  const body = parsed.body;
  const { code: joinCode } = body;
  if (typeof body.pid !== 'string' || !PID_RE.test(body.pid)) return err('BAD_PID', 400);
  if (joinCode !== undefined && (typeof joinCode !== 'string' || joinCode.length > 32)) return err('BAD_CODE', 400);
  const cc = countryInput(body.country);
  if (!cc.ok) return err('BAD_COUNTRY', 400);
  let clientColors = null;
  if (body.colors !== undefined) {
    if (!body.colors || typeof body.colors !== 'object' || Array.isArray(body.colors)) return err('BAD_COLORS', 400);
    let s;
    try { s = JSON.stringify(body.colors); } catch { return err('BAD_COLORS', 400); }
    if (s.length > 1024) return err('BAD_COLORS', 400);
    clientColors = body.colors;
  }
  const clientItems = clientColors ? JSON.stringify({ colors: clientColors }) : null;
  const pid = body.pid.toLowerCase();
  const countryClean = countryFromRequest(request) || cc.value;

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
  const pidRaw = url.searchParams.get('pid');
  if (!roomId || roomId.length > 64 || !pidRaw) return err('BAD_PARAMS', 400);
  if (!PID_RE.test(pidRaw)) return err('BAD_PID', 400);
  const pid = pidRaw.toLowerCase();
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
  const parsed = await readJsonBody(request, 2048);
  if (parsed.errorCode) return err(parsed.errorCode, parsed.errorStatus);
  const body = parsed.body;
  if (typeof body.roomId !== 'string' || body.roomId.length === 0 || body.roomId.length > 64) return err('BAD_PARAMS', 400);
  if (typeof body.pid !== 'string' || !PID_RE.test(body.pid)) return err('BAD_PID', 400);
  const pid = body.pid.toLowerCase();
  const roomId = body.roomId;
  const nums = {};
  for (const [key, max] of [['score', 1000000000], ['depth', 1000000000], ['chain', 1000000000], ['energy', 1000], ['row', 100000], ['col', 1000]]) {
    const v = body[key];
    if (v === undefined) { nums[key] = 0; continue; }
    if (!Number.isInteger(v) || v < 0 || v > max) return err('BAD_PARAMS', 400);
    nums[key] = v;
  }
  if (body.alive !== undefined && typeof body.alive !== 'boolean') return err('BAD_PARAMS', 400);
  const alive = body.alive === true;
  let itemsValue = null;
  if (body.items !== undefined && body.items !== null) {
    if (typeof body.items === 'string') {
      if (body.items.length > 2048) return err('BAD_ITEMS', 400);
      itemsValue = body.items;
    } else if (typeof body.items === 'object' && !Array.isArray(body.items)) {
      let s;
      try { s = JSON.stringify(body.items); } catch { return err('BAD_ITEMS', 400); }
      if (s.length > 2048) return err('BAD_ITEMS', 400);
      itemsValue = s;
    } else {
      return err('BAD_ITEMS', 400);
    }
  }
  const { score, depth, chain, energy, row, col } = nums;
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
    .bind(newScore, newDepth, chain, energy, itemsValue, newAlive, row, col, now, roomId, pid)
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
  const parsed = await readJsonBody(request, 2048);
  if (parsed.errorCode) return err(parsed.errorCode, parsed.errorStatus);
  const body = parsed.body;
  const { roomId, role } = body;
  if (typeof roomId !== 'string' || roomId.length === 0 || roomId.length > 64) return err('BAD_PARAMS', 400);
  if (typeof body.pid !== 'string' || !PID_RE.test(body.pid)) return err('BAD_PID', 400);
  if (role !== undefined && role !== 'host' && role !== 'guest') return err('BAD_PARAMS', 400);
  const pid = body.pid.toLowerCase();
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

function tokenMatches(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string') return false;
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

function adminAuth(request, env) {
  const expected = env && env.ADMIN_TOKEN;
  if (!expected) return { error: err('ADMIN_DISABLED', 503) };
  const auth = (request.headers.get('authorization') || '').trim();
  const given = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : (request.headers.get('x-admin-token') || '').trim();
  if (!tokenMatches(given, expected)) return { error: err('UNAUTHORIZED', 401) };
  return { ok: true };
}

async function handleAdminMonitoring(request, env) {
  const auth = adminAuth(request, env);
  if (auth.error) return auth.error;
  const url = new URL(request.url);
  const date = url.searchParams.get('date');
  if (date !== null && !validDate(date)) return err('BAD_DATE', 400);
  const db = env.DB;
  await ensureSchema(db);
  const rows = date
    ? await db.prepare('SELECT day, kind, code, count, last_ts FROM monitoring WHERE day = ? ORDER BY count DESC, kind ASC, code ASC').bind(date).all()
    : await db.prepare('SELECT day, kind, code, count, last_ts FROM monitoring ORDER BY day DESC, count DESC, kind ASC LIMIT 200').all();
  return json({
    ok: true,
    date: date || null,
    monitoring: (rows.results || []).map((r) => ({ day: r.day, kind: r.kind, code: r.code, count: r.count, lastTs: r.last_ts })),
  });
}

async function handleAdminCleanup(request, env) {
  const auth = adminAuth(request, env);
  if (auth.error) return auth.error;
  const cl = request.headers && request.headers.get ? request.headers.get('content-length') : null;
  if (cl && Number(cl) > 1024) return err('TOO_LARGE', 413);
  const db = env.DB;
  await ensureSchema(db);
  const deleted = await housekeeping(db);
  return json({ ok: true, deleted });
}


const ALLOWED_EVENTS = new Set([
  'app_open', 'run_start', 'run_end', 'expedition_start', 'expedition_level_end',
  'expedition_end', 'upgrade_purchased', 'discovery_unlocked', 'achievement_unlocked',
  'mission_claimed', 'calendar_claimed', 'weekly_submit', 'competition_open',
  'profile_open', 'name_set', 'purchase_blocked', 'ad_offer_shown',
]);

const PROFILE_ALIASES = {
  'name': ['name'],
  'joined': ['joined', 'joinedDate', 'joined_date'],
  'level': ['level'],
  'xp': ['xp'],
  'runs': ['runs'],
  'expeditions': ['expeditions'],
  'gems': ['gems'],
  'rocks': ['rocks', 'rocksBroken', 'rocks_broken'],
  'bestChain': ['bestChain', 'best_chain'],
  'coinsEarned': ['coinsEarned', 'coins_earned'],
  'mpWins': ['mpWins', 'mp_wins'],
  'streak': ['streak'],
  'missionsClaimed': ['missionsClaimed', 'missions_claimed'],
  'weeklyPlays': ['weeklyPlays', 'weekly_plays'],
  'bestStreak': ['bestStreak', 'best_streak'],
  'bestDepth': ['bestDepth', 'best_depth'],
  'bestScore': ['bestScore', 'best_score'],
  'discoveries': ['discoveries', 'discoveriesFound', 'discoveries_found'],
  'achievements': ['achievements', 'achievementsUnlocked', 'achievements_unlocked'],
  'upgradeLevels': ['upgradeLevels', 'totalUpgradeLevels', 'total_upgrade_levels', 'upgrades'],
  'weeklyBest': ['weeklyBest', 'weekly_best'],
  'achievementIds': ['achievementIds', 'achievement_ids', 'unlockedAchievements', 'unlocked_achievements', 'achievementsList'],
};

const LIFETIME_FIELDS = ['level','xp','runs','expeditions','gems','rocks','bestChain','coinsEarned','mpWins','streak','missionsClaimed','weeklyPlays','bestStreak','bestDepth','bestScore','discoveries','achievements','upgradeLevels','weeklyBest'];

function profileFromRow(row, achIds) {
  if (!row) return null;
  return {
    pid: row.pid,
    name: row.name || null,
    joined: row.joined || null,
    level: Number(row.level) || 1,
    xp: Number(row.xp) || 0,
    runs: Number(row.runs) || 0,
    expeditions: Number(row.expeditions) || 0,
    gems: Number(row.gems) || 0,
    rocks: Number(row.rocks) || 0,
    bestChain: Number(row.best_chain) || 0,
    coinsEarned: Number(row.coins_earned) || 0,
    mpWins: Number(row.mp_wins) || 0,
    streak: Number(row.streak) || 0,
    missionsClaimed: Number(row.missions_claimed) || 0,
    weeklyPlays: Number(row.weekly_plays) || 0,
    bestStreak: Number(row.best_streak) || 0,
    bestDepth: Number(row.best_depth) || 0,
    bestScore: Number(row.best_score) || 0,
    discoveries: Number(row.discoveries) || 0,
    achievements: Number(row.achievements) || 0,
    upgradeLevels: Number(row.upgrade_levels) || 0,
    weeklyBest: Number(row.weekly_best) || 0,
    updatedAt: Number(row.updated_at) || 0,
    achievementIds: Array.isArray(achIds) ? achIds : [],
  };
}

function sanitizeProfileName(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') return undefined;
  const text = raw.trim();
  if (!text) return null;
  if (/[<>]/.test(text)) return undefined;
  if (text.length > 16) return undefined;
  const cleaned = text.replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim();
  if (cleaned.length < 2 || cleaned.length > 16) return undefined;
  return cleaned;
}

function validateJoined(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const t = Date.parse(raw + 'T00:00:00Z');
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== raw) return undefined;
  return raw;
}

function canonicalProfile(body) {
  const out = {};
  const unknown = [];
  const provided = new Set();
  const byCanonical = {};
  for (const [canon, aliases] of Object.entries(PROFILE_ALIASES)) {
    for (const a of aliases) byCanonical[a] = canon;
  }
  for (const [k, v] of Object.entries(body || {})) {
    const canon = byCanonical[k];
    if (!canon) { unknown.push(k); continue; }
    provided.add(canon);
    out[canon] = v;
  }
  if (unknown.length) return { error: 'BAD_PROFILE', unknown };
  if (provided.has('name')) {
    const n = sanitizeProfileName(out.name);
    if (n === undefined) return { error: 'BAD_PROFILE' };
    out.name = n;
  }
  if (provided.has('joined')) {
    const j = validateJoined(out.joined);
    if (j === undefined) return { error: 'BAD_PROFILE' };
    out.joined = j;
  }
  const intFields = ['level','xp','runs','expeditions','gems','rocks','bestChain','coinsEarned','mpWins','streak','missionsClaimed','weeklyPlays','bestStreak','bestDepth','bestScore','discoveries','achievements','upgradeLevels','weeklyBest'];
  const limits = { level: 100000, xp: 1000000000, upgradeLevels: 10000 };
  for (const f of intFields) {
    if (!provided.has(f)) continue;
    const v = out[f];
    if (v === null) { out[f] = 0; continue; }
    if (typeof v !== 'number' || !Number.isFinite(v) || !Number.isInteger(v) || v < 0) return { error: 'BAD_PROFILE' };
    const lim = limits[f] || 1000000000;
    if (v > lim) return { error: 'BAD_PROFILE' };
  }
  if (provided.has('achievementIds')) {
    if (!Array.isArray(out.achievementIds)) return { error: 'BAD_PROFILE' };
    if (out.achievementIds.length > 1000) return { error: 'BAD_PROFILE' };
    const clean = [];
    for (const id of out.achievementIds) {
      if (typeof id !== 'string' || id.length < 1 || id.length > 64) return { error: 'BAD_PROFILE' };
      clean.push(id);
    }
    out.achievementIds = clean;
  }
  return { profile: out, provided };
}

async function handleProfileGet(request, env) {
  if (!originOk(request)) return err('BAD_ORIGIN', 403);
  const url = new URL(request.url);
  const pidRaw = url.searchParams.get('pid');
  if (typeof pidRaw !== 'string' || !PID_RE.test(pidRaw)) return err('BAD_PID', 400);
  const pid = pidRaw.toLowerCase();
  const db = env.DB;
  await ensureSchema(db);
  const count = await rateLimit(db, 'p:' + pid);
  if (count > 300) return err('RATE_LIMITED', 429);
  const row = await db.prepare('SELECT * FROM players WHERE pid = ?').bind(pid).first();
  const achRows = await db.prepare('SELECT achievement_id FROM player_achievements WHERE pid = ?').bind(pid).all();
  const achIds = (achRows.results || []).map((r) => r.achievement_id);
  const profile = profileFromRow(row, achIds);
  if (!profile) return json({ ok: true, pid, profile: null });
  return json({ ok: true, pid, profile, ...profile });
}

async function handleProfilePost(request, env) {
  if (!originOk(request)) return err('BAD_ORIGIN', 403);
  const parsed = await readJsonBody(request, 8192);
  if (parsed.errorCode) return err(parsed.errorCode, parsed.errorStatus);
  const body = parsed.body;
  if (typeof body.pid !== 'string' || !PID_RE.test(body.pid)) return err('BAD_PID', 400);
  const pid = body.pid.toLowerCase();

  let rawProfile = {};
  if (body.profile && typeof body.profile === 'object' && !Array.isArray(body.profile)) {
    const topAllowed = new Set(['pid', 'profile', 'updatedAt', 'updated_at']);
    for (const k of Object.keys(body)) {
      if (!topAllowed.has(k)) return err('BAD_PROFILE', 400);
    }
    rawProfile = body.profile;
  } else if (body.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
    const topAllowed = new Set(['pid', 'data', 'updatedAt', 'updated_at']);
    for (const k of Object.keys(body)) {
      if (!topAllowed.has(k)) return err('BAD_PROFILE', 400);
    }
    rawProfile = body.data;
  } else {
    for (const [k, v] of Object.entries(body)) {
      if (k === 'pid') continue;
      rawProfile[k] = v;
    }
  }

  const v = canonicalProfile(rawProfile);
  if (v.error) return err(v.error, 400);
  const incoming = v.profile;

  const db = env.DB;
  await ensureSchema(db);
  const count = await rateLimit(db, 'p:' + pid);
  if (count > 300) return err('RATE_LIMITED', 429);

  const row = await db.prepare('SELECT * FROM players WHERE pid = ?').bind(pid).first();
  const existing = profileFromRow(row, null);

  const merged = existing ? { ...existing } : {
    pid, name: null, joined: null, level: 1, xp: 0, runs: 0, expeditions: 0, gems: 0, rocks: 0,
    bestChain: 0, coinsEarned: 0, mpWins: 0, streak: 0, missionsClaimed: 0, weeklyPlays: 0,
    bestStreak: 0, bestDepth: 0, bestScore: 0, discoveries: 0, achievements: 0, upgradeLevels: 0,
    weeklyBest: 0, updatedAt: 0, achievementIds: [],
  };
  if (incoming.name !== undefined) merged.name = incoming.name;
  if (incoming.joined !== undefined) merged.joined = incoming.joined;
  for (const f of LIFETIME_FIELDS) {
    if (incoming[f] !== undefined) {
      if (existing && incoming[f] < (existing[f] || 0)) return err('BAD_PROFILE', 400);
      merged[f] = Math.max(merged[f] || 0, incoming[f]);
    }
  }
  if (incoming.achievementIds !== undefined) {
    const set = new Set([...(merged.achievementIds || []), ...incoming.achievementIds]);
    merged.achievementIds = [...set];
    merged.achievements = Math.max(merged.achievements || 0, merged.achievementIds.length);
  }
  merged.updatedAt = Date.now();

  const achIds = merged.achievementIds || [];
  await db.prepare(
    `INSERT INTO players (pid, name, joined, level, xp, runs, expeditions, gems, rocks, best_chain, coins_earned, mp_wins, streak, missions_claimed, weekly_plays, best_streak, best_depth, best_score, discoveries, achievements, upgrade_levels, weekly_best, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(pid) DO UPDATE SET
       name=excluded.name, joined=excluded.joined, level=excluded.level, xp=excluded.xp,
       runs=excluded.runs, expeditions=excluded.expeditions, gems=excluded.gems, rocks=excluded.rocks,
       best_chain=excluded.best_chain, coins_earned=excluded.coins_earned, mp_wins=excluded.mp_wins,
       streak=excluded.streak, missions_claimed=excluded.missions_claimed, weekly_plays=excluded.weekly_plays,
       best_streak=excluded.best_streak, best_depth=excluded.best_depth, best_score=excluded.best_score,
       discoveries=excluded.discoveries, achievements=excluded.achievements, upgrade_levels=excluded.upgrade_levels,
       weekly_best=excluded.weekly_best, updated_at=excluded.updated_at`,
  ).bind(
    pid,
    merged.name,
    merged.joined,
    merged.level || 1,
    merged.xp || 0,
    merged.runs || 0,
    merged.expeditions || 0,
    merged.gems || 0,
    merged.rocks || 0,
    merged.bestChain || 0,
    merged.coinsEarned || 0,
    merged.mpWins || 0,
    merged.streak || 0,
    merged.missionsClaimed || 0,
    merged.weeklyPlays || 0,
    merged.bestStreak || 0,
    merged.bestDepth || 0,
    merged.bestScore || 0,
    merged.discoveries || 0,
    merged.achievements || 0,
    merged.upgradeLevels || 0,
    merged.weeklyBest || 0,
    merged.updatedAt,
  ).run();

  for (const id of achIds) {
    await db.prepare('INSERT OR IGNORE INTO player_achievements (pid, achievement_id, unlocked_at) VALUES (?, ?, ?)').bind(pid, id, merged.updatedAt).run();
  }

  const finalProfile = profileFromRow(await db.prepare('SELECT * FROM players WHERE pid = ?').bind(pid).first(), achIds);
  return json({ ok: true, pid, profile: finalProfile, ...finalProfile });
}

function validateEventProps(props) {
  if (props === undefined || props === null) return { ok: true, value: null };
  if (typeof props !== 'object' || Array.isArray(props)) return { ok: false };
  const keys = Object.keys(props);
  if (keys.length > 12) return { ok: false };
  const out = {};
  for (const k of keys) {
    if (typeof k !== 'string' || k.length < 1 || k.length > 32) return { ok: false };
    const v = props[k];
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) return { ok: false };
      out[k] = v;
    } else if (typeof v === 'string') {
      if (v.length > 80) return { ok: false };
      out[k] = v;
    } else if (typeof v === 'boolean') {
      out[k] = v;
    } else {
      return { ok: false };
    }
  }
  let s;
  try { s = JSON.stringify(out); } catch { return { ok: false }; }
  if (s.length > 500) return { ok: false };
  return { ok: true, value: s };
}

async function handleEvents(request, env) {
  if (!originOk(request)) return err('BAD_ORIGIN', 403);
  const parsed = await readJsonBody(request, 16384);
  if (parsed.errorCode) return err(parsed.errorCode, parsed.errorStatus);
  const body = parsed.body;
  if (!Array.isArray(body.events)) return err('BAD_EVENTS', 400);
  if (body.events.length === 0) return err('BAD_EVENTS', 400);
  if (body.events.length > 20) return err('TOO_MANY_EVENTS', 413);
  if (body.pid !== undefined && (typeof body.pid !== 'string' || !PID_RE.test(body.pid))) return err('BAD_PID', 400);
  const pid = body.pid ? body.pid.toLowerCase() : null;
  const country = countryFromRequest(request);
  if (body.country !== undefined && !countryInput(body.country).ok) return err('BAD_COUNTRY', 400);

  const topAllowed = new Set(['pid', 'events', 'country', 'sessionId', 'sid', 'session']);
  for (const k of Object.keys(body)) {
    if (!topAllowed.has(k)) return err('BAD_PARAMS', 400);
  }

  const sessionId = (typeof body.sessionId === 'string' && body.sessionId.length <= 80)
    ? body.sessionId
    : (typeof body.sid === 'string' && body.sid.length <= 80 ? body.sid : (typeof body.session === 'string' && body.session.length <= 80 ? body.session : null));

  const clean = [];
  for (const ev of body.events) {
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return err('BAD_EVENTS', 400);
    if (typeof ev.name !== 'string' || !EVENT_RE.test(ev.name)) return err('BAD_EVENTS', 400);
    if (!ALLOWED_EVENTS.has(ev.name)) continue;
    const evAllowed = new Set(['name', 'ts', 'timestamp', 'time', 'sid', 'sessionId', 'session', 'props']);
    for (const k of Object.keys(ev)) {
      if (!evAllowed.has(k)) return err('BAD_EVENTS', 400);
    }
    let ts = Date.now();
    if (ev.ts !== undefined || ev.timestamp !== undefined || ev.time !== undefined) {
      const raw = ev.ts !== undefined ? ev.ts : (ev.timestamp !== undefined ? ev.timestamp : ev.time);
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return err('BAD_EVENTS', 400);
      if (raw < 0 || raw > Date.now() + 86400000) return err('BAD_EVENTS', 400);
      ts = Math.floor(raw);
    }
    const evSid = (typeof ev.sid === 'string' && ev.sid.length <= 80) ? ev.sid
      : (typeof ev.sessionId === 'string' && ev.sessionId.length <= 80) ? ev.sessionId
      : (typeof ev.session === 'string' && ev.session.length <= 80) ? ev.session
      : sessionId;

    const pv = validateEventProps(ev.props);
    if (!pv.ok) return err('BAD_EVENT_PROPS', 400);
    let propsStr = pv.value;
    if (evSid && !propsStr) propsStr = JSON.stringify({ sid: evSid });
    else if (evSid && propsStr) {
      try {
        const o = JSON.parse(propsStr);
        if (!o.sid) o.sid = evSid;
        propsStr = JSON.stringify(o);
      } catch {}
    }
    if (propsStr && propsStr.length > 500) return err('BAD_EVENT_PROPS', 400);
    clean.push({ name: ev.name, ts, props: propsStr });
  }
  if (clean.length === 0) return err('BAD_EVENTS', 400);

  const db = env.DB;
  await ensureSchema(db);
  if (pid) {
    const rl = await rateLimit(db, 'e:' + pid);
    if (rl > 300) return err('RATE_LIMITED', 429);
  }
  const day = todayUtc();
  const stmt = db.prepare('INSERT INTO events (ts, day, pid, name, props, country) VALUES (?, ?, ?, ?, ?, ?)');
  for (const ev of clean) {
    await stmt.bind(ev.ts, day, pid, ev.name, ev.props, country).run();
  }
  await db.prepare('DELETE FROM events WHERE day < ?').bind(daysAgo(RETENTION.eventsDays)).run();
  return json({ ok: true, accepted: clean.length });
}

async function handleAdminAnalytics(request, env) {
  const auth = adminAuth(request, env);
  if (auth.error) return auth.error;
  const url = new URL(request.url);
  const fromRaw = url.searchParams.get('from');
  const toRaw = url.searchParams.get('to');
  let limit = parseInt(url.searchParams.get('limit') || '50', 10);
  if (!Number.isFinite(limit) || limit < 1) limit = 50;
  if (limit > 200) limit = 200;
  if (fromRaw !== null && fromRaw !== '' && !validDate(fromRaw)) return err('BAD_DATE', 400);
  if (toRaw !== null && toRaw !== '' && !validDate(toRaw)) return err('BAD_DATE', 400);
  const from = fromRaw && fromRaw !== '' ? fromRaw : daysAgo(RETENTION.eventsDays);
  const to = toRaw && toRaw !== '' ? toRaw : todayUtc();
  const db = env.DB;
  await ensureSchema(db);
  const byName = await db.prepare(
    'SELECT name, COUNT(*) AS c FROM events WHERE day >= ? AND day <= ? GROUP BY name ORDER BY c DESC, name ASC LIMIT ?',
  ).bind(from, to, limit).all();
  const byDay = await db.prepare(
    'SELECT day, COUNT(*) AS c FROM events WHERE day >= ? AND day <= ? GROUP BY day ORDER BY day DESC LIMIT ?',
  ).bind(from, to, limit).all();
  const totalRow = await db.prepare('SELECT COUNT(*) AS c FROM events WHERE day >= ? AND day <= ?').bind(from, to).first();
  return json({
    ok: true,
    from,
    to,
    limit,
    total: Number(totalRow && totalRow.c) || 0,
    events: (byName.results || []).map((r) => ({ name: r.name, count: Number(r.c) || 0 })),
    days: (byDay.results || []).map((r) => ({ day: r.day, count: Number(r.c) || 0 })),
  });
}

const ROUTES = {
  '/api/score': { POST: handleScore },
  '/api/daily': { GET: handleDaily },
  '/api/weekly': { GET: handleWeekly },
  '/api/weekly/submit': { POST: handleWeeklySubmit },
  '/api/config': { GET: handleConfig },
  '/api/event': { POST: handleEvents },
  '/api/events': { POST: handleEvents },
  '/api/profile': { GET: handleProfileGet, POST: handleProfilePost },
  '/api/admin/analytics': { GET: handleAdminAnalytics },
  '/api/health': { GET: handleHealth },
  '/api/country': { GET: (request) => { const c = countryFromRequest(request); return json({ ok: true, country: c, source: c ? 'edge' : null }); } },
  '/api/mp/join': { POST: handleMpJoin },
  '/api/mp/room': { GET: handleMpRoom },
  '/api/mp/update': { POST: handleMpUpdate },
  '/api/mp/leave': { POST: handleMpLeave },
  '/api/mp/abandon': { POST: handleMpLeave },
  '/api/mp/cancel': { POST: handleMpLeave },
  '/api/mp/ranking': { GET: handleMpRanking },
  '/api/admin/monitoring': { GET: handleAdminMonitoring },
  '/api/admin/cleanup': { POST: handleAdminCleanup },
};

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const route = ROUTES[url.pathname];
      if (route) {
        const fn = route[request.method];
        if (!fn) return err('METHOD_NOT_ALLOWED', 405);
        return await fn(request, env);
      }
      if (url.pathname.startsWith('/api/')) return err('NOT_FOUND', 404);
      // static assets
      if (env.ASSETS) {
        try {
          return await env.ASSETS.fetch(request);
        } catch (e) {
          console.error('asset fetch failed', e && e.message);
          await monitor(env, 'db_error', 'ASSETS');
          return err('SERVER', 503);
        }
      }
      return new Response('Not found', { status: 404, headers: SECURITY });
    } catch (e) {
      console.error('worker fetch failed', e && (e.stack || e.message));
      await monitor(env, 'db_error', 'SERVER');
      return err('SERVER', 503);
    }
  },
  async scheduled(event, env, ctx) {
    try {
      await ensureSchema(env.DB);
      await housekeeping(env.DB);
    } catch (e) {
      console.error('worker scheduled failed', e && (e.stack || e.message));
      await monitor(env, 'db_error', 'HOUSEKEEPING');
    }
  },
};
