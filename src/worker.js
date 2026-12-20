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
    )
    .then(() =>
      db
        .prepare(
          `CREATE TABLE IF NOT EXISTS country_totals (
            date TEXT NOT NULL,
            country TEXT NOT NULL,
            n INTEGER NOT NULL DEFAULT 0,
            sum INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (date, country)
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
  const { date, pid, salt, moves, country: clientCountry } = body || {};
  const cfCountry = (request.cf && request.cf.country) || null;
  const country = cfCountry || (typeof clientCountry === 'string' ? clientCountry.toUpperCase() : null);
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
    .prepare('SELECT att, score, depth, longest, country, moves FROM scores WHERE date = ? AND pid = ? ORDER BY att ASC')
    .bind(date, pid)
    .all();
  const rows = existing.results || [];
  const used = rows.length;
  const countryClean = typeof country === 'string' && COUNTRY_CODES.has(country.toUpperCase()) ? country.toUpperCase() : null;

  // duplicate-submission protection: identical moves already stored
  const dup = rows.find((r) => r.moves === moves);
  if (dup) {
    const rank = await countryRank(db, date, countryClean);
    return json({ ok: true, score: dup.score, depth: dup.depth, longest: dup.longest, best: dup.score, attemptsUsed: dup.att, countryRank: rank, duplicate: true });
  }

  if (used >= CONFIG.maxAttempts) return err('NO_ATTEMPTS', 409);
  const att = used + 1;

  await db
    .prepare(
      'INSERT INTO scores (date, pid, att, salt, country, moves, score, depth, longest, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(date, pid, att, serverSalt, countryClean, moves, res.score, res.depth, res.longest, Date.now())
    .run();

  // update per-country totals
  if (countryClean) {
    const prev = await db
      .prepare('SELECT MAX(score) AS best FROM scores WHERE date = ? AND pid = ? AND att <> ?')
      .bind(date, pid, att)
      .first();
    const prevBest = (prev && prev.best) || 0;
    const hadPrev = prevBest > 0;
    if (res.score > prevBest) {
      if (hadPrev) {
        await db
          .prepare('UPDATE country_totals SET sum = sum + ? WHERE date = ? AND country = ?')
          .bind(res.score - prevBest, date, countryClean)
          .run();
      } else {
        await db
          .prepare(
            'INSERT INTO country_totals (date, country, n, sum) VALUES (?, ?, 1, ?) ON CONFLICT(date, country) DO UPDATE SET n = n + 1, sum = sum + ?',
          )
          .bind(date, countryClean, res.score, res.score)
          .run();
      }
    }
  }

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
  // use per-country totals
  const totals = await db.prepare('SELECT country, n, sum FROM country_totals WHERE date = ?').bind(date).all();
  const rows = totals.results || [];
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
    for (const [c, v] of byCountry) rows.push({ country: c, n: v.n, sum: v.sum });
  }
  const stats = rows.map((r) => {
    const n = r.n;
    const sum = r.sum;
    const mean = n > 0 ? sum / n : 0;
    return { c: r.country, n, sum, mean };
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

  const stats = rows.map((r) => ({ c: r.country, n: r.n, sum: r.sum }));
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
    .sort((a, b) => b.shrunk - a.shrunk);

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

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/score' && request.method === 'POST') {
      return handleScore(request, env);
    }
    if (url.pathname === '/api/daily' && request.method === 'GET') {
      return handleDaily(request, env);
    }
    if (url.pathname === '/api/country' && request.method === 'GET') {
      const c = (request.cf && request.cf.country) || null;
      return json({ ok: true, country: c });
    }
    // static assets
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not found', { status: 404, headers: SECURITY });
  },
};
