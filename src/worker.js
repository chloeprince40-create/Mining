import { CONFIG } from './engine/config.js';
import { dailySalt, dailySeed } from './engine/daily.js';
import { simulate } from './engine/engine.js';
import { COUNTRY_CODES } from './engine/countries.js';

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', ...SECURITY },
  });
}

function err(code, status = 400) {
  return json({ ok: false, error: code }, status);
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

function ensureSchema(db) {
  return db
    .prepare(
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
    )
    .run()
    .then(() =>
      db
        .prepare(
          `CREATE TABLE IF NOT EXISTS rate (
            pid TEXT NOT NULL,
            window INTEGER NOT NULL,
            count INTEGER NOT NULL,
            PRIMARY KEY (pid, window)
          )`,
        )
        .run(),
    );
}

async function rateLimit(db, pid) {
  const window = Math.floor(Date.now() / 600000);
  await db
    .prepare('INSERT INTO rate (pid, window, count) VALUES (?, ?, 1) ON CONFLICT(pid, window) DO UPDATE SET count = count + 1')
    .bind(pid, window)
    .run();
  const row = await db.prepare('SELECT count FROM rate WHERE pid = ? AND window = ?').bind(pid, window).first();
  return (row && row.count) || 0;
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
  const { date, pid, salt, country, moves } = body || {};
  if (!validDate(date)) return err('BAD_DATE', 400);
  if (typeof pid !== 'string' || !/^[0-9a-f-]{36}$/i.test(pid)) return err('BAD_PID', 400);
  if (typeof moves !== 'string' || moves.length > 2048) return err('BAD_MOVES', 400);

  // date window: today or yesterday, >= launchDate
  const t = todayUtc();
  if (date > t) return err('FUTURE_DATE', 400);
  if (date < CONFIG.launchDate) return err('BEFORE_LAUNCH', 400);
  const dateEnd = Date.parse(date + 'T00:00:00Z') + 2 * 86400000;
  if (Date.now() > dateEnd) return err('DATE_EXPIRED', 400);

  const serverSalt = dailySalt(date);
  if (salt !== undefined && salt !== serverSalt) return err('BAD_SALT', 400);

  const db = env.DB;
  await ensureSchema(db);

  const count = await rateLimit(db, pid);
  if (count > 30) return err('RATE_LIMITED', 429);

  const seed = dailySeed(date, serverSalt);
  const res = simulate(seed, moves);
  if (!res.valid) return err('INVALID_MOVES', 400);

  // attempts
  const existing = await db
    .prepare('SELECT att FROM scores WHERE date = ? AND pid = ? ORDER BY att ASC')
    .bind(date, pid)
    .all();
  const used = (existing.results || []).length;
  if (used >= CONFIG.maxAttempts) return err('NO_ATTEMPTS', 409);

  // idempotency: if same moves already stored for an attempt, return it
  const att = used + 1;
  const countryClean = typeof country === 'string' && COUNTRY_CODES.has(country.toUpperCase()) ? country.toUpperCase() : null;

  await db
    .prepare(
      'INSERT INTO scores (date, pid, att, salt, country, moves, score, depth, longest, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(date, pid, att, serverSalt, countryClean, moves, res.score, res.depth, res.longest, Date.now())
    .run();

  // best
  const bestRow = await db
    .prepare('SELECT MAX(score) AS best FROM scores WHERE date = ? AND pid = ?')
    .bind(date, pid)
    .first();
  const best = (bestRow && bestRow.best) || res.score;

  const rank = await countryRank(db, date, countryClean);

  return json({ ok: true, score: res.score, depth: res.depth, longest: res.longest, best, attemptsUsed: att, countryRank: rank });
}

async function countryRank(db, date, country) {
  if (!country) return null;
  const rows = await db
    .prepare('SELECT country, MAX(score) AS best FROM scores WHERE date = ? GROUP BY pid')
    .bind(date)
    .all();
  // collapse to per-country best-per-player
  const byCountry = new Map();
  const playersByCountry = new Map();
  for (const r of rows.results || []) {
    const c = r.country;
    if (!c) continue;
    if (!playersByCountry.has(c)) playersByCountry.set(c, []);
    playersByCountry.get(c).push(r.best);
  }
  const stats = [];
  for (const [c, arr] of playersByCountry) {
    const n = arr.length;
    const sum = arr.reduce((a, b) => a + b, 0);
    const mean = sum / n;
    const shrunk = (sum + CONFIG.shrinkK * (sum / Math.max(1, n))) / (n + CONFIG.shrinkK);
    // spec: shrunk mean = (sum + k*globalMean)/(n+k). Need globalMean first.
    stats.push({ c, n, sum, mean });
  }
  const globalSum = stats.reduce((a, s) => a + s.sum, 0);
  const globalN = stats.reduce((a, s) => a + s.n, 0);
  const globalMean = globalN > 0 ? globalSum / globalN : 0;
  const ranked = stats
    .map((s) => {
      const shrunk = (s.sum + CONFIG.shrinkK * globalMean) / (s.n + CONFIG.shrinkK);
      return { c: s.c, n: s.n, avg: s.mean, shrunk };
    })
    .filter((s) => s.n >= CONFIG.minPlayers)
    .sort((a, b) => b.shrunk - a.shrunk);
  const idx = ranked.findIndex((r) => r.c === country);
  return idx >= 0 ? idx + 1 : null;
}

async function handleDaily(request, env) {
  const url = new URL(request.url);
  const date = url.searchParams.get('date') || todayUtc();
  if (!validDate(date)) return err('BAD_DATE', 400);
  if (date > todayUtc()) return err('FUTURE_DATE', 400);
  if (date < CONFIG.launchDate) return err('BEFORE_LAUNCH', 400);
  const db = env.DB;
  await ensureSchema(db);
  const rows = await db
    .prepare('SELECT country, pid, score FROM scores WHERE date = ?')
    .bind(date)
    .all();
  // best per player
  const bestByPlayer = new Map();
  for (const r of rows.results || []) {
    const key = r.pid;
    const prev = bestByPlayer.get(key);
    if (!prev || r.score > prev.score) bestByPlayer.set(key, r);
  }
  const byCountry = new Map();
  for (const r of bestByPlayer.values()) {
    const c = r.country;
    if (!c) continue;
    if (!byCountry.has(c)) byCountry.set(c, []);
    byCountry.get(c).push(r.score);
  }
  const stats = [];
  let globalSum = 0;
  let globalN = 0;
  for (const [c, arr] of byCountry) {
    const n = arr.length;
    const sum = arr.reduce((a, b) => a + b, 0);
    stats.push({ c, n, sum });
    globalSum += sum;
    globalN += n;
  }
  const globalMean = globalN > 0 ? globalSum / globalN : 0;
  const ranked = stats
    .map((s) => ({
      c: s.c,
      n: s.n,
      avg: s.sum / s.n,
      shrunk: (s.sum + CONFIG.shrinkK * globalMean) / (s.n + CONFIG.shrinkK),
    }))
    .filter((s) => s.n >= 1)
    .sort((a, b) => b.shrunk - a.shrunk);
  return json({
    ok: true,
    date,
    countries: ranked,
    global: { avg: globalMean, n: globalN },
    minPlayers: CONFIG.minPlayers,
    shrinkK: CONFIG.shrinkK,
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/score' && request.method === 'POST') {
      return handleScore(request, env);
    }
    if (url.pathname === '/api/daily' && request.method === 'GET') {
      return handleDaily(request, env);
    }
    // static assets
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not found', { status: 404, headers: SECURITY });
  },
};
