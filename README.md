# VEIN

VEIN is a free one-thumb browser game for phones. Every day there is one mine. You dig left, right or down, collect gems in chains, spend energy, and compete by country. There are no ads, no accounts and no payments.

Live: https://vein-7uzt2z.freebuff.site · How to play: https://vein-7uzt2z.freebuff.site/how-to-play.html · Privacy: https://vein-7uzt2z.freebuff.site/privacy.html

## Game rules (ruleVersion 77)

- One daily mine, three tries per day. A run ends when energy reaches 0 or no legal move is left.
- Start energy is 50, maximum 100. Dirt, empty, gems, batteries and candles cost 1 energy. A rock hit costs 2; rocks need 2–4 hits and you stay in place until one breaks. Rockfall tiles cost 5 and break the chain.
- A battery restores +50 energy. A geode pays +50 points. A shield blocks one rockfall. A magnet pulls same-colour gems next to you. A doubler doubles the next three gem scores. A bomb clears nearby rocks. A ghost lets you pass through rocks for a few moves at no energy cost. A speed pick doubles your steps for a few moves.
- Gems score `chain length × multiplier`. The multiplier is x1 for 1–4, x2 for 5–9 and x3 from 10. A different colour starts a new chain.
- Every 10 rows (50 m) gives +60 points and +4 energy. Depth tiers are 100, 250, 500 and 1000 m. Blackouts can dim the mine; candles give light.
- No random events, boosts or cave-ins are in the daily ranked rules. Practice and Chase (lava rises from the top) are local modes and do not use tries.
- Languages: English, Spanish, Portuguese (Brazil), French.

## Stack

- No runtime dependencies: plain ES modules, Canvas 2D, a service worker and a web manifest.
- `esbuild` bundles the app and the Cloudflare Worker. `scripts/build.mjs` writes `dist/`.
- Cloudflare Worker + D1 (SQLite) for scores, rankings, events and optional multiplayer.
- Tests use `node:test` with an in-memory SQLite D1 adapter. Node 24 or newer is required.

## Run locally

```sh
npm ci
npm test
npm run build
npx serve dist/public
```

Open the URL printed by `serve`. This serves the static game. The API routes and D1 need the Worker (see Deploy). For local Worker development, create `wrangler.toml` as shown below and run `npx wrangler dev`.

## Test

```sh
npm test
```

Runs every file in `test/` (136 tests):

- `engine.test.js`, `rules.test.js` — real engine: RNG golden hashes, daily generation determinism, chain/score exact numbers, energy rules, item effects, rockfall depth tiers, chase ending.
- `loop.test.js`, `pass34.test.js`, `render.test.js`, `speed.test.js`, `lava.test.js`, `rockfall.test.js`, `darkmode.test.js`, `goals.test.js`, `tier.test.js`, `beatrun.test.js`, `tutorial.test.js`, `haptics.test.js`, `colors.test.js` — loop safety, items, rendering, timing, progression and helpers.
- `store.test.js` — saved-state repair and migration from old keys, including attempt run ids.
- `pending.test.js` — offline queue dedupe, flush, retry and stale-rule handling.
- `mpflow.test.js`, `net.test.js`, `event.test.js`, `i18n.test.js` — multiplayer flow, config retries, events and all four languages.
- `worker.test.js` — API, replay verification, attempts, duplicates, rate limits, validation, ranking ties, housekeeping and admin checks.

## Build

```sh
npm run build
```

Writes:

- `dist/worker.js` — bundled Worker.
- `dist/public/app.<hash>.js` and `dist/public/index.html` — hashed app bundle and shell.
- `dist/public/sw.js` — service worker with the cache name `vein-v3-<hash>` and the precache list.
- `dist/public/manifest.webmanifest`, icons, flags, art, privacy and how-to pages.

`dist/` is not committed.

## Deploy with Wrangler

1. Create `wrangler.toml` in the repo root (it is gitignored):

```toml
name = "vein"
main = "dist/worker.js"
compatibility_date = "2026-12-20"

[assets]
directory = "./dist/public"

[[d1_databases]]
binding = "DB"
database_name = "vein-db"
database_id = "<your D1 database id>"

[vars]
ENABLE_MP = "0"
```

2. Create the D1 database and put its id into `wrangler.toml`:

```sh
npx wrangler d1 create vein-db
```

