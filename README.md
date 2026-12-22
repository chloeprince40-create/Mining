# VEIN

VEIN is a free one-thumb browser game for phones. You dig down a daily mine, collect gems in chains, manage energy, and compete by country. No ads, no accounts, no payments.

Live: https://vein-7uzt2z.freebuff.site · Privacy: https://vein-7uzt2z.freebuff.site/privacy.html

## Install and run locally

```
npm ci
npm test
npm run build
npx serve dist/public
```

Then open the URL printed by `serve`. The build writes the Worker, content-hashed app bundle and generated service worker to `dist/`.

## Tests

```
npm test
```

Runs every file in `test/`:

- `engine.test.js`, `loop.test.js`, `pass34.test.js`, `render.test.js` — engine, loop, robustness and renderer checks.
- `worker.test.js` — Worker API checks against an in-memory SQLite D1 adapter (`node:sqlite`, Node 24+).

## Backend API

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/config` | GET | Rule version handshake, launch date, attempt limit, feature flags (`features.mp`). |
| `/api/health` | GET | Service + D1 health; returns 503 when the database is unreachable. |
| `/api/score` | POST | Server-replayed daily score. Rejects stale rule versions with 409 `UPDATE_REQUIRED`; optional `ruleVersion` and `salt`. Returns score, best, attempts used, global rank, percentile, players today and country rank. |
| `/api/daily?date=YYYY-MM-DD` | GET | Country averages for the ranking screen. |
| `/api/country` | GET | Edge-detected country (or `null`). |
| `/api/event` | POST | First-party funnel analytics batch (max 25 events, allow-listed names), stored in D1 for 40 days. |
| `/api/mp/*` | — | Live multiplayer. Disabled by default (503 `MP_DISABLED`); set the `ENABLE_MP=1` environment variable only after the server-authoritative rebuild. |

`/api/mp/ranking` stays readable for legacy clients and reports `enabled: false`.

## Deploy

```
npm run build
```

Deploy `dist/manifest.json` with the Sites tooling. `CONFIG.ruleVersion` in `src/engine/config.js` is the cache/version handshake: clients on an older version are asked to refresh instead of silently losing a run. Never change daily generation or scoring rules mid-day; bump `ruleVersion` when a deploy changes verification.

`CONFIG.launchDate` is the UTC date of day #1 (`2026-12-20`).

## Balance

```
node tools/balance.js
```

Runs the bots on 1000 seeds and writes `balance/report.md`. Current config gate values are `gate.greedyMin` = 200 and `gate.greedyMax` = 400 (see `src/engine/config.js`). `balance/report.md` is a historical ruleVersion 6 snapshot (energyStart 35); see `DECISIONS.md` for why its numbers are not the current tuning.

## CI

`.github/workflows/ci.yml` runs `npm ci`, `npm test` and `npm run build` on Node 24 for pushes and pull requests to `main`.
