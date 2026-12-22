# VEIN

VEIN is a free one-thumb browser game for phones. You dig down a daily mine, collect gems in chains, manage energy, and compete by country. No ads, no accounts, no payments.

Live: https://vein-7uzt2z.freebuff.site · How to play: https://vein-7uzt2z.freebuff.site/how-to-play.html · Privacy: https://vein-7uzt2z.freebuff.site/privacy.html

## Current rules (ruleVersion 22)

One mine a day, three tries, three moves: left, right or down. Tile types in the daily ranked ruleset:

| Tile | Effect |
|---|---|
| Dirt / empty | 1 energy |
| Rock | 2 hits, 2 energy per hit; the miner stays in place until it breaks |
| Lava | 5 energy, breaks the gem chain |
| Battery | 1 energy, restores +15 energy (max 60) |
| Red gem | 1 energy, builds the red chain |
| Blue gem | 1 energy, builds the blue chain |
| Geode (rows below 20) | rare bonus treasure, +50 points, 1% chance per row deepened |

A chain of 5 matching gems pays x2 points; a chain of 10 pays x3. Starting energy is 50. There are no random events, boosts, cave-ins or hard rock in the daily ranked ruleset. The v22 mini-goals give short-term objectives per mine (max 3 per run). The game is localized in English, Spanish, Portuguese (Brazil) and French.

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
- `i18n.test.js` — localization coverage and language cycling.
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

Runs the bots on 1000 seeds and writes `balance/report.md`. Current config gate values are `gate.greedyMin` = 250 and `gate.greedyMax` = 4000 (see `src/engine/config.js`), recalibrated for ruleVersion 22 (geode tiles and depth milestones changed greedy scores); `dailySalt` searches salts 0..31 for a daily seed inside that window. `balance/report.md` is a historical ruleVersion 6 snapshot (energyStart 35); see `DECISIONS.md` for why its numbers are not the current tuning.

Note: `tools/bot.js` approximates a rock as a single pass costing two hits plus the step, so its planner numbers are directional only. The runtime gate uses `src/engine/greedy.js`, which simulates real engine states.

## CI

`.github/workflows/ci.yml` runs `npm ci`, `npm test` and `npm run build` on Node 24 for pushes and pull requests to `main`.