3. Set up the schema. A new database needs no manual step: the Worker creates all tables and indexes with `ensureSchema()` on the first API request. For a database that already has the old tables, apply the migration once:

```sh
npx wrangler d1 execute vein-db --remote --file=migrations/0001_phase6_backend.sql
npx wrangler d1 execute vein-db --remote --file=migrations/0002_weekly.sql
```

The migration files are `migrations/0001_phase6_backend.sql` and `migrations/0002_weekly.sql`. `0002_weekly.sql` adds the `weekly_scores` table and its indexes for `/api/weekly` and `/api/weekly/submit`; the Worker also creates them on the first weekly request.

4. Build and deploy:

```sh
npm run build
npx wrangler deploy
```

5. Environment variables:

| Name | Where | Effect |
|---|---|---|
| `ENABLE_MP` | `[vars]` in `wrangler.toml` or dashboard | `1` enables `/api/mp/*` and shows multiplayer in the app. Any other value keeps it off and the endpoints return 503 `MP_DISABLED`. |
| `ADMIN_TOKEN` | `npx wrangler secret put ADMIN_TOKEN` | Enables `GET /api/admin/monitoring` and `POST /api/admin/cleanup` with `Authorization: Bearer <token>` (or `x-admin-token`). If unset, both return 503 `ADMIN_DISABLED`. |
| `DB` | D1 binding | Main database binding. Required for every API route except static assets. |

For local Worker runs, put `ENABLE_MP=1` and `ADMIN_TOKEN=...` in `.dev.vars` (gitignored).

## Folder layout

```
src/engine/   pure rules: config, RNG and mine generator, engine, daily seed/gate, greedy bot, tiers, countries
src/app/      browser app: main, render (Canvas), input, ui, i18n, net, store, pending, lava, rockfall, mpflow, ...
src/worker.js Cloudflare Worker: routes, D1 schema, replay check, ranking, housekeeping, admin
public/       index.html, sw.js template, manifest, icons, art, flags, privacy.html, how-to-play.html
scripts/      build.mjs (bundle, hashing, service worker cache list)
migrations/   0001_phase6_backend.sql (D1 migration for existing databases)
test/         node:test suites
tools/        balance bot, simulators, icon generator
```

## API endpoints

All JSON responses send `cache-control: no-store`. Errors use `{ "ok": false, "error": "CODE", "message": "..." }`.

| Endpoint | Method | Example |
|---|---|---|
| `/api/config` | GET | `curl https://HOST/api/config` → `{"ok":true,"ruleVersion":77,"launchDate":"2026-12-20","maxAttempts":3,"features":{"mp":false}}` |
| `/api/health` | GET | `curl https://HOST/api/health` → `{"ok":true,"service":"vein","ruleVersion":77,"db":true}` (503 when D1 is down) |
| `/api/country` | GET | `curl https://HOST/api/country` → `{"ok":true,"country":"US","source":"edge"}` |
| `/api/daily?date=YYYY-MM-DD` | GET | `curl "https://HOST/api/daily?date=2026-12-26"` → `{"ok":true,"date":"2026-12-26","countries":[{"c":"US","n":5,"avg":100,"shrunk":100}],"global":{"avg":100,"n":5},"minPlayers":5,"shrinkK":5}` |
| `/api/score` | POST | `curl -X POST https://HOST/api/score -H 'content-type: application/json' -d '{"date":"2026-12-26","pid":"<uuid>","salt":0,"moves":"2.AA","runId":"run-00000001"}'` → `{"ok":true,"score":0,"depth":0,"longest":0,"best":0,"attemptsUsed":1,"globalRank":1,"percentile":100,"playersToday":1,"countryRank":null}` |
| `/api/event` | POST | `curl -X POST https://HOST/api/event -H 'content-type: application/json' -d '{"pid":"<uuid>","events":[{"name":"app_open"}]}'` → `{"ok":true,"accepted":1}` |
| `/api/mp/join` | POST | `curl -X POST https://HOST/api/mp/join -H 'content-type: application/json' -d '{"pid":"<uuid>","country":"US"}'` → `{"ok":true,"roomId":"...","seed":"...","code":"ABCD","status":"waiting"}` (needs `ENABLE_MP=1`) |
| `/api/mp/room`, `/api/mp/update`, `/api/mp/leave`, `/api/mp/ranking` | GET/POST | `curl "https://HOST/api/mp/room?roomId=ID&pid=UUID"` → room and members; `/api/mp/ranking` → `{"ok":true,"countries":[...],"enabled":true}` |
| `/api/admin/monitoring` | GET | `curl -H 'Authorization: Bearer TOKEN' https://HOST/api/admin/monitoring?date=2026-12-26` → `{"ok":true,"date":"2026-12-26","monitoring":[{"day":"2026-12-26","kind":"score_fail","code":"SCORE_MISMATCH","count":1}]}` |
| `/api/admin/cleanup` | POST | `curl -X POST -H 'Authorization: Bearer TOKEN' https://HOST/api/admin/cleanup` → `{"ok":true,"deleted":{"scores":0,"countryTotals":0,"rate":0,"events":0,"monitoring":0}}` |

Unknown `/api/*` paths return JSON 404. Known paths reject the wrong method with 405.

## How the score check works

1. The client sends `date`, `pid`, a move list (`encodeMoves` string), optional magnet `pulls`, a random `runId` and `ruleVersion`.
2. The Worker computes the server salt for `date` with `dailySalt()` and rebuilds the seed `vein1|<date>|<salt>`. A wrong client `salt` returns 409 `STALE_SALT`.
3. It replays the moves and pulls with the real engine: `simulate(dailySeed(date, salt), moves, pulls)`. The replay result is the only score. Optional client fields (`score`, `clientScore`, `depth`, `longest`) must match the replay or the request returns 400 `SCORE_MISMATCH`. Invalid moves return 400 `INVALID_MOVES`. A client version mismatch is accepted because the server always replays with its own engine.
4. Attempts are reserved with one conditional `INSERT ... SELECT ... HAVING COUNT(*) < maxAttempts`, so two parallel requests cannot take the last try. The primary key `(date, pid, att)` is a second guard. Past `maxAttempts` the API returns 409 `NO_ATTEMPTS`.
5. `runId` is unique (partial unique index). A repeat returns the stored first result with `duplicate: true` and consumes no attempt. Old clients without a run id get a deterministic legacy run id.
6. Rate limits are counted in D1 per player id (30 per 10 minutes), per network (120; a SHA-256 prefix of the IP, deleted after one hour) and per country (2000).
7. Country comes from the edge (`request.cf.country`, then edge headers, then a validated client country). Ranking uses the best score per player, so lower retries never count twice. Ties share the same rank. Country rank uses the shrunk average `(sum + 5 × global mean) / (n + 5)` and needs at least 5 players.

## QA

Final numbers for this release (`upgrade/6-release`, ruleVersion 77):

- **Tests:** 136 passed, 0 failed (`npm test`, Node 24). Before this release: 122 passed.
- **Cold load, fast 3G, 360x640:** Play tappable in 733 / 808 / 1012 ms (median 808 ms); DCL 696 ms median; FCP 480 ms median; 7–8 requests and 99,370–99,883 bytes transferred (median 99,522 bytes). Measured with CDP network throttling (150 ms latency, 1.6 Mbps down, 750 kbps up), cache disabled, through the preview proxy; proxy beacon/RUM requests are excluded.
- **FPS:** 60.1 average over 3 s during active play at 360x640 (181 frames in 3010 ms).
- **Checks run:** 10 full browser runs at 360x640 (4 normal daily, 3 chase, 3 low energy); 5 reloads and one navigation to `/privacy.html` and back with the service worker active; offline reload, offline run and online queue flush; practice, online and offline result cards; run id survives a mid-run reload; zero console or page errors (preview proxy RUM excluded); `npm run build` passes.

## CI

`.github/workflows/ci.yml` runs `npm ci`, `npm test` and `npm run build` on Node 24 for pushes and pull requests to `main`.

## Rewarded ads (scaffold, off)
`CONFIG.ads = { enabled: false, provider: null, slots: {} }`. With the flag off, `isAvailable()` is false, no SDK or script loads, no network call runs, and no UI shows an ad. `showRewarded(slot)` resolves `{ ok: false, reason: 'unavailable' }` and changes nothing.

To switch it on you need an AdMob account, an AdMob app id, and an ad unit id per slot. Put the ids in the native config, set `provider` and `enabled: true`, then add the provider SDK. It costs nothing until ads actually serve.

## Android (Capacitor)
The `android/` project uses app id `com.chloeprince40.vein`, name `VEIN`, and web dir `dist/public`. Build the web bundle first:
```
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```
A real Gradle build needs a JDK and an Android SDK. This machine has neither.
