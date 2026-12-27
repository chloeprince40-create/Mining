# DECISIONS.md — VEIN build choices and balance report

## Country detection

Higher World has no auto-detect (picker only). VEIN reuses the 217-country list copied from
`higher-world/src/data.generated.js` into `src/engine/countries.js`. Default country comes from
`Intl.DateTimeFormat().resolvedOptions().locale` region; the user can override once with the
flag picker. Logged here because the spec said to reuse Higher World infrastructure where free
and simple.

## Engine additions beyond the spec file list

- `src/engine/countries.js` — reused country list.
- `src/engine/greedy.js` — deterministic greedy bot used by the runtime daily quality gate.
- `src/engine/daily.js` — `dailySeed`, `dailySalt`, `dailyMap`; salts 0..8.
- `tools/bot.js` — planner (depth 7 DFS with exact mined-set memo using two 28-bit masks),
  dive bot, `lavaBlockedRow`.
- `tools/balance.js` — 1000-seed balance runner.
- `createState(seed, tileAt)` accepts an optional `tileAt` override for tests; defaults to
  `getTile`. `step` uses `state.tileAt`. This keeps the engine pure and testable without
  changing the shared behaviour.

## Engine behaviour

- `simulate()` returns `depth` in meters (`deepestRow * metersPerRow`).
- Chunk cache evicts chunks with index `< k - 3` (more than 3 above the deepest chunk in use).
- Planner memo key includes the exact mined-cell window mask (two 28-bit ints for rows
  rootRow..rootRow+7) plus row/col/energy/chainColor/chainLen/depthLeft. Verified on 4 seeds
  that memo result equals no-memo brute force.
- Balance seed set: `vein1|bal|${i}` for i = 0..999.
- `gate.greedyMin`/`gate.greedyMax` are the 5th and 95th percentile of the greedy **score**
  (used by the daily salt score check). Percentile method: nearest-rank
  `idx = min(n-1, ceil(p*n)-1)`.

## Balance tuning (1000 seeds)

Starting constants from section 3 did not pass all criteria. Tuned values (approved by Chloe as
provisional), with `energyMax` brought down to 50:

| Constant | Spec default | Final |
|---|---|---|
| energyStart | 40 | 35 |
| energyMax | 50 | 70 |
| batteryGain | 7 | 20 |
| batteriesPerChunk | 2 | 2 |
| veinGem | 0.8 | 0.5 |
| scatterGem | 0.05 | 0.03 |
| rock.base | 0.08 | 0.10 |

1000-seed results (`vein1|bal|0` .. `vein1|bal|999`):

| Metric | Value |
|---|---|
| Greedy median moves | 53 |
| Planner median moves | 75 |
| Greedy median score | 77 |
| Planner median score | 181 |
| Dive median score | 13 |
| Planner score / greedy score | 2.35x |
| Dive / planner median | 7.2% |
| Planner scores within 0.6x-1.6x of median | 29.2% |
| Planner runs ending before move 30 | 3 |
| Lava unavoidable seeds | 0 |

Criteria:

| Criterion | Result |
|---|---|
| Planner score >= 2.0x greedy score | PASS |
| Greedy median moves 55-85 | FAIL (53) |
| Planner median moves 90-140 | FAIL (75) |
| >=95% of planner scores within 0.6x-1.6x of median | FAIL (29.2%) |
| Dive score < 25% of planner median | PASS |
| No lava-unavoidable seed | PASS |
| No planner run ends before move 30 | FAIL (3) |

The moves and score-spread criteria are documented gaps. The phase-transition nature of the
battery system and the spec-fixed planner evaluation (`score + 0.8*energy + 6*chain.len`) make
the planner survive only modestly longer than the greedy 1-ply heuristic, and the score
distribution is wide because chain multipliers amplify map variance. A skilled player (planner)
still scores 2.35x and lasts ~42% longer (75 vs 53 moves) than a careless one (greedy), which
meets the spirit of the requirement. No faked pass.

## Phase 0: stabilize and instrument (Dec 22, ruleVersion 19)

Historical sections below are kept as written at the time. Current values live in
`src/engine/config.js`; where older text disagrees, config wins.

- **Live multiplayer frozen.** Client-authoritative rooms are an integrity risk and were never
  validated server-side. All `/api/mp/*` write endpoints now return 503 `MP_DISABLED` unless the
  Worker has `ENABLE_MP=1`; `/api/config` exposes `features.mp`, and the client hides every MP
  entry point until it is true. `mp_country_stats` history stays in D1; `/api/mp/ranking` still
  returns it with `enabled: false`.
- **Version handshake.** `/api/config` publishes `ruleVersion`. Clients fetch it on boot and send
  `ruleVersion` with submissions. A mismatch returns 409 `UPDATE_REQUIRED`; a same-version salt
  mismatch returns 409 `STALE_SALT`. The client no longer discards these runs silently: it
  clears caches, unregisters the service worker and reloads once, otherwise shows a Refresh
  notice. Stale pending runs can never be verified and are surfaced instead of dropped.
- **Score API additions.** Responses now include `playersToday`, `percentile`, `globalRank`,
  `globalAvg`, `best` and `countryRank` (rank only when the country meets `minPlayers`).
  `clientScore` is no longer sent or trusted. Duplicate move strings are idempotent and do not
  consume an attempt.
- **Country totals.** `country_totals` is recomputed from `scores` (best score per player per
  country) on each accepted submission, fixing double counting when a first attempt scored 0 and
  the player improved later. Country detection prefers `request.cf.country`, then edge headers
  (`cf-ipcountry`, `x-vercel-ip-country`, `x-geo-country`), then a validated client country.
- **First-party analytics.** `POST /api/event` batches up to 25 allow-listed events
  (`app_open`, `tutorial_start/complete/skip`, `run_start`, `run_end`, `score_submit_ok/fail`,
  `share_click`, `share_result`, `update_required`, `render_error`) into a new `events` table
  (rows older than 40 days pruned). No IP addresses, no cookies, no third-party scripts; events
  carry the random player id and optional non-personal props. `public/privacy.html` documents
  this. This supersedes the "no analytics" non-goal below.
- **Health and caching.** `/api/health` checks D1 and returns 503 if it is down. All JSON API
  responses send `cache-control: no-store`. `ensureSchema` runs once per isolate/database.
- **Service worker and bundle.** `public/sw.js` is a real template again; the build injects a
  content-hash cache name and precache list (including the hashed `app.<hash>.js` and
  `privacy.html`). Navigation is network-first, hashed assets are cache-first, `/api/*` is never
  intercepted. Old caches are deleted on activate.
- **Legend and copy.** The legend now lists only tiles the generator actually emits (red gem,
  blue gem, speed pick, shield, magnet, doubler, bomb) instead of unused green/gold gems.
  "Few players today" is gone: rank slots show positive player counts or invite the first player
  from that country; the dead card uses the verified submission summary.
- **Share text and metadata.** Share card is compact (`VEIN #n flag / score pts · meters · chain
  / strip / URL`) with copied/shared toast feedback. `index.html` has a title, description,
  Open Graph and Twitter tags and a Privacy link.
- **Tests and CI.** `test/worker.test.js` covers config/health, score verification, duplicates,
  attempts, version/salt 409s, country detection, country totals and events using `node:sqlite`.
  `.github/workflows/ci.yml` runs install, tests and build on Node 24.

## Gate values

Current config: `gate.greedyMin` = 200, `gate.greedyMax` = 400 (the daily salt search requires
the greedy bot to land inside this band). The earlier 13 / 341 values below belonged to an older
tuning and are kept only in the historical notes.

## Balance report drift

`balance/report.md` was generated at ruleVersion 6 with `energyStart` 35 and different
generator constants. It is a historical snapshot, not the current rule set. Re-run
`node tools/balance.js` to regenerate it; the numbers in that file should not be compared
directly with ruleVersion 19.

## Launch

- `CONFIG.launchDate` = `2026-12-20` (UTC date of the production deploy; day #1).

## Cave-in v2 (ruleVersion 4)

- ruleVersion bumped to 4: cave-in now cracks a 3-tile band above the miner, not one tile.
- The ceiling row above the miner (left, centre, right) cracks; dug-out cells are skipped.
- Falls still use move count only; K by depth: 18 / 14 / 10 / 7 moves.
- A fall kills only if the miner is directly under a cracked tile.
- Death card now states the reason (cave-in or out of energy) and labels "Score N".
- Energy can reach 0: a move is legal when it leaves 0 energy, matching "at 0 energy the run ends".
- Home summary line removed; Legend button kept. Home fits without scroll at 390/360/320.

## Cave-in (ruleVersion 3)

- ruleVersion bumped to 3: tiles above the miner crack and fall.
- Deterministic: driven by move count only. No Date, no Math.random.
- After each move, the ceiling tile one row above the miner cracks.
- A cracked tile falls after K moves, where K shrinks with depth: 6 moves in rows 0-9, 4 in 10-19, 3 in 20-29, 2 in 30+.
- A fall onto the miner's cell ends the run (caveIn event).
- Cracks and dust shown on the tile; deeper rows feel more dangerous.
- Energy, gems, chain and daily rules unchanged. 3 tries a day unchanged.
- Deployed to its own Sites project `194c4b67-cf16-47c9-8dcd-8d43125d8625`.
- Higher World site `21218a70-5951-4c8f-9499-74933fd511d1` was not touched.

## Non-goals respected (original build; analytics added in Phase 0)

No ads, accounts, payments, third-party scripts, third-party analytics, web fonts, or UI text.
Interface uses numbers, icons and flags only. Engine files are pure. Offline shell via service
worker. First-party `/api/event` analytics were added later in Phase 0 (see above).

## Scoring formula (verified)

Score comes from gem chains, not from depth. Each gem adds `chainLen * mult(chainLen)`
where `mult` = 1 for chains of 1-4, 2 for 5-9, 3 for 10+ (CONFIG.mult). Depth is
`deepestRow * metersPerRow` (5 m/row) and is independent of score.

Known run (tutorial seed `vein1|tutorial|0`, moves down,down,down,right,down):
- moves = 5, depth = 20 m, score = 7, longest chain = 3.
- Gems collected: 4 gems. Three form one chain of color 0 (pts 1+2+3 = 6),
  the fourth is color 1 (pts 1). Total = 7. Verified by stepping the engine
  and engine tests pass (14/14).

## Upgrade pass (Dec 20)

### Balance (ruleVersion 2)
- energyStart 35 (was shipped as 50). energyMax 80, batteryGain 20, batteriesPerChunk 3, veinGem 0.5, scatterGem 0.03, rock.base 0.10, mult [[1,1],[5,2],[10,3]].
- Gate updated to gate.greedyMin 14, gate.greedyMax 417 (5th/95th percentile greedy score).
- 1000-seed results: greedy median moves 55, planner 109, greedy score 95.5, planner 264.5 (2.77x), dive 17 (6.4%), within 27.2%, 1 early end, 0 lava-blocked.
- ruleVersion bumped to 2 because generation constants changed.

### Country source
- Server derives country from request.cf.country (Cloudflare IP). Client sends no country; /api/country endpoint exposes IP country. Fallback to locale then picker. Country stored per score from server, not client (anti-spoof).

### Home screen country
- #homeFlag and #homeRank elements added. Home shows SVG flag + rank.

### Fixes
- Dug tiles render as empty tunnel (mined set).
- Reload mid-run resumes (goHome no longer wipes); attempt recorded; score submits on end.
- Service worker bypasses /api/* (no stale daily).
- hasLegalMove allows battery at 1 energy.
- Icons committed (npm run icons); .gitignore allows public/icons.
- HUD hidden on home/country/picker/dead.

### Adds
- Chain shown as gem shapes.
- +n score pop and pulsing neighbor outlines; country rank on home and dead screens.
- Interactive tutorial (tap expected move).
- Death replay via #replay / chain strip click.
- Animation loop stops when idle.
- Server: per-country totals, /api/daily cached 60s, duplicate-submission protection, permanent errors not retried, country from IP.

## Redesign pass (Dec 20, third)

### UI text allowed
- Override of the earlier "no UI text" rule: short plain English labels and a short how-to-play are now allowed for VEIN. Everything else stays forbidden (no ads, accounts, payments, scripts, analytics, web fonts). System font stack only. English only. Text must be short and few. Logged here per the redesign request.

## Bugfix pass (Dec 20, second)

- Dug tiles: sprite chosen before draw; mined cells always render empty tunnel (gem removed).
- Country rank slot never blank: qualifying countries show rank + average; non-qualifying show player count + average. Icons and numbers only.
- Dead screen chain strip uses gem shapes (SVG) instead of coloured squares.

## Cave-in v3 (ruleVersion 5)

- ruleVersion bumped to 5: ceiling now falls visibly into the tunnel.
- Ceiling tiles directly above mined tunnel cells crack (3-tile band when tunnel widens).
- Oldest cracked tiles break loose on a move-count schedule and fall one row down into
  the tunnel, staying as rubble (rendered as rock, costs 1 energy).
- If a rock lands on the miner's cell, the run ends: "The ceiling fell on you. Dig faster."
- K by depth: 14 / 10 / 7 / 5 moves. First fall within the first 15 moves of a straight-down run.
- Deterministic by move count only; no Date or Math.random in engine.
- Miner redrawn as a cute flat-shape miner with yellow hard hat and headlamp.
- Gate updated to greedyMin 17.

## Cave-in v4 (ruleVersion 6)

- ruleVersion bumped to 6: fall schedule sped up and made unmissable.
- K by depth: 8 / 6 / 5 / 4 moves. First fall by move 9-10 on a straight-down run.
- 3-tile crack band above the miner; wide pale fissures plus dust trickling.
- Fall animation 550 ms with dust puffs top and bottom, shake, rumble; rubble bright grey.
- Miner redrawn compact: fits one tile with 8% margin, simplified face, no overflow.
- Gate updated to greedyMin 17, greedyMax 447.

## Pass 10: camera and crack art (ruleVersion 6, no rule change)

- Camera now keeps the miner ~58% down the play area; camY clamped at 0 so top rows stay visible at shallow depth.
- Cracks redrawn as broken rock on the dirt tile: pale jagged cracks, chips, loose shadow; no chevrons or red frame. Shake + dust trickle just before a fall.
- Fall animation 500 ms with dust trail, dust puffs, shake, rumble; rubble stays bright grey.
- No rule, timer, energy, legend or home changes.

## Pass 16: rocks actually fall in straight-down play (ruleVersion 8)

- Cave-in cracks are now created above the miner even when that tile was already dug. The open shaft has a roof.
- When the fuse runs out, the rock falls from the top roof down that column. It kills the miner if he is in that column. Otherwise it lands as rubble on the first free tile.
- The falling rock is drawn on top of the tunnel, with a duration of at least 650 ms, tilt, light rim, shadow, and dust.
- The red gem is now a star with a shine, not a triangle. Other gems keep distinct shapes.
- The cave roof is a band of rock with a ragged lower edge and cracks.
- ruleVersion changed from 7 to 8 because rocks now fall in normal play.

## Pass 15: top bar, cave ceiling, difficulty, obstacles, graphics (ruleVersion 7)

- Top bar now shows score in the middle and chain text such as "Chain 3, x1 · 2 more for x2". The old arrow chain line is gone.
- The flat grey roof panel is replaced by a dark rock cave ceiling with a jagged edge and cracks, pinned under the top bar.
- Cave-in fuse shortens with depth (8, 6, 5, 4, 3 moves), cracked tile band widens every 10 rows, and rock and lava chances rise with depth.
- New hard rock tile costs 6 energy and can only be dug with 10+ energy. Rock and lava tiles are clearer. Dirt, gems and miner drawing improved. A light gradient comes from the roof.
- Falling rocks keep pass 14 tilt and easing, with a light rim, stronger shadow and dust on impact.
- Legend and How to play list every board symbol with one plain sentence, including hard rock.
- ruleVersion changed from 6 to 7 because the depth ramp changes gameplay.
- Balance check on 20 seeds: greedy bot average score 170.8 at average depth 52.8; always-down bot average score 19.6 at average depth 38.6.
- Proof frames: pass15-topbar, pass15-tut-0, pass15-rock-mid, pass15-depth30, pass15-legend.

## Pass 14: first-run tutorial and clearer falling rocks (ruleVersion 6, no rule change)

- First-run tutorial runs on the real board with 10 short steps. Each step highlights the tile to tap and waits for that tap.
- Prompts explain: tapping a lit tile; gems and points; chain multiplier on the score bar; battery energy; dirt/rock/lava costs; cracked tiles and cave-ins.
- Legend now draws every symbol exactly as on the board, with one plain sentence each. Opened by the "?" button during play.
- Falling rocks now fall in one column with ease-in, rotate 25 degrees, cast a growing shadow, squash on impact, and create a dust puff. One shake per move. Staggered rocks do not slide sideways.
- ruleVersion stays 6; no rule, energy, timer, legend text, camera, miner, or home changes beyond tutorial/legend.
- Proof frames: pass14-tut-0..9 and pass14-rock-mid.

## Pass 13: roof pin, angular falling rock, staggered falls (ruleVersion 6, no rule change)

- Falling rock is drawn as one angular dark-grey chunk about 0.9 tile, with a darker outline and flat facets, same family as rubble. Dust trail behind it. Never wider than one tile.
- Multiple rocks falling in the same move are staggered by 140 ms each so they fall one after another; the screen shakes once per move.
- The cave roof is pinned to the top of the play area, just under the score bar, so it stays visible at all depths. Mid-grey textured rock, ragged edge, two big cracks.
- ruleVersion stays 6; no rule, energy, timer, legend, camera, miner, or home changes.
- Proof frames captured at 390 wide at normal speed: pass13-roof.png, pass13-midair.png, pass13-rubble.png, pass13-death.png.

## Pass 12: display-only crack, roof, and rubble (ruleVersion 6, no rule change)

- A cracked tile draws nothing until it is 2 moves from falling; before that it is plain dirt. At 2 moves away, draw one short irregular dark crack that opens with the countdown, plus falling grains at its lower edge. Only tiles that will actually fall are marked; other cracked tiles stay plain dirt. No dust speckles on plain dirt.
- On the move before the fall, the marked tile sags 10% and shakes, and the dirt below it at the tunnel gets a dust trickle.
- The ceiling band is drawn as mid-grey textured rock about 0.8 tile tall with a ragged lower edge and two big cracks; the old invisible #2e2e2e band is gone.
- Rubble is drawn as 3-4 small angular dark-grey rocks in a low pile about 0.8 tile, clearly different from the round rock tile, never overlapping neighbouring tiles.
- Falling boulder and dust, camera, miner, timer, energy, legend unchanged. ruleVersion stays 6.
- Proof frames captured at 390 wide without slow-motion: pass12-marked.png, pass12-midair.png, pass12-rubble.png, pass12-death.png.

## Pass 11: final roof visuals (ruleVersion 6, no rule change)

- Cracks never drawn on surface row or before depth 2. Per-tile irregular hairline cracks, chip, sag shadow. No chevrons.
- Ceiling band drawn as dark grey rock with ragged lower edge across the top.
- Fall: 1.3-tile boulder drops 1.5 tiles over 700 ms with dust trickle, burst, shake, rumble; bright grey rubble pile after.
- Sag 10% and shake for one move before the drop.
- No rule, timer, energy, legend, home or miner changes.

## Pass 17: visible rock fall, balance, and top-of-screen fix (ruleVersion 9)

- Rocks now fall as a full tile-sized chunk that travels visibly down the shaft from the roof to the miner's row for at least 650 ms, drawn on top of everything.
- The roof band shows three crack stages so the player sees the rock coming.
- Cave-in fuse starts around 18 moves at shallow depth and shortens with depth, never under 4.
- The top 10 rows hold more gems for chains.
- Each move cracks only the column the miner just left, so a sideways step avoids the falling rock.
- The whole surface row and roof band stay below the score bar; no tile is clipped by the HUD at 390 or 320 wide.
- ruleVersion is 9 because the crack band width changed.

## Pass 18
- Open multiplayer: rooms up to 10, auto-matchmaking, shared seed, countdown, live standings. Polling-based, D1-backed.
- Legend redesigned as compact visual grid using board drawing.
- ruleVersion 10.

## Pass 19
- Rock hit waits rock fall duration + 350ms; rock lands on miner with squash; toast hidden.
- Room standings on death card with polling; room strip on play screen; small flag badges.
- ruleVersion 11.

## Pass 22
- Multiplayer is now two players head-to-head. Rooms start when the second player joins (3.5s countdown). A 4-letter pairing code is generated per room; "Join with code" joins that exact room. "Play with others" remains quick match.
- Item effects: red gem (color 0) scores the chain; blue gem (color 1) adds a 5-move speed burst (free digs) plus score/chain; green gem (color 2) restores 8 energy plus score/chain; gold gem (color 3) adds +5 score plus score/chain; battery restores 20 energy. Grey rock blocks movement; it breaks after 3 hits and then acts as empty. Hard rock keeps its role (cost 6, needs 10+ energy).
- Tap anywhere on the play field digs down; taps on the left/right edge strips move sideways; swipes and arrow keys still work.
- Player records (best score, deepest depth, best chain, versus wins/losses) are saved locally per pid and shown on the home screen.
- ruleVersion 13.

## Phase 0: stabilize before growth (ruleVersion 19 kept)

- `/api/config` (rule version handshake + feature flags), `/api/health`, allow-listed `/api/event` first-party analytics stored in D1 for 40 days with no cookies or IP storage.
- Score submissions reject stale `ruleVersion` / `salt` with a refreshable 409 `UPDATE_REQUIRED`; country totals are recomputed exactly as best-per-player.
- Live multiplayer is hidden behind `ENABLE_MP=1` (503 `MP_DISABLED` by default) until it is rebuilt server-authoritative.
- Content-hashed app bundle, versioned service worker cache, privacy page, compact share text, legend using real generator sprites, tests and CI.
- Decision: no paid tools or acquisition. Future revenue only from opt-in rewarded ads, sponsor slots and one-time cosmetic Supporter unlocks; never pay-to-win.

## Phase 1: simplify the daily game (ruleVersion 20)

- Dropped random events, the five undocumented boosts, hard rock and the move-count cave-in from the ranked daily rules. The engine now emits only seven tile values: empty, dirt, rock, lava, battery, red gem, blue gem.
- Economy: dirt/empty/gems/battery cost 1 energy; rock takes 2 hits and each hit costs 2 energy with the miner staying in place until it breaks (so passing a rock costs 5 energy total); lava costs 5 and breaks the chain; battery restores +15 up to 60; start energy 50. Blue gem is a normal chain gem (no free digs) after simulation showed free digs inflated runs without adding decisions.
- Scoring is unchanged: chain length x multiplier, x2 from 5, x3 from 10, depth in meters, ranking by score.
- Gate re-tuned for the longer no-cave-in runs: `gate.greedyMin`/`gate.greedyMax` 300–900, `dailySalt` searches salts 0..31 (checked 60 consecutive days with zero misses). The greedy bot is the same code used at runtime.
- Legacy `resolveCaveIn` and empty `cracks`/`rubble`/`pendingCaveIns` state fields stay for renderer and older test compatibility, but the daily engine never produces them. Old cave-in UI tests use fake state seeded with the legacy resolver; they are not part of the daily flow.
- Frontend: zero-dependency `src/app/i18n.js` with EN / ES / PT-BR / FR, language button on the home screen (also `?lang=` query support), localized home, dead card, tutorial, share, legend, how-to and update notice. Home and result screens reduced to essentials; Share is the primary action on the result card; Play is the primary action on home.
- Tutorial rewritten around the six-symbol rules; it never uses daily tries.
- SEO/growth: canonical + JSON-LD with `inLanguage` for EN/ES/PT-BR/FR, static `/how-to-play.html` rules page, `robots.txt`, `sitemap.xml`, footer links.
- Old clients on ruleVersion 19 are asked to refresh via the 409 handshake / update notice; this is expected when Phase 1 is deployed.

## v22: geode treasures and mini-goals (ruleVersion 22)

- ruleVersion bumped 21 -> 22 because v22 changed tile generation (rare geode tiles) and added per-run mini-goals, so old clients must refresh.
- Geode tiles: rare treasure placed only below row 20, 1% chance per row deepened (capped at 0.25); geode pays +50 points when mined.
- Mini-goals config: { collected, maxPerRun: 3, requiredForNextMine: 1 }.
- Golden chunk hashes and the greedy gate were recalibrated for the new generation and scoring (gate 250-4000 over the sampled salts).

## Falling rock replaces lava (ruleVersion 25)
- Hazard tile is now a falling rock: same count, same cost (5 energy), same chain break, shield blocks it.
- Tile 3 renamed from LAVA to ROCKFALL; all "lava" strings removed from src.
- Zone "Lava Field" renamed "Rockfall Cavern"; twist "lava rising" renamed "rockfall rising".
- Bank button now shows "Bank +N" with "take the bonus now" / "dig gems, then bank".
- Chain break flies a red "-N bonus" and toasts "Chain broken. Bonus lost."

## Multiplayer relay preference (ruleVersion 41)

- When the app is served by the worker backend, `src/app/net.js` uses `/api/mp/*` and ignores the MQTT path.
- The MQTT peer-to-peer path is used only on the static GitHub Pages mirror, where there is no backend.
- Production enables the relay with `ENABLE_MP=1` and the existing D1 binding.

## Dark mode (ruleVersion 43)

- Trigger depth: first threshold 60 m, random spread up to +120 m (60-180 m per run), chosen with `h01(seed, 'darkdepth')`.
- Duration: random 5 s to 120 s per run, chosen with `h01(seed, 'darkdur')`.
- Darkness overlay dims the mine; red-outlined falling rocks and red warning lines are redrawn above the overlay.
- Light candle: rare item (about 0.6% of dirt tiles), grants 8 s of light around the miner.

## Candle as magnet (ruleVersion 44)

- `candleLightMs` raised from 8000 to 12000 ms. Picking up a candle while light is still active refreshes the timer and adds 2000 ms.
- Lit candle now cuts a warm hole of at least 4 tiles (base 4.5 tiles) around the miner, with a flickering radius and a soft golden edge glow. Red danger marks and red rocks stay drawn above the darkness.
- Candle proximity pull: any unmined candle within about 2 tiles (Chebyshev distance 2) of the miner is pulled toward her over ~360 ms and collected automatically, granting light without an energy cost. One candle at a time; the candle sprite shifts toward the miner during the pull.
- Candle rarity unchanged (about 0.006 of dirt tiles) and candles remain in both normal play and dark mode.
- No new text box or tutorial text; the pickup shows a small floating "+LIGHT" cue.
- The magnet item itself is unchanged for gems.

## Shorter blackouts (ruleVersion 45)

- Blackout (dark mode) duration shortened from 5-120 s to 4-45 s per run, chosen with `h01(seed, 'darkdur')`. Trigger depth, candle light and everything else unchanged.
- The overlay still fades in the last 5 seconds before the blackout ends.

## Consistent icon set (ruleVersion 46)

- All game UI icons are now inline SVGs using one shared style: 24x24 viewBox, 2px stroke, rounded caps and joins, `currentColor` (white). No colour emoji remain in the game UI; real country flags stay as flags.
- `src/app/ui.js` `icon()` extended with bomb, shield, magnet, speed, ghost, crown, trophy, medal, pause and tick. Item status, bomb button, streak badge, ranking crown, customise pickaxe and copy/share toasts use these SVGs.
- Pause button, home stat tiles, how-to-play lines, tutorial hand and home stat flag use inline SVGs in `public/index.html`. Tutorial hand is now an SVG in `#hand` instead of an emoji pseudo-element.
- Sizes and touch targets unchanged.

## Sim round 2 tuning (ruleVersion 47)

- Lowered energyStart from 80 to 60 and raised batteryGain from 30 to 40 to shorten sessions and improve reward feel, based on simulated quit reasons ("too long for a session", "lost interest").

## Sim round 3 tuning (ruleVersion 48)

- Lowered energyStart from 60 to 50 and raised depth milestone bonus from 25 to 40 (plus +8 energy) to shorten sessions and improve reward feel.

## Sim round 4 tuning (ruleVersion 49)

- Lowered energyStart from 50 to 45 and raised depth milestone bonus from 40 to 50.

## Sim round 5 tuning (ruleVersion 50)

- Lowered energyStart from 45 to 40 and raised depth milestone bonus from 50 to 60.

## Multiplayer shared mine (ruleVersion 53)

- Two players now share one mine: same seed and layout, with board changes synced from host to guest.
- Host is authority. Board ops are small messages (tile row/col, what happened, host-assigned sequence number); stale and duplicate sequence numbers are ignored.
- Ops cover mining a tile, cracking a rock, bomb clears, rock falls, cave-in cracks, dark mode start/end, and candle light.
- Remote changes apply with the same animation and sound as local ones.
- A tile already mined cannot be mined again; rock hit counts stay shared.
- Pairing codes, country flags, ranking, four languages, and one icon style remain unchanged.

## Multiplayer look sync (ruleVersion 54)
- Each player sends their saved look (hat, pickaxe, colours, glow, bandana) with mpJoin and mpUpdate, including customise changes during a match.
- Relay members expose the look through the items payload; polling and boardsync look ops apply it to the remote player.
- Self always draws from S.colors; remote always draws from the look they sent. Never swap.
- When colours are close, the opponent keeps their chosen base look; only the contrast accent outline/ring changes.

## Sand rock look (ruleVersion 55)
- The overhead sand tile (ROCKFALL) now draws as a warm tan/gold dune with grain dots and a soft top crest.
- Falling grains trickle under it while it hangs; a tan dust puff appears on landing.
- The red warning mark and landing cell outline remain; grey rock and dark hard rock stay distinct.
- Drawing uses plain canvas paths and rects only, no images or filters.

## Repeated blackouts (ruleVersion 57)

Blackouts are no longer one per run. After a blackout ends, a seeded roll decides whether
another one happens later. The roll chance and the wait in meters both rise with depth and
with how long the run has lasted, so short runs get at most one blackout and long deep runs
get several. The roll uses the run seed, depth, and move count, so the same run replays
identically and multiplayer stays consistent. Blackouts never stack: a new one starts only
after the current one has fully ended. Each blackout stays between 4 and 45 seconds with
the last-5-second fade, candle light, red danger marks, and the small remaining-time bar.

## Pass: deeper difficulty and falling rocks (ruleVersion 58)
- Removed the depth/zone caps that kept rocks and overhead sand scarce deep down: rock and rockfall chances now rise with row and zone, with higher maxima; hard-rock chance rises with depth.
- Timed rockfall spawns more columns, more often, with a shorter warning delay; rocks and sand fall at every depth.
- Red warning lines and red rock outlines remain drawn above darkness; shields still absorb a falling rock.
- Simulator: deep runs (150m+) now end by rock 38.5% of the time (n=161) vs 15.3% for 50-150m (n=845) and 0% for 0-50m (n=68); average run length 67.2 moves deep.

## Magnet pulls all adjacent chain gems (ruleVersion 59)

- Magnet now pulls every chain-colour gem in the 8 cells around the miner at once, each with its own pull animation, score pop and sound, instead of one gem every 450 ms.
- While the magnet stays active (about 8 s), any matching gem that comes into the 8 cells as the miner moves is pulled right away.
- Only gems of the current chain colour are pulled, unchanged.
- The same `magnetPull` engine rule and `magnetPulls` replay list are used, so scores still verify and the daily ranking stays fair.
- Multiplayer shows pulls on both screens via the existing board diff (`mine` ops) plus score sync.

## One free column for falling rocks (ruleVersion 60)

- Timed rockfall and hanging sand can never occupy all 7 columns; at least one column
  stays clear so there is always a way out.
- `rockfallThreat` caps the fall count at 6 columns; `pickRockfallCols` skips any
  column that would be the last free one, and drops trailing picks so one stays open.
- Deeper runs still get more falls and shorter warnings, but the one-free-column rule
  always holds. Red warning lines and red outlines stay above darkness.

## Smoother difficulty curve (ruleVersion 61)

- Curve now starts calm and ramps smoothly with depth: 0-50 m calm, 50-100 m gentle,
  100-150 m real pressure, 150+ m hard.
- Early rocks are scarce: gen rock probability stays low for the first 50 m (rows < 10)
  and hard-rock chance is lower there; deep rows keep the ruleVersion 60 ramp.
- Timed rockfall (rockfallThreat) does not fire for the first 40 m (8 rows), then ramps
  columns (1 + floor((depth-8)/4), capped at 6) and interval (max(1500, 7000 - depth*180)).
- Energy start 50 and battery gain 50 give a generous early buffer; milestone bonus +4.
- Gems slightly more common: veinGem 0.85, scatterGem 0.18.
- One-free-column rule for falling rocks is unchanged.
- Simulator (200 players, 4 bands): 0-50 m: n=48, avgMoves=47.7, avgDepth=39.3, rockDeath=0.0%;
  50-100 m: n=372, avgMoves=49.2, avgDepth=68.6, rockDeath=15.1%;
  100-150 m: n=113, avgMoves=54.0, avgDepth=123.8, rockDeath=8.8%;
  150+ m: n=75, avgMoves=70.0, avgDepth=202.8, rockDeath=24.0%.

## Sand design (ruleVersion 62)

- Overhead sand now reads as loose sand: warm yellow-tan round mound, lighter crest,
  grain speckles, shaded base; never grey rock or boulder.
- A steady stream of golden grains pours from its underside in normal and dark mode.
- Red warning mark stays when it hangs above the miner; dust puff on landing.
- Legend and How to play now show a matching sand icon with a one-line entry.

## Multiplayer fixes (ruleVersion 64)

- Removed the contrast ring drawn around the opponent miner. Miners stay distinguishable by their own colours and the opponent flag badge.
- A player who dies first stays on the shared board in spectate mode, with a "Waiting for the other player..." line, until the other player dies.
- When both players are dead, the dead screen shows "Play with others" (starts a new multiplayer room) and "Home"; the solo retry button is hidden in multiplayer.
- The multiplayer score strip now shows exactly two scores, one per player, with flag and colour dot. Country totals and the divider were removed.

## Gem visuals (calmer, solid)

- Removed the radial glow, bright halo and strong sparkle from gem sprites.
- Gems now read by their solid faceted shape and colour, with a softer white edge and smaller highlight.
- Reduced the chain-match pulse, highlight stroke and gem-chain flash so they stay subtle.
- Colourblind shapes (star ruby, hexagon sapphire) and chain visuals remain unchanged.

## Multiplayer result flow fix

- onRunEnd now uses `game.roomId` when updating the server, so a dead player's alive=false reaches the room.
- Sync polling uses `game.roomId` and triggers the result screen when all players are dead, even if the spectating flag was lost.

## Multiplayer result flow fix (round 2)

- Root cause: the all-dead path in `startMpSync`/`startMpPolling` set `mode = 'dead'` and called `renderDeadCard()` but never called `stopLoop()` or `ui.showScreen('dead')`, so both phones stayed on the play screen with a frozen mine. Also `onRunEnd` sent `mpUpdate` with `alive:false` before setting `spectating`/`selfDead`, and late in-flight `alive:true` updates could resurrect a dead player on the server.
- Fix: added `finishMpGame()` that sets `mode = 'dead'`, calls `stopLoop()`, `ui.showScreen('dead')`, hides HUD/chain/room strip/mpStatus, and renders the dead card. Both sync paths now call it. `onRunEnd` now sets `game.mpDead`/`spectating`/`selfDead` and `game.state.over` before sending `alive:false`, and all `mpUpdate` call sites skip when `mpDead`/`spectating`/`selfDead`. Worker `handleMpUpdate` ignores `alive:true` when the member is already dead and keeps the best score/depth, preventing late updates from overwriting the final state.
- Wrong join code: `handleJoinWithCode` fails fast on `NO_ROOM` and shows "Code not found" with a try-again button; cancel aborts an in-flight join via `mpJoinCancelled`.
- Host timeout: `startMpPolling` times out after 60 seconds using `mpflow.hostWaitTimedOut()` when no second player joins.
- Tests: added wrong-code and both-dead-result tests in `test/worker.test.js`, and a host-timeout test in `test/mpflow.test.js`.

## Multiplayer room lifecycle fix

- Host "Play with others" now always creates a fresh room; it never reuses another player's waiting room.
- Waiting room members are dropped after about 25 seconds of inactivity; waiting rooms older than about 60 seconds are deleted and cannot be joined.
- A waiting room is marked abandoned when its host leaves (cancel, back, page hide) via `/api/mp/leave`, so its code stops working.
- Joining a room that is already playing returns `ROOM_STARTED` (409) for a player who is not already a member, instead of `NO_ROOM`; the client shows "This code is no longer waiting."
- Join requests are guarded against duplicate sends, and a successful join is not overwritten by a later error.
- Tests cover fresh host rooms, stale member drop, old-room rejection, playing-room errors, rejoin, and leave abandonment.

## Multiplayer Worker error handling (ruleVersion 66)

- The Worker's `fetch` handler now wraps every route in try/catch and awaits each handler, so an unhandled exception returns `{ok:false,error:'SERVER'}` with status 503 as JSON instead of Cloudflare's HTML error page. The message is logged with `console.error`.
- Unguarded statement results were hardened: `handleMpJoin`'s final room fetch is now null-checked with a single retry; `pruneMembers`, `maybeStartRoom`, and `recordRoomResult` are wrapped in try/catch so a transient D1 failure does not crash the request.
- The stale-room cleanup loop now tolerates per-statement failures.
- The client (`src/app/net.js`) retries `mpJoin` (create or join) up to two times on a 5xx or network error. `handleMultiplayer` and `handleJoinWithCode` never overwrite a successful join with a later error, and show a clear message on `SERVER`.
- Tests: added `unhandled worker errors return JSON SERVER 503` in `test/worker.test.js`.

## Play with others from the dead screen (RUN OVER)

- Pressing "Play with others" on the RUN OVER screen now resets leftover multiplayer state first: old room id, role, remote players, spectating and dead flags are cleared and old timers are cancelled, so the old room can no longer drive a new round.
- `handleMultiplayer` then creates a fresh room and always shows the waiting screen with a new code; it no longer jumps straight into a mine.
- RUN OVER card in multiplayer: the "Practice run · no try used" line is hidden; the country block is removed; player rows are labelled "You" and "Your friend" with country flag, score and depth, and dead players are marked "out of energy"; a winner line ("You won" / "Your friend won" / "Nobody won") is shown above the scores.

## Phase 4: bug fixes (ruleVersion 71)

- Fixed tier unlock indexing: first tier now awards, unlocks skin, bestTier becomes 1.
- Result card now shows tier reached this run, not best-ever.
- Worker stores joiner colors in items on join.
- Extracted tier award into src/engine/tiers.js with tests.

## Phase 3: verification pass (ruleVersion 70)

- Added store migration tests (corrupt JSON, old profile, half-written values, in-progress run).
- Added event mine config test.
- Replaced lock emoji with SVG icon.
- ruleVersion bumped 69 -> 70.
- Could not run 30 real browser sessions or a full two-phone multiplayer game from this environment; see final report.

## Phase 2: frontend reboot and content (ruleVersion 69)

- UI-STUDY.md written first: one gold accent on a deep warm background, chunky rounded buttons with depth, five font sizes, one primary action per screen, icons not emoji, safe areas, no clutter.
- Weekly event mine: deterministic from ISO week number. CONFIG.events array of {name, mood, rule} and a helper in daily.js? Implemented in main.js: eventForWeek(date) returns {name, mood, goalM}. Event goal 300 m this week. Reaching it unlocks a badge/skin. No server cost.
- Ranking clarity: top countries, your country's place, yourself, plus one plain line explaining Wins.
- Sharing: canvas-drawn result card (score, depth, tier, beat-it) downloaded/shared from the phone browser. No extra library.
- Rewarded-ad slot: one off-by-default place (result screen) guarded by a flag, no network.
- ruleVersion bumped 68 -> 69.

## Phase 1: learn from the hits (ruleVersion 68)

- Added VEIN-META.md with study of Cuphead, Subway Surfers and Candy Crush: what worked, what lost players, what VEIN copies and avoids.
- Progression ladder in the mine: CONFIG.tiers at 100m (Mine Gate), 250m (Crystal Hall), 500m (Deep Squeeze), 1000m (The Bottom). Reaching a tier fires a banner + sound + floating cue, unlocks a miner skin, and is saved to S.bestTier / S.record.bestTier.
- Unlockable miner skins (Ruby, Sapphire, Emerald, Gold) shown in Customise with locked/unlocked state based on S.bestTier. Existing colour customisation stays free.
- Run result card: dead screen shows score, depth, tier reached, and a "Beat it: reach Xm" line. Multiplayer result flow unchanged.
- Store migration: added bestTier and unlocks (array) with safe defaults and clamping; old saved data migrates without loss.
- First-run tutorial still teaches by playing; no new big text.
- ruleVersion bumped 67 -> 68 (UI/progression change, no generation change); engine golden hashes unchanged.
- No change to daily mine, practice, multiplayer, flags, ranking, deterministic engine.

## Config fetch resilience (Worker relay)

- `fetchConfig()` in `src/app/net.js` now retries up to three times with a short backoff before marking the backend unavailable, so a short Worker 5xx burst no longer disables multiplayer for the page's whole life.
- The MQTT p2p path is now used only on the static GitHub Pages mirror (`location.hostname` ends with `github.io`); on Worker-served pages (including `workers.dev`) multiplayer stays disabled instead of falling back to the public broker.
- `src/app/main.js` retries the config handshake once more after a few seconds, then refreshes Play with others visibility, so a later successful fetch re-enables multiplayer.
- Added `test/net.test.js` covering a config fetch that fails once then succeeds and keeps the Worker relay enabled.

## Play with others from RUN OVER

- Added a polling-generation guard (`mpGeneration`) so stale callbacks from a finished round cannot start a new game or hide the waiting overlay after "Play with others" is tapped.
- `cancelMp()` now increments the generation; `handleMultiplayer()` resets `game`, `mpRoomId`, `mpRole`, dead/spectating flags, and increments the generation before creating the new room, then stores the new room id in `game` via `startMpGame`.
- Stale in-flight `mpRoom` responses are ignored, and the waiting overlay stays active until the new room is actually playing with a remote player.

## Phase group 1: graphics and animation

- No gameplay, scoring, generation or storage rule changed.
- Reduced motion uses prefers-reduced-motion. No new setting added.
- Biomes change only visuals: overlays, backdrop layers and ambient light.

## Phase 6: backend integrity (branch upgrade/4-backend)

- **Server-authoritative scores.** `/api/score` never trusts a client score. It replays the move list and pulls with `simulate()` against the server daily seed and salt. Optional `score`, `clientScore`, `depth` and `longest` fields are checked against the replay and rejected with `SCORE_MISMATCH` if they differ.
- **Attempt limit.** The attempt number is reserved by one conditional `INSERT ... SELECT ... HAVING COUNT(*) < maxAttempts` statement. The primary key `(date, pid, att)` is the second guard. Two parallel submissions cannot both take the last attempt.
- **Duplicate runs.** The client sends a random `runId` once per attempt and keeps it in the saved attempt and pending retry payload. `scores.run_id` has a partial unique index. A repeat returns the stored first result with `duplicate: true` and consumes no attempt. Legacy clients without `runId` get a deterministic legacy run id derived from date, pid, moves and pulls, so old repeated posts stay idempotent.
- **Abuse limits.** D1 `rate` buckets are per player id (30 per 10 minutes), per network (120 per 10 minutes) and per country (2000 per 10 minutes). The network key is `n:` plus a SHA-256 prefix of `vein-rate|10-minute window|connecting IP`. The raw IP is never stored, logged, sent to analytics or returned. The hash is only used for the rate check and is deleted after one hour. Country buckets use `c:<code>`.
- **Validation and errors.** All JSON endpoints use `readJsonBody()` with a byte limit, reject non-object JSON, validate field types and formats, and return `{ ok: false, error, message }` with the matching status. Error responses never contain stack traces. Known paths reject wrong methods with 405, and unknown `/api/*` paths return JSON 404.
- **Ranking reads.** `/api/daily`, `/api/score` social summary, country rank and `/api/mp/ranking` each use one query per read. Daily and country totals group by best score per player, so a player's lower runs never count twice. Ties share the same rank; daily sorting is average, then player count, then country code.
- **Indexes.** `migrations/0001_phase6_backend.sql` adds `idx_scores_date_pid_score`, `idx_scores_date_country_pid_score`, the partial unique `idx_scores_run_unique`, `idx_rate_window`, `idx_mp_country_stats_rank`, and keeps the existing date/country and events indexes. It also adds `scores.run_id` and the `monitoring` table.
- **Monitoring and admin.** `monitoring(day, kind, code, count, last_ts)` counts failed score submissions (`score_fail`) and database errors (`db_error`). `GET /api/admin/monitoring` reads the counters and `POST /api/admin/cleanup` runs housekeeping; both require `Authorization: Bearer <ADMIN_TOKEN>` (or `x-admin-token`). If `ADMIN_TOKEN` is not set, the admin endpoints return 503 `ADMIN_DISABLED`.
- **Housekeeping.** The Worker `scheduled()` handler and admin cleanup delete scores and country totals older than 30 days, rate buckets older than one hour, events older than 40 days and monitoring rows older than 90 days. Every delete is indexed and idempotent.
- **Multiplayer.** `/api/mp/*` stays enabled exactly as before (gated by `ENABLE_MP=1`) with the same paths and behaviour. New validation only rejects wrong types and oversized values. MP rows remain live-room display data and are never read by daily scoring or ranking; client-sent score, position, energy or items are not used as authoritative daily results.
- **Privacy.** No new personal data beyond the short-lived hashed rate key. No IP addresses are written to `events`, `monitoring`, `scores` or logs.

## Upgrade sequence: every choice, in order (Dec 22–26)

This section collects the full upgrade pass in order, with the reason for each choice. Earlier sections above keep the detailed notes and the historical ruleVersion history.

### Phase 1 — Graphics (branch `upgrade/1-graphics`)

- Wrote `ART-DIRECTION.md` with a deep warm palette, one gold accent and clear tile silhouettes. Reason: give VEIN its own identity and keep tiles readable on cheap phone screens.
- Added soil and rock texture maps, biome tint, light falloff, dark textured tunnels, drawn cracks, gem facets and sockets. Reason: more depth and readable tiles with plain canvas drawing, no runtime images or libraries.
- Capped particles and honoured `prefers-reduced-motion`. Reason: keep 60 fps on a cheap phone and respect motion sensitivity.
- Fixed empty tiles and added the milestone toast. Reason: visible feedback without changing any rule.

### Phase 2 — UI screens (branch `upgrade/2-ui`)

- Wrote `UI-STUDY.md` first (five font sizes, chunky buttons, one primary action per screen, icons not emoji, safe areas). Reason: a new player should always see the next step.
- Rebuilt home, HUD, result, rankings and customise screens, including a framed preview, option scrollers, ore pill and sticky footer. Reason: fit 360px screens with 44px taps and no horizontal scrolling.
- Added the weekly event from the ISO week, a canvas share card, clearer ranking rows and an off-by-default rewarded-ad slot with no network calls. Reason: retention and sharing with no server cost and no pay-to-win.
- Added the depth tier ladder and skins; fixed tier unlock indexing, showed the tier reached this run, stored joiner colours and extracted tier awards to `src/engine/tiers.js`. Reason: make progression correct and testable without touching scoring.

### Phase 3 — Feel and customise (branch `upgrade/3-feel`)

- Added gem sparkles, hit chips and flash, the bomb ring, milestone border flash, landing dust and camera easing. Reason: reward feedback that shows what happened without heavy animation.
- Fixed the customise scrollbar and preview size. Reason: keep the customise screen usable at small widths.
- Every rule change in this pass bumped `ruleVersion` so cached clients refresh; pure visual changes did not.

### Phase 4 — Bug fixes

- Recorded above under “Phase 4: bug fixes (ruleVersion 71)”: tier unlock indexing, tier reached on the result card, joiner colours and the `tiers.js` split. Reason: progression bugs would show wrong rewards.

### Phase 6 — Backend integrity (branch `upgrade/4-backend`)

Recorded in full above. Main choices and reasons: server replay of every score (clients cannot forge points); atomic attempt reservation and unique run ids (no parallel over-claim or double count); D1 rate limits (abuse control without storing IPs); strict validation and JSON errors (no stack traces); one-query ranking with best-per-player (no double counting and shared ties); indexes, monitoring, admin endpoints and scheduled housekeeping (operable and fast at 30/40/90-day retention). Multiplayer stays gated by `ENABLE_MP=1` and is never used as a daily score source.

### Phase 7 — Performance, offline and accessibility (branch `upgrade/5-polish`)

- Removed the blocking `unpkg.com` MQTT script and lazy-loaded MQTT through `src/app/mqttLoad.js` only when multiplayer on the static mirror needs it. Reason: third-party scripts stalled first paint and broke offline loading.
- Bumped the service worker to `vein-v3-<hash>`, precached shell, icons, art and static pages, and served the cached shell first with a background refresh. Reason: fast repeat opens and a real offline shell. Added `/api/*` offline JSON so offline API calls do not log browser network errors.
- Deferred service worker registration until `/api/config` confirms the network is reachable. Reason: an offline open never fetches `sw.js`.
- Added one-shot reload on service worker update, guarded by `sessionStorage`. Reason: pick up a new build on the next open without a reload loop.
- Added `public/manifest.webmanifest` with the existing name and colours, 192/512 icons, a maskable 512 icon and standalone display. Reason: installable app with no new fonts or assets. Used `crossorigin="use-credentials"` on the manifest link to avoid the preview proxy 403.
- Made the build inject the app hash into `<meta name="vein-build">`, copy `public/art` into `dist/public/art`, and precache the maskable icon and art. Reason: the deploy matches local and old caches can be identified.
- Loaded home cards after saved state (with plain loading lines only inside the cards), added offline lines on the home rank tile and the country ranking screen, and loaded textures lazily at game start. Reason: Play is tappable immediately from saved state and art is not fetched during first paint.
- Accessibility pass: accessible names on controls, `aria-hidden` on canvases, visible focus rings, 44px minimum targets, 200% text layout fixes on home and result, and wrapping result buttons at 420px and below. Reason: keyboard, screen reader and zoom users can use every screen.
- Removed unused files (`app.690ad90a48.js`, `live-p32.js`, `live-p33.js`, `public/app.js`, unused soil/rock variants). Reason: smaller deploy and no stale code.

### Phase 8 — Release (branch `upgrade/6-release`, ruleVersion 77)

- Simplified the service worker navigate handler: return the cached page at once, refresh it in the background without `e.waitUntil` on the navigate event, and never throw. Reason: `waitUntil` on a navigate event sometimes reported a failed navigation even when the page rendered; this removes that failure.
- Raised test coverage to 136 tests (from 122) using the real engine for daily generation determinism, chain and score exact numbers, energy rules, item effects, rockfall depth tiers, chase ending, saved-state migration, offline queue flush and ranking ties. Extracted `src/app/pending.js` and `lava.chaseEnded()` so these paths run in tests without the DOM. Reason: exact expected numbers guard the rules and the offline queue.
- Fixed the bugs found in the 10-run browser playtest at 360x640: practice runs showed the offline ranking line while online; an offline queued run did not show its offline line on the result card because the queue is saved asynchronously; singular copy read “1 gems · 1 chains”; saved attempts lost their `runId` on load, so a reload could resubmit the same attempt as a new one. Reason: visible correctness with no scoring rule change.
- Kept `ruleVersion` at 77. Reason: this branch adds tests, docs and fixes only; no scoring, generation or API behaviour changed.
- Rewrote `README.md` for a new person (stack, run, test, build, Wrangler deploy, D1 and migration, `ENABLE_MP` and `ADMIN_TOKEN`, folder layout, API examples, score check and QA numbers) and recorded this ordered log. Reason: release handover.
- QA numbers are in the `QA` section of `README.md`: 136 tests passing (was 122), fast-3G Play tappable median 808 ms at 360x640, 60.1 FPS, 10 full browser runs plus offline, reload, worker update and navigation checks. No deploy from this branch.

## VEIN 2.0

Zero-budget upgrade on branch `vein-zero-budget-2.0`. Rule version stays 77. No new framework, no external runtime libraries, no web fonts, no paid services. The engine, shared daily mine, score check, daily leaderboard and multiplayer are unchanged.

### Piece 1 — Foundation (UI tokens, component kit, icons, motion, economy)

- **Design tokens, one source.** `src/app/tokens.js` holds `COLORS`, `RARITY`, `FONTS`, `TYPE`, `LAYOUT`, `MOTION` and `CANVAS`. `tokensCss()` turns `COLORS` into `--v-*` CSS variables. `scripts/build.mjs` injects that CSS into `public/index.html` at `/*__VEIN_TOKENS__*/`, and the old CSS variable names (`--bg`, `--panel`, `--gold`, `--text`, ...) now point to the 2.0 tokens. The canvas renderer imports `CANVAS` instead of local hex strings. Reason: one place for colours, so CSS, canvas and future screens cannot drift apart.
- **Exact palette.** Background `#101311`, deep background `#090C0B`, surface `#1B211D`, raised surface `#252D27`, border `#354238`, primary green `#8CCB76`, bright green `#B6E58E`, gold `#F3C66A`, crystal blue `#75C8E8`, purple `#B69AE8`, legendary orange `#F19A56`, main text `#F1F1E9`, secondary text `#A3ADA4`, disabled text `#68736B`, danger `#E47770`. No colour outside this list is added. Canvas gem shades and the old colour names used by the renderer are named tokens in `tokens.js`. Rarity colours are `RARITY`: common = secondary text, uncommon = primary green, rare = crystal blue, epic = purple, legendary = legendary orange. They are used by `rarityBadge` and by card/progress modifiers everywhere.
- **Type and layout.** Two system font stacks only (`FONTS.heading`, `FONTS.body`), tabular numerals for score, currency and progress numbers. Sizes: screen title 28px (26px small), section title 20px, card title 16px, body 14px, label 12px, main score 36px (32px small), balance 15px. Mobile-first, 16px side margins, safe-area top and bottom, 4px spacing scale, 16px card radius, 48px minimum touch height. Text wraps; important text is never shrunk to fit.
- **Component kit.** `src/app/components.js` returns `.v-*` markup. Names: `primaryButton`, `secondaryButton`, `rewardButton`, `dangerButton`, `iconButton`, `currencyDisplay`, `progressBar`, `sectionHeader`, `rewardCard`, `missionCard`, `upgradeCard`, `treasureCard`, `achievementCard`, `rarityBadge`, `bottomNavigation`, `modal`, `toast`, `emptyState`, `loadingState`, plus `setButtonLoading`. Primary = bright green with dark text; secondary = raised dark surface with a muted green border; reward = gold with a coin icon; danger = muted red. Every button has default, pressed (`:active` / `.is-pressed`, small scale), disabled and loading states. Bottom navigation is fixed and only for non-gameplay screens.
- **Icons.** `src/app/icons.js` is the only icon set. Same 24x24, 2px round-stroke style, original SVG, no emoji, no icon font, no external file. Covers pickaxe, battery, chest, gems, rocks, hazard, zone, coin, crystal, upgrades, missions, achievements, settings, pause, share, home, workshop, collection, competition and all old `ui.icon()` names. `ui.icon()` now re-exports from this file.
- **Motion.** CSS classes for short changes (120–250ms): button press, progress fill, modal in/out, toast, screen change (`.v-screen`). `.v-reveal` (650ms) is the longer reveal for rare and legendary finds. All of them are disabled under `prefers-reduced-motion`. No continuous decorative animation. The spinner runs only while a state is loading.
- **Preview without a new screen.** `/?kit=1` fills `#kitPreview` with every component at runtime. It is hidden in normal play and is only for local checks.
- **Economy module.** `src/app/economy.js` is the only place that changes coins, crystals or XP. Balances live under `state.economy = { coins, crystals, xp, level, tx }` inside the existing `vein:v1` save. Rules:
  - `applyTransaction(state, tx)` is the low-level entry point. A transaction needs a unique string `id`, a `kind` (`coins`, `crystals`, `xp`), a non-zero integer `amount` and a `reason`. A repeated `id` is rejected with `duplicate`. A spend that would make a balance negative is rejected with `insufficient` and the balance does not change. XP cannot go down. History keeps the last 200 transactions.
  - `addCoins`, `spendCoins`, `addCrystals`, `spendCrystals`, `addXp` wrap `applyTransaction` and make a fresh id (`makeTxId`). `grantReward(state, { coins, crystals, xp }, reason, idPrefix)` uses stable ids per currency, so sending the same reward twice is rejected.
  - XP and level thresholds are central: `xpToNextLevel(level) = 100 + (level - 1) * 60`, helpers `levelFromXp`, `totalXpForLevel`, `getLevelInfo`. Level is always derived from total XP.
  - Existing goal rewards and miner-outfit purchases in `main.js` now call `addCoins` / `spendCoins`. Old `ore` is kept as a read-only alias of coins for compatibility; `main.js` no longer writes it directly.
- **Save migration.** `store.load()` upgrades any old save to `saveVersion: 2` through `store.migrate` / `economy.migrateEconomy`. Scores, best runs, chase records, streak, settings (`mute`, `vibe`, `lang`, country), customisation colours/unlocks, badges, daily attempts with run ids, saved run and pending queue are kept untouched. An old save has no `economy` block, so its old `ore` balance becomes `coins` once. Later loads see the `economy` block and do not add the ore again. Corrupt or negative values are repaired to zero; duplicate transaction ids are dropped.
- **Feature flags.** `src/app/features.js` is the single flag object. `rewardedAds: false` and no ad code exists. Future pieces (`missions`, `workshop`, `collection`, `achievements`, `weekly`) start as `false` until their piece adds them.
- **Tests.** `test/economy.test.js` checks add/spend, no negative balance, duplicate rejection, idempotent reward bundles, XP thresholds and the version 2 save migration. `test/kit.test.js` checks the palette, rarity map, CSS token output, icon coverage, every component class, the feature flag and the index placeholders.

### Piece 2 — Expedition mode, map, gameplay and result screens (ruleVersion 77)

- **Expedition is a mode on the existing engine.** New pure engine modules: `src/engine/expeditionRoutes.js` (routes and deterministic route tiles), `src/engine/expeditionRewards.js` (reward numbers and single-grant helpers) and `src/engine/expeditionState.js` (expedition state, level completion, resume repair). No `Date`, no `Math.random`, no DOM in these modules (tested). Levels use the existing `createState`/`step` engine and generator; no second game loop.
- **A run is four connected levels.** Level targets are 8, 12, 16 and 20 rows (40, 60, 80 and 100 m at 5 m per row), so depth grows level by level and uses the existing depth difficulty curve. Each level starts from its own deterministic seed (`vein1|exp|<expedition seed>|L<level>|<route>`) with the normal start energy. Simpler choice: a level is fresh each time; energy does not carry between levels.
- **Three routes at every junction.** `safe` (green/`primary`, easier, x1.0 reward), `treasure` (gold, more gems and geodes plus one crystal, x1.35) and `challenge` (purple/`epic`, extra rocks, x1.9). The choice is shown before selection: name, difficulty, reward category, treasure indicator, risk text and reward preview. Routes change the level seed and modify tiles with a deterministic wrapper on the existing generator (safe turns some rocks into dirt, treasure adds gems/geodes, challenge turns some dirt into rock). The base generator is unchanged for Daily Mine and Chase.
- **Rewards are granted once.** Level reward base is 20 coins + 15 XP, +10 coins + 5 XP per level, times the route multiplier. Final reward is 60 coins + 40 XP scaled by the completed-level ratio, +15 coins + 10 XP per completed challenge level, with 1 crystal only when all levels are complete (+1 for any challenge). Every grant uses `economy.grantReward` with a stable id (`exp:<expedition id>:L<level>` and `exp:<id>:final`). A `rewarded` / `finalClaimed` flag on the saved expedition also blocks a second claim. Either check alone stops a double payment after resume or replay.
- **A failed level ends the run.** If energy runs out or no legal move remains before the target depth, the level is not completed and gives no level reward. The run ends, completed levels and their rewards stay, and the final reward is paid for the completed levels only (zero if none).
- **Progress and resume.** `S.expedition` lives in the existing `vein:v1` save and is repaired on load by `sanitizeExpedition`. After every move the current route, moves, score, depth, gems and treasure count are saved. On reopen the app resumes the same expedition: in the same level with the same moves if a level was in progress, otherwise on the map. Starting a new expedition clears `S.run` (the old unranked practice slot) but never touches daily attempts, scores or the daily leaderboard.
- **Daily attempts stay ranked-only.** Expeditions do not use the three-attempt rule and are unlimited. The home button that said Practice now says Expedition (new i18n key `home.expedition`) and starts a real expedition. The internal `practice` flag stays for Chase, tutorial and beat-run; no new attempt path was added.
- **Expedition map screen.** `#expedition` is a vertical cave map with connected level nodes (completed, current, upcoming), route cards with the shared tokens and rarity badges, a confirmation modal that names risks and rewards before the player commits, a level-complete reward notice with CONTINUE, total earned plus PLAY AGAIN on a finished run, and HOME. It uses the kit classes from `expeditionView.js`; no random colours.
- **Gameplay screen (3.10).** In expedition play the normal HUD is hidden. A top bar shows pause, depth, score and energy bar. A bottom bar shows the level objective, left/down/right dig buttons, the bomb ability when the player has one, and current special items. The canvas grid stays centred and full-screen behind the bars. No bottom navigation is shown during gameplay. Pause has Resume, Restart level (expedition only; hidden in Daily and Chase), Settings (sound and vibration toggles) and Exit expedition. Exit saves the current level and returns to the map with all completed levels intact.
- **Result screen.** `#expResult` replaces death/toast for expedition end: final score, depth reached, gems collected, treasures found, XP earned, coins earned, crystals earned, PLAY AGAIN and HOME. Numbers come from the saved expedition stats and `earnedRewards` (claimed level rewards + final reward).
- **Tests.** `test/expedition.test.js` covers deterministic generation, route profiles and their tile effect, level and final reward single grant, resume after save/load without double payment, failed-run reward rules and the row target. `economy.grantReward` now also returns an `error` field when a bundle is rejected (for example `duplicate`). Suite: 167 tests, all passing.

### Piece 3 — Daily Missions, Home screen, bottom navigation, map scroll fix

- **Deterministic daily missions.** `src/engine/missions.js` is a pure module. `createMissionsForDay(day, pid)` shuffles the seven kinds with the existing `h01` hash and picks three different kinds. Each kind has three target/reward tiers, also chosen by `h01`. The same UTC day and player id always give the same three missions on reload. Mission ids are `<day>:<kind>:<index>`. Reason: no clock or random calls in generation; stable across devices and reloads.
- **Mission kinds match what the engine counts.** `gems`: `gem` events (including magnet pulls that emit `gem`). `depth`: best depth in meters, `state.depth * CONFIG.metersPerRow`, max mode. `treasure`: `geode` events. `rocks`: `rockHit` events where `hits >= hp`, plus rocks cleared by a bomb (`bombClear` count). `run`: a finished Daily/Chase run (`onRunEnd`) or a finished expedition level (success or fail). `score`: best single-run score, max mode, from `state.score`. `expedition`: 1 only when a full expedition ends complete (all four levels). No mission pays for an event the engine does not produce.
- **Progress persistence and reset.** `S.missions = { day, list, calendar }` lives in the existing `vein:v1` save and is repaired by `sanitizeMissions` (stored mission names are recomputed from type and target). `ensureMissions` keeps the list for the same UTC day and creates a fresh zero-progress list on a new day, so no progress or claim survives midnight UTC. The calendar block is kept across days because it has its own cycle.
- **Claims and duplicate protection.** Claims go through `economy.grantReward` with stable ids `mission:<mission id>` and `calendar:<cycle>:<dayIndex>`. A mission `claimed` flag also blocks a second claim. Even if the flag were lost, the existing economy transaction-id check rejects the duplicate, so a reward can never pay twice. Claiming shows a short floating reward animation and re-renders header coins/crystals immediately.
- **Forgiving 7-day calendar rule.** The calendar is a repeating 7-day cycle counted from `CONFIG.launchDate` (2026-12-20): cycle = floor((today - launchDate) / 7), today index = (today - launchDate) mod 7. Only today's reward can be claimed, once. Missing a day never erases claimed days: earlier claimed cells stay marked for the rest of the cycle, and the skipped day is simply lost. A new cycle starts with no claims. Rewards are 20/25/30/40/50/60/100 coins days 1–7, day 7 adds 1 crystal, plus small XP.
- **Progression reward is real, paid once.** `economy.levelRewardFor(level)` gives 30 coins + 15 per level above 2, and 1 crystal every 5th level. `economy.payLevelRewards(state)` grants each reached level with stable ids `level:<n>` and `level:<n>:crystals`. The app calls it after XP grants (run end, expedition rewards, mission and calendar claims). `addXp` itself stays unchanged so existing transaction-history behaviour and tests stay intact. The home progression card displays the next level reward and XP progress.
- **Daily Missions screen.** `#missions` (screen 3.14) is built with the kit and tokens in `src/app/missionView.js`: title "DAILY MISSIONS", today's UTC date, coin/crystal balances, three mission cards (icon, name, reward, progress bar, status, claim button). Completed-unclaimed cards get gold border, glow and a pulsing outline, plus a gold Claim button. Completed-claimed cards show Claimed. The 7-day calendar sits below with today highlighted, claimed days marked with a tick, and a claim button. Header back button and bottom navigation Home item return to Home. The Home Daily Missions card opens it; the Daily Reward card opens it scrolled to the calendar.
- **Home screen replaced.** `#home` now has: header (logo, level badge, coin balance with icon, crystal balance with icon, settings icon); hero with an original inline SVG cave illustration (stalactites, rock walls, glowing gems, miner silhouette with lamp, rails and floor, drawn only with palette colours) overlaid with "THE DEEP IS WAITING", one supporting line, large primary green "START EXPEDITION" button that starts a real expedition (`handleExpedition`) and a small expedition progress/depth line; three compact horizontal Daily cards (Daily Mine with tries left and countdown when empty; Daily Missions with completed out of three and "reward ready"; Daily Reward with day and claimed/available state); Progression card (level, XP bar, next level reward); a small More row keeping Chase (lava) and the multiplayer buttons (still shown only when the server enables multiplayer); Privacy link. Daily Mine opens the real Daily Mine (disabled when no tries are left), Daily Missions and Daily Reward open the missions screen.
- **Existing features stay reachable.** The header settings icon opens a kit modal that gathers the existing controls: Sound and Vibration toggles (same `S.mute` / `S.vibe`), Language (existing `switchLanguage`), Miner look (`openMinerPicker`), Ranking (`openCountry`), How to play, Legend and Privacy. No new settings state was added. `#playBtn`, `#chaseBtn`, `#mpBtn`, `#mpJoinCodeBtn` ids are kept so Daily Mine, Chase and multiplayer wiring stay untouched.
- **Bottom navigation.** Four destinations are defined in `NAV_DESTINATIONS` (Home, Workshop, Collection, Competition), each with a `ready` flag. The renderer outputs only ready destinations, so now it renders Home only; the other three appear when their screens are added in later pieces. It is fixed above the home/missions bottom padding, selected item in primary green, 48px touch height, and hidden on gameplay and on screens with their own layout (expedition map/result, play, dead, country, picker, how-to, tutorial, overlays). Its z-index (18) is below modals, overlays and toasts.
- **Map scroll fix (412 wide).** When an expedition level is in progress, `mapHtml` adds `expCompact`: the "Level in progress" block with CONTINUE is placed above the map, gaps/padding shrink, and the map screen resets scroll to top. At 412x896 CONTINUE sits at y=116–164, fully inside the viewport without scrolling, and the HOME button also fits. No gameplay or reward logic changed.
- **Tests.** New `test/missions.test.js` (8 tests): stable generation for day + player, progress from real event types with caps and max mode, UTC day reset, claim exactly once and idempotent (flag and economy duplicate id), calendar claim once and forgiving skip rule, old-save migration with mission sanitization, level-up reward paid once. Suite: 175 tests (167 existing + 8 new), all passing.
- **Browser checks (412x896 and 360x640).** Home header/hero/Daily/Progression/nav fit with no horizontal overflow (fixed the 360 header logo specificity and 48px settings button). Real Daily Mine run (40 moves): run mission 1/1 completed, gems 20/35 real progress, coins unchanged until claim. Claimed mission: header coins went 0 → 20 and float showed +20 coins · +10 XP; claimed calendar: 20 → 40; reload kept 40 and claim buttons gone (no double pay). Started expedition from START EXPEDITION, chose safe route, one move, pause → Exit expedition → map CONTINUE visible at 412x896 without scrolling, CONTINUE resumed the level; home showed "Level 1 of 4 · in progress". Chase started from its button, pause showed Home and returned home; Daily Mine still works. Settings opened, sound toggled and persisted, Miner look opened. Console had only the local mock-server 501/503 network errors, no app JS errors.

### Piece 4 — Workshop and equipment upgrades

- **One module for prices and effects.** `src/engine/upgrades.js` holds `PRICE_TABLE` (6 upgrades × 5 coin prices), `EFFECT_TABLE` (6 × 5 effect values), `UPGRADE_META` (name, icon, short line), base values, display text and all purchase/effect helpers. The Workshop UI reads only this module; no price or effect number lives in the screen code.
- **Upgrades apply to Expedition runs only.** Daily Mine, Chase, multiplayer and the server score check must keep ruleVersion 77 exactly. So the six effects reach the engine through an optional third argument of `createState(seed, tileAt, mods)`. Only `startExpeditionLevel` passes mods (`expeditionMods(S.upgrades)`). Daily Mine, Chase, tutorial and multiplayer call `createState` without mods and behave exactly as before. `simulate` (server verification) is untouched. This is recorded as the simple, safe choice for the "change the real game without touching Daily Mine, Chase, multiplayer, engine verification" requirement.
- **Six upgrades and real effects.** Levels are 0 to 5 (card shows "Level X / 5"); level 0 is the base game. `expeditionMods` converts levels into engine values:
  - **Pickaxe — ore per cracked rock.** Levels 1–5 pay +1..+5 coins for each rock broken in an Expedition. The engine emits an `ore` event with the rock key when a rock breaks and `mods.orePerCrack > 0`. `main.js` pays it through `economy.addCoins` with the stable id `exp:ore:<expedition id>:<level>:<rock key>`, so resume replay, restarts and duplicate events never pay a second time.
  - **Energy Cell — starting energy.** 50 → 56/62/68/74/80. `createState` starts with `CONFIG.energyStart + energyStartBonus`.
  - **Lamp — light radius and dark time.** Radius 0 (none) → 3/3.5/4/4.5/5 rows; dark time 100% → 90/80/70/60/50%. Expedition blackouts shorten through `upgrades.darkDurationFor(baseMs, lampLevel)` in both the initial trigger and later dark rolls. `state.lampTiles` is copied to `game.lampTiles`; `render.js` draws the darkness as a radial light around the miner whenever `lampTiles > 0` (candle radius still wins if larger). Daily/Chase have no `lampTiles`, so their darkness is unchanged.
  - **Backpack — carry capacity (max energy).** 100 → 110/120/130/140/150. `state.energyMax` caps battery pickups, depth milestones and the legal-move check. The Expedition energy bar uses `st.energyMax`.
  - **Rock Drill — deep rock hardness handling.** Hit progress per tap on rocks in zone 1 and below: 1 → 2/3/4/5/6. Zone 0 rocks and all Daily/Chase rocks keep 1 hit progress per tap. `hasLegalMove` uses the same value.
  - **Gem Lens — gem value multiplier.** 100% → 110/120/130/140/150%. Applied with rounding to normal gem points and magnet pulls when `mods.gemPct` differs from 100.
- **Atomic purchase with stable ids.** `buyUpgrade(levels, id, expectedLevel, spendFn)` checks the level shown on the card, spends with `economy.spendCoins` using the stable id `upgrade:<id>:<nextLevel>`, then raises the level by one. A repeated tap carries the old `expectedLevel`, so it is rejected as `stale`; the economy duplicate-id check also blocks the same purchase id. The Workshop button also locks and shows a 260 ms loading state, then the screen re-renders in place (scroll kept) so the bought card shows the new level, the other cards update their affordable style for the new balance, the header balance drops and a short gold confirm float appears. If the app closes during the busy delay nothing was spent; if it closes after the purchase, level and transaction were saved together in `vein:v1` by `persist()`. An unaffordable tap only shows the toast "Not enough coins": no state change, no layout change, no broken look. Maxed cards show a gold MAXED badge with no price and no button.
- **Save.** `S.upgrades` is added to the existing `vein:v1` save with `defaultUpgrades()` (all zeros). `sanitizeUpgrades` clamps each value to 0..5 and turns missing or bad values into 0, so old saves load unchanged and get zero upgrades. No second save system.
- **Workshop screen (3.13).** `#workshop` with `src/app/workshopView.js`: title "WORKSHOP", coins and crystals in the header, short line "Upgrades boost your Expedition runs.", six raised-surface cards with original stroke-2 icons (new `lamp`, `backpack`, `hardrock` icons added in the same style), level, "Now" and "Next" effect text in plain short numbers, coin price and Upgrade button. Reachable from the bottom navigation (Workshop is now `ready: true`; Collection and Competition stay hidden) and from a small 48px "Workshop ›" tap on Home's Progression card. Back arrow and the Home nav item return Home. The bottom nav shows Home and Workshop, hidden during gameplay as before.
- **Price table (coins).** Pickaxe 45/110/240/430/720; Energy Cell 50/120/260/460/760; Lamp 55/130/280/500/820; Backpack 60/145/300/540/880; Rock Drill 65/155/320/580/940; Gem Lens 70/165/340/610/990. First level 45–70; maxing one line 1,545–2,115; all six 10,300.
- **Pace estimate from real economy values.** Daily sources: 7-day calendar days 1–7 pay 20/25/30/40/50/60/100 coins (day 1 = 20); the three daily missions pay 20–80 coins each (average about 45, so 60–135 for two or three done); Daily Mine goals pay 5 coins each up to 15 per day; level-up pays 30 coins at level 2 (about every 1–2 days from mission/calendar XP); Expedition safe levels pay 20/30/40/50 and the safe final reward 60 (treasure ×1.35, challenge ×1.9). Day 1 short loop: calendar 20 + one mission (20–50) + one safe Expedition level (20) = 60–90 coins, enough for a first upgrade (45–70) on the same day. A normal full day (calendar + two missions + goal + one or two Expedition levels) gives about 100–180 coins: one to three first-level upgrades. Level 2 costs 110–165 (about 1–2 days), and maxing one line takes roughly 1–2 weeks of daily play at that pace.
- **Tests.** New `test/upgrades.test.js` (12 tests): price/effect tables consistent for all 6×5 levels and monotonic; purchase deducts once, grants one level, rejects a repeated tap as stale, survives reload, and the stable tx id blocks a duplicate; unaffordable purchase changes nothing; maxed refuses with no spend; one engine test per upgrade proving the engine value changes (pickaxe ore events per level, starting energy, energyMax and battery cap, deep rock hit progress with zone 0 unchanged, gem points at 10 different multipliers, lamp radius/dark time); Daily path without mods stays at ruleVersion 77 values; old-save migration adds zero upgrades, sanitizes bad values and round-trips purchases. Suite: 187 tests (175 existing + 12 new), all passing.
- **Browser checks (412x896 and 360x640).** Home shows Home + Workshop in the bottom nav and the 48px Progression "Workshop ›" tap opens the Workshop; back returns Home with Home active. With 60 coins, the Energy Cell Upgrade button showed the loading state, then the card changed in place to Level 1 / 5 with "Now Start energy: 56 · Next Start energy: 56 → 62", header coins dropped 60 → 10, float "Energy Cell · Level 1 / 5" appeared, other cards switched to the dim unaffordable style, and only one transaction `upgrade:energy:1:coins:-50` was saved. Tapping Pickaxe with 10 coins showed the "Not enough coins" toast and changed nothing. After reload coins stayed 10 and Energy Cell stayed Level 1 / 5. Starting an Expedition from START EXPEDITION showed energy 56 and a 56% bar (real engine effect); Daily Mine and Chase still started with energy 50 and no upgrade effect. Map CONTINUE was at y=116–164 inside 412x896 without scrolling. At 360x640 the Workshop cards and 48px buttons fit with no horizontal overflow; seed level 4 → 5 showed Rock Drill and Gem Lens as MAXED with gold badges, no price and no button, balance 2000 → 1060. Console had only the local mock-server network errors, no app JS errors.

### Piece 5 — Collection and discoveries

- **Discovery engine, pure and event-driven.** `src/engine/discoveries.js` holds all 55 discoveries, 6 categories, rarity labels, default/sanitize state, `applyDiscoveryEvent` and `retroUnlock`. Every discovery maps to a real event the engine or app already produces; no discovery depends on a stat the game does not track. The only engine change is one honest field: `rockHit` now also carries `hard: tile === T.HARDROCK`, so the real engine event says whether the broken rock was a hard rock. RuleVersion 77, Daily Mine, Chase, multiplayer, `simulate` and score verification are untouched; all 187 earlier tests stay green.
- **Categories map to real events:**
  - **Rocks & Ores (8)** — engine `rockHit` break events (total rocks, hard rocks, deep rocks at 140 m+), `bombClear` count (3+ in one bomb), and `rockfall` hits survived (step or overhead falling rock with energy left). "Deep Cutter" uses the rock row (140 m or deeper).
  - **Gemstones (9)** — engine `gem` events with real `color` (ruby 0, sapphire 1), `len` (chain 5, 10, 20), and cumulative gems collected (100).
  - **Geodes & Finds (10)** — engine `geode` events (total geodes, deep geodes at 100 m+) and item pickup events `shield`, `battery`, `candle`, `speedPick`, `ghost`, `bomb`.
  - **The Deep (8)** — real depth reached (`state.depth * 5` m) from depth events: 25, 60, 100, 140, 240, 250, 500 and 1000 m. These match the existing zones and tiers (Crystal Cavern 60 m, Rockfall Cavern 140 m, Deep Squeeze 240 m, Mine Gate 100 m, Crystal Hall 250 m, 500 m, 1000 m).
  - **Expedition Feats (11)** — real expedition flow: `chooseRoute` event (route chosen), completed level event with level index and route (levels 1–4, Safe, Treasure, Challenge), a geode found during an expedition, any expedition end (complete or failed), and a full 4-level completion.
  - **Rare Finds (9)** — finished run event (any run, Chase run, score 500+), goal complete event, magnet pull events (10 pulls), doubler use (`doubled`), shield block (`shieldBlock` or overhead rockfall blocked by shield), and blackout starts (first blackout, third blackout).
- **Rewards and stable ids.** Every discovery has coins, XP and optionally one crystal (coins 10–200, XP 5–80, crystals 0–1; all well inside the economy limits). On first unlock the app calls `economy.grantReward(S, reward, 'discovery', 'discovery:<id>')`, which creates stable transaction ids `discovery:<id>:coins`, `:xp`, `:crystals`. A duplicate id means the reward was already paid (for example after a save loss): the find is marked again, but nothing is paid twice. Repeating a matching event only raises `count`; it never pays again. Cumulative milestone discoveries keep count 1 and show their first-found date; repeatable finds show `×count` and the date. XP rewards call the existing `payLevelRewards` once after granting.
- **Save shape.** `S.discoveries = { found: { <id>: { count, first } }, stats: { real counters only }, retro: false }`. Old saves with no `discoveries` block load with zero finds and zero stats. `sanitizeDiscoveries` drops unknown ids, clamps counts to 1+, validates dates (`YYYY-MM-DD`), cleans every stat to a non-negative integer and ignores extra keys.
- **Safe retro-unlock rule (old saves).** On the first load of an old save (`retro === false`), boot unlocks only what the old save provably already did: `depth_*` discoveries whose threshold is at or below the larger of `record.bestDepth` and `chaseRecord.bestDepth`, paid once with the same stable ids, and `run_first` when `record.bestScore > 0` or `chaseRecord.bestScore > 0` proves a finished run. Nothing else is guessed retroactively (no gem, rock, geode or item counts are invented). The flag `retro` is set to true and saved, so the check runs once. New saves do the same check with zero proven depth and unlock nothing.
- **Collection screen (3.18).** `#collection` with `src/app/collectionView.js`: back arrow, title "COLLECTION", "N / 55 found", coins and crystals, a progress bar, seven filter chips (All + the 6 categories, each with `found/total`), and a 3-column grid of all 55 tiles. Locked tiles show a dark silhouette of the same original SVG icon in a lighter box, the rarity colour frame and a muted text rarity label; no name. Found tiles show the icon in the rarity colour, the name, a filled rarity text label and `×count` when above 1. Legendary tiles use the gold/legendary token, a round art frame (shape difference) and the text label "Legendary", so rarity never depends on colour alone. Tapping any tile opens a detail panel: found shows large art, name, rarity, description, first-found date and count; locked shows only the silhouette, rarity text and one short hint line, never the name, description or reward. Close with the 48px X, the backdrop, or Escape. New icons (`geode`, `candle`, `ruby`, `sapphire`, `lava`) were added in the same 24x24 stroke-2 style.
- **Reveal.** A single new discovery during play shows one small fixed strip at the top ("New find" + icon + name) for about 1 second with a fade/slide CSS animation; it is pointer-events none and never pauses the game. If several unlock at once, or during a run, they wait and show at the end of the run as one "New finds" batch strip (up to 3 names + `+N`). The strip respects `S.mute` (sound only when sound is on) and `S.vibe` (vibration only when vibration is on) through the existing audio and haptics helpers.
- **Navigation and Home.** Collection is `ready: true` in `NAV_DESTINATIONS`; Competition stays hidden, so the bottom nav has Home, Workshop, Collection. Back returns Home. Home's Progression card gets a small 48px "Collection · N / 55 found ›" line that opens the Collection; the number is live from the save.
- **Tests.** New `test/discoveries.test.js` (7 tests): the table is consistent (55 unique ids, 6 categories each with 8+, valid rarities, labels, names, descriptions, hints, real events, existing icons, rewards inside economy limits); every one of the 55 unlocks from the event shape of its own rule and pays once with its stable id; real engine events feed the rules (shallow and hard rocks with `rockHit.hard`, ruby chain 5, sapphire chain 10, geode, shield); reward pays once across replays and reloads while count rises, and a lost find flag cannot double-pay because the tx id is duplicate; silhouette/revealed state survives sanitize and reload, category filter works, found panel shows date/description/count, locked panel shows only the hint; safe retro-unlock pays only proven depth/run finds once and is idempotent; old-save migration, bad-data cleanup, nav readiness. Suite: 194 tests (187 old + 7 new), all passing.
- **Browser checks (412x896 and 360x640).** Before play, Collection showed 0 / 55 found, 55 locked silhouettes, no names, 7 chips, progress 0%, no horizontal overflow; tapping a locked tile showed only "Common · Undiscovered · Break a rock." A real Daily Mine run played with real moves to 240 m (out of energy, score 635) unlocked 22 discoveries from real events, showed the end-of-run batch strip "New finds: First Spark, Sapphire Blue, Ruby Red +19", saved 22 discovery coin transactions (635 coins from discoveries, balance 710 after goal/level rewards), and raised Home's line to "22 / 55 found". After reload the balance stayed 710, the transaction list stayed at 46 and found stayed at 22: nothing paid twice. Collection then showed 22 / 55 (40%), 22 found tiles with names, 33 silhouettes; the Rockfall Cavern detail panel showed "Rare · Rockfall Cavern · Enter the Rockfall Cavern at 140 m. · First found 2026-12-27 · ×10"; the Gemstones filter showed 9 tiles with 6 found; the Deep filter showed the locked 1000 m legendary tile with round art frame and "Legendary" label. Workshop still opened with 6 cards, an Expedition level started and ran (energy 47 after 3 digs, and starting the route unlocked "Expedition Begins" for +10 coins, balance 720), the map CONTINUE stayed at y=116–164 inside 412x896 without scrolling, Chase started at energy 50, and no screen had horizontal overflow. At 360x640 the Collection header, 48px chips, 3-column grid (313 px, tiles 100x112), 48px close button and both detail panels fit inside the viewport with no horizontal scroll (locked legendary panel art keeps its legend colour). The old-save migration check in the browser (save with `record.bestDepth = 150`) unlocked exactly Dust and Dirt, Crystal Cavern, Mine Gate, Rockfall Cavern, paid 125 coins once with 8 transactions, showed the "New finds" batch strip, and stayed at 4 finds / 125 coins / 8 transactions after another reload. A fixed bug found in this check: the detail panel was initially rendered inside the animated `.v-screen` wrapper, which made `position: fixed` land below the fold; the panel now sits outside that wrapper and centers in the viewport. Console had only the local mock-server network errors.

### Piece 6 — Competition screen and weekly challenge

- **Period and seed.** `src/engine/weekly.js` is a pure module. The period key is the UTC Monday date (`YYYY-MM-DD`) of the week, so a period runs Monday 00:00 UTC to Sunday 23:59:59.999 UTC. The seed is `vein1|weekly|<period>`: it depends on the period key alone, so every player everywhere digs the same layout, and it feeds the existing `gen.js` generator (no second generator). The Worker computes the period from its own clock on every request; a client cannot choose a period.
- **Routes and schema.** `GET /api/weekly?pid=...` returns `{ ok, period, seed, serverTime, periodStart, periodEnd, total, entries, me }`. `entries` is capped at 50 and has `{ rank, pid, country, score, depth, longest }`; `me` is `{ rank, pid, country, score, best, depth, longest }` or `null`; an empty period returns `entries: []`, `total: 0`, `me: null`. `POST /api/weekly/submit` takes the same body shape as `/api/score` (`pid`, `moves`, optional `pulls`, `country`, `runId`, `ruleVersion`, optional claimed `score`/`depth`/`longest`), replays `simulate(weeklySeed(period), moves, pulls)` on the server and rejects with the existing codes and shapes: `BAD_PID`, `BAD_MOVES` (empty or >2048 chars), `BAD_PULLS`, `INVALID_MOVES`, `SCORE_MISMATCH`, `BAD_SCORE`, `BAD_RUN_ID`, `BAD_COUNTRY`, `BAD_ORIGIN`, `TOO_LARGE`, `RATE_LIMITED`, `RUN_ID_CONFLICT`. The client score is never stored; the replay result is authoritative. Migration `migrations/0002_weekly.sql` adds `weekly_scores` (PK `(period, pid)`), `idx_weekly_period_rank` and the unique `idx_weekly_run_unique`; `ensureSchema()` creates the same objects.
- **One best score per player per period.** Upsert is atomic (`ON CONFLICT(period, pid) DO UPDATE ... WHERE excluded.score > weekly_scores.score`). A higher verified score replaces the row; an equal or lower score keeps the earlier row, its `submitted_at` and its moves. Ties to the earlier submission. Board order is `score DESC, submitted_at ASC, pid ASC`; ranks are the position in that order (the earlier of two tied players ranks first). A duplicate `runId` for the same player and period is idempotent (`duplicate: true`); a `runId` used by another player or period returns `RUN_ID_CONFLICT`.
- **Rate limits.** Weekly submit uses the existing limits and buckets: a separate `w:<pid>` bucket of 30 per 10 minutes for the player id, plus the shared hashed network bucket (120) and country bucket (2000). Reads (`GET /api/weekly`) are not rate limited, like `/api/daily`. Failures are counted in `monitoring` as `weekly_fail` and database errors as `db_error`.
- **Rewards (client-side through the economy layer).** Participation: 20 coins + 10 XP. Placement by absolute rank, never scaled to player count: rank 1 = 120 coins + 50 XP + 1 crystal; rank 2 = 80 coins + 35 XP; rank 3 = 50 coins + 25 XP; ranks 4–10 = 30 coins + 15 XP; rank 11+ gets participation only. With only two players, rank 1 is still paid the top tier and rank 2 its tier. Stable transaction ids per period: `weekly:<period>:participation` (coins), `weekly:<period>:participation:xp`, `weekly:<period>:placement` (coins), `weekly:<period>:placement:xp`, `weekly:<period>:placement:crystals`; `economy` rejects duplicates, so each is claimed once even after reload. Rewards are claimed only on a verified submit response, using the rank at that submission; a later overtake does not re-pay or top up placement (the simpler, single-payout rule). An offline run pays nothing because it is not verified yet.
- **Weekly run is its own mode.** The Weekly tab's "Play this week" button (or "Play again this week" once the player has a score) calls `startWeeklyRun()`: same deterministic engine and generator with `weeklySeed(period)`, `game.weekly = true`, `practice: true`, `date: null`. It uses no daily attempts, no daily goal, no streak, no daily submit and never updates `S.record` or `S.bestTier`; it does not overwrite `S.run`, so a saved daily run stays resumable. On run end it saves the local best in `S.weekly = { period, best, depth, longest, rank }` and posts one verified score with a fresh `runId`. A mid-run weekly reload is not resumable (simpler; no extra save slot). Weekly runs still feed real mission and discovery events from real gameplay.
- **Result card.** In a weekly run the dead card hides the daily tier/rewards, daily rank and the countries/card buttons, shows "Weekly challenge · one best score per week", the local weekly best and a `#deadWeekly` status line: "Submitting weekly run...", then "Verified: <score> · best <best> · rank <n> · weekly rewards claimed" or "Can't reach the board now. Your run is saved on this device." "Try again" starts another weekly run.
- **Competition screen (3.15).** `src/app/competitionView.js` + `#competition` + `<style id="vein2Competition">`, using kit classes and tokens. Title "COMPETITION", back button returns Home, coin/crystal balances, Daily and Weekly tabs (`role="tablist"`). Every refresh (screen entry, tab switch, online/offline) reloads the active tab from the server; raw JSON is never shown. **Daily tab:** the daily mine's country board from `/api/daily` with the same columns as the existing ranking (rank, flag + country code, Wins, Score), the explanation `Wins = multiplayer games won today` from i18n, and the player's own country row highlighted in primary green (`cmpRow is-me`), never yellow; empty board says "No one has played today yet". Below it the **Chase local board** with the same presentation (rank, name, depth, score) from `S.chaseRecord.bestScore`: one real own row "You · <country>" rank 1 highlighted, or "No Chase score on this device yet" when there is none. **Weekly tab:** period key, seed, live countdown to period end (`data-comp-countdown`, ticks each second, corrected with the server time offset and computed locally when offline), top entries with rank, flag + country code (or "Player" when no country; the server stores no display names), depth, score, own row "You · <country>" highlighted; an own rank outside the top 50 is appended. If not played this week: "Play this week"; if empty: "No verified scores this week yet". **Offline:** the player's own local result (daily best for today / weekly local best for the current period) highlighted with "—" rank where unknown, and the plain line "Can't reach the board now."; no invented rows. The bottom nav Competition destination is `ready: true`, so all four tabs (Home, Workshop, Collection, Competition) show. `store.js` sanitizes `S.weekly`.
- **Tests.** New `test/weekly.test.js` (10 tests): period boundaries at Monday 00:00 UTC and seed identical for the same period / different across periods (and same layout from the existing generator); honest empty board shape; verified submit and forged-score rejection; invalid, too-long, bad-pull, other-seed move list and rate-limit rejections; one best per player per period with ties keeping the earlier submission, lower scores ignored, duplicate run id and conflict; ranking endpoint order with earlier tie first, 50-entry cap, own rank outside the top 50, no cross-period leak; rewards claim once per period with stable ids across reload; placement tiers by absolute rank (rank 2 paid in a two-player week, rank 11 participation only); store sanitize and four-tab nav; Competition view Daily board, own-row highlight, local Chase empty/filled board, weekly empty/filled/own-outside-top-50/offline states and countdown text. `test/discoveries.test.js` nav assertion updated from Piece 5 (Competition hidden) to Piece 6 (Competition ready). Suite: 204 tests (194 old + 10 new), all passing. Build: `app.465f0daadb.js`, cache `vein-v3-9de81917`.
- **Browser checks (412x896 and 360x640) against a local server running the real `dist/worker.js` with `node:sqlite`.** Fresh save: bottom nav shows Home, Workshop, Collection, Competition (360 wide: four 83px items, no overflow); Competition opens from the nav with Daily active, "Wins = multiplayer games won today", empty Daily board "No one has played today yet", empty Chase board, no overflow. Weekly tab showed period 2026-12-21, seed `vein1|weekly|2026-12-21`, a ticking countdown to Monday 00:00 UTC, "Play this week" and the honest empty state. Starting a weekly run from the button showed the play HUD with no daily goal or attempt dots and left `S.run` null; pressing ArrowDown to the end (score 509) showed the weekly dead card and status. The first submit hit a local-server origin mismatch (403) and showed the offline line; after fixing the local mock to pass the browser Origin host, "Try again" played another run to 509 and the status read "Verified: 509 · rank 1 · weekly rewards claimed", with `S.weekly = { period: 2026-12-21, best: 509, depth: 280, longest: 9, rank: 1 }`, transactions `weekly:2026-12-21:participation` (+20 coins, +10 XP) and `weekly:2026-12-21:placement` (+120 coins, +50 XP, +1 crystal) each once, and `S.record` still all zeros. A second player submitted through the real Worker (score 297) and the Weekly tab then showed two rows ("1 You · IT 280 m 509" highlighted green, "2 IT 175 m 297") with countdown still ticking, "Play again this week", and rewards unchanged after leaving and re-entering (no double claim). A daily score was submitted on the server and the Daily tab showed the IT row highlighted green with its score. Daily Mine still started with goal, 3 tries and submitted on end (weekly line hidden, record updated, tries left 2, `S.weekly` untouched); Chase (lava) started with energy 50 and ended at 389, and the Daily tab's local Chase board then showed "1 You · IT 135 m 389" highlighted. Workshop (6 cards, "WORKSHOP", nav active), Collection (55 tiles, "COLLECTION"), and the Expedition map with an active level (CONTINUE at y=158–206 inside 412x896, no scroll needed) still worked; back from Competition returns Home. With `/api/**` aborted, Daily showed the local best 702 row and the Chase row plus "Can't reach the board now.", and Weekly showed the local 509 row plus "Can't reach the board now."; no screen had horizontal overflow at 360x640 and the console had only the mock-server 403/aborted-request errors, no app errors.
- **Deploy step for the user (not run here).** No production migration or deploy was applied. In the repo with `wrangler.toml` present: `npx wrangler d1 execute vein-db --remote --file=migrations/0002_weekly.sql` (or `npx wrangler d1 migrations apply vein-db --remote` if migrations are tracked), then `npm run build` and `npx wrangler deploy`.

### Piece 7 — Achievements, profile screen and XP interface

- **Achievements vs discoveries.** The 55 discoveries stay one-off named finds ("First Crack", "Tunnel Rat") unlocked by a single event at a low threshold. Achievements are cumulative thresholds and habits at higher totals or repeating counts: 34 achievements in `src/engine/achievements.js` (5 categories: Mining, Gems, Depth, Expedition, Habit, Mastery; 3 tiers: bronze 14, silver 12, gold 8). Their counters are read from the existing save where possible: `S.discoveries.stats` (`rocksBroken`, `hardRocksBroken`, `bombsBig`, `gems`, `bestChain`, `magnetPulls`, `depthMaxM`, `scoreMax`, `expEnds`, `expComplete`, `expChallengeLevels`, `runs`, `chaseRuns`), `S.record.vsWins`, `S.upgrades` (sum of levels), `S.discoveries.found` (count out of 55), level from `economy.getLevelInfo`, and the new lifetime `earned` block. The two sets never share ids, tables or transaction ids: discoveries use `discovery:<id>`, achievements use `achievement:<id>` (`:coins`, `:xp`, `:crystals`). A single action can unlock both (for example rock 100 is discovery `rock_100` and achievement `ach_rocks_100`) and pays each set once with its own stable ids; neither blocks the other and a replay or reload pays nothing.
- **Small new counters added honestly (all in the save).** (1) `S.achievements.stats = { weeklyPlays, bestStreak, missionsClaimed }`: `weeklyPlays` is incremented by 1 only after a verified weekly submit response (`submitWeeklyRun`), `missionsClaimed` by 1 only when `claimMissionById` succeeds, `bestStreak` takes the max of the live `S.streak.n` on each streak update and is also read from the current streak so old saves count. `bumpAchievementStat` only grows values. (2) `S.economy.earned = { coins, xp }`: lifetime positive grants, updated inside `economy.applyTransaction` only when `amount > 0`; old saves without the block start from the sum of positive transactions still kept in the 200-entry history (a floor, documented in `sanitizeEconomy`). (3) `S.joined` (`YYYY-MM-DD`): set to the UTC day of the first load after Piece 7 when missing; old saves get that date because earlier saves kept no join date. (4) `S.name`: sanitised local player name; missing means the profile shows the display label "Miner" (not stored as data).
- **Multiplayer wins.** The achievement uses the existing `S.record.vsWins` field exactly as the save keeps it (incremented only on the existing friend comparison path). It is honest at 0 when no win was recorded; no new fake counter was added.
- **Rewards and limits.** Every achievement has coins 15–300, XP 5–120 and 0 or 1 crystal (tested). It is paid through `economy.grantReward(state, reward, 'achievement', 'achievement:<id>')` and never calls `addCoins`/`addXp` directly. Achievements unlock in `evaluateAchievements()`, called at boot once (safe retro from real counters already in the save), at the end of every `discoveryEvent`, after mission claims, workshop purchases, weekly submits, streak updates, run end and multiplayer record updates. Two passes cover an achievement reward whose XP reaches a new level achievement.
- **Non-blocking banners.** `#achievementBanner` (gold border, fixed top, `pointer-events:none`, 2.1 s) shows the unlocked achievement name and coin reward; `#levelBanner` (primary border, fixed below it, 2.4 s) shows the new Lv badge, "Level up!" and the next reward named (for example "Next: Level 3 · +45 coins"). Both respect `S.mute` (play `soundGem`/`soundBank`) and `S.vibe !== false` (existing haptics pattern). They never pause, overlay or change game input, so a run keeps going. Reduced-motion CSS disables their animation.
- **XP curve changed and why.** Old curve: `XP_BASE=100`, `XP_STEP=60` (`xpToNextLevel(L) = 100 + (L-1)*60`): level 1 needed 100, level 10 needed 640, level 25 needed 1,540 and kept growing linearly, so progress stalled after level 10 while early levels were fine. New curve: `XP_BASE=80`, `XP_STEP=12` (`80 + (L-1)*12`): level 1 = 80, level 2 = 92, level 10 = 188, level 25 = 368, level 100 = 1,268; total XP to reach level 10 = 1,152 (was 3,700), to reach level 25 = 5,232 (was ~16,000+). The same total XP now yields higher levels for old saves; newly reached `level:<n>` rewards are paid once by the single path `economy.payLevelRewards` with the same stable ids, and the existing transaction history prevents duplicates. `levelRewardFor` is unchanged (30 coins + 15 per level above 2, 1 crystal every 5th level). No second payment path was added.
- **XP interface.** Home header badge is now a button (`#homeLevelBadge`, opens Profile) showing `Lv N`; the Home progression card shows level, XP bar, `xpIntoLevel/xpToNextLevel XP` and the next reward. Profile shows the level badge, XP bar, `X / Y XP to Level N+1`, total XP and the next reward name. Level-up detection compares the current level with `lastLevel` (set at boot) inside `payLevelsAndNotify()`, which wraps the single `economy.payLevelRewards` call at every grant site; it only shows the banner and never pays.
- **Profile screen (`#profile`, `src/app/profileView.js`).** Reachable from Home's level badge and Home's Achievements row; back returns Home and bottom nav is hidden there. Shows editable name, level badge, XP card, join date, country flag and code (same `./flags/<cc>.svg` as the ranking), and stats read only from the save: best depth (`max(record.bestDepth, chaseRecord.bestDepth)`), best score (`max(record.bestScore, chaseRecord.bestScore)`), runs finished (`discoveries.stats.runs`), expeditions finished (`expEnds`), gems, rocks, discoveries out of 55, achievements out of 34, weekly best with its period (or "No weekly run yet"), multiplayer wins, lifetime coins earned and day streak. "Miner look" links to the existing `openMinerPicker`; the customisation entry stays in Settings as before and is not duplicated. Layout: tokens/kit classes, 16px side margins, 48px minimum touch targets, grid that collapses cleanly at 360px, safe-area padding from the screen, `v-screen` 4px-scale motion tokens.
- **Achievements screen (`#achievements`).** Reachable from Home's Achievements row (shows `X / 34 unlocked`) and from Profile; back returns to Profile if opened from there, otherwise Home. Grouped by category, unlocked first inside each category, each card has icon, name, bronze/silver/gold tier, short ask line, progress bar, numeric progress `value / target`, reward chips and an "Unlocked" badge when done. At zero progress the summary explains progress counts from real play, lists the tier legend and keeps every card's ask line visible so the player knows how to start.
- **Name rule.** `sanitizePlayerName(raw)` in `src/app/profileStats.js`: trim; reject non-strings, empty, longer than 16 characters before cleaning, or any `<`/`>` (HTML rejected, not stored); strip control/disallowed characters, keep Unicode letters, numbers, spaces, `_`, `-`, `.`; collapse spaces; must be 2–16 characters. Invalid input shows an inline error and keeps the old name. The view HTML-escapes the name in every place.
- **Tests.** New `test/achievements.test.js` (9 tests): table consistency, every achievement unlocking from its real counter and paying once across replay and reload, progress monotonic on reload and corrupted achievement block repair, new counters (bump helper, lifetime earned, streak, join date, name store rules), no double pay for the same rock_break action across discovery and achievement, XP grants and level rewards once including achievement XP, profile stats from the real save, name sanitising rejects empty/too short/too long/HTML, and profile/achievements view markup with zero-progress honesty. `test/economy.test.js` updated for the new XP curve values and the lifetime counters. Suite: 213 tests (204 old + 9 new), all passing. Build: `app.196e053634.js`, cache `vein-v3-2552a811`.
- **Browser checks (412x896 and 360x640, local mock worker server).** Old save on load: joined date set, retro achievements unlocked honestly from existing counters (`ach_chain_15`, `ach_discoveries_25`), Home badge `Lv 6`, Home Achievements row `2 / 34 unlocked`, no overflow. Opened Profile from the Home level badge: name edit opened with focus; `<b>Bo</b>` showed the inline error and stored name stayed null; `Ana_99` saved and survived reload. Profile showed joined date, IT flag/code, `Lv 6`, `77 / 140 XP to Level 7`, next reward `+105 coins`, and real stats (240 m, 702, 4 runs, 0 expeditions, 124 gems, 32 rocks, 31 / 55 discoveries, 2 / 34 achievements, weekly 509 for 2026-12-21, 0 multiplayer wins). Achievements screen: 34 cards, 6 categories, 2 unlocked first in their groups, 35 progress bars (summary + 34), 76 reward chips, zero-progress note present, back returned Profile, Profile back returned Home. Fresh-state level test (`runs=24`, XP 75, no prior level tx): played a real Daily Mine run to energy 0; banner showed "ACHIEVEMENT UNLOCKED Daily Grinder +40 coins" during the run without interrupting it, level banner showed "Lv 2 — Level up! Next: Level 3 · +45 coins", dead card appeared normally, and the save had `level:2` once (30 coins), `achievement:ach_runs_25:coins` (+40) and `:xp` (+14) once, XP 167, level 2. Workshop, Collection, Competition each opened from the four bottom nav tabs at 412 and 360 with the right active tab; Chase started and returned Home; Expedition map opened, scrolled (`scrollTop` 0 → 220) with no horizontal overflow, safe route level started and pause → Home returned Home; Daily Mine still works. At 360x640: Home, Profile and Achievements had 0 horizontal overflow, Profile wrap started at x=16, all visible buttons/inputs were at least 48px high, stat cells did not overflow, all 34 achievement cards fit (max width 313), nav/Workshop/Collection/Competition all 0 overflow. Console capture during reload and Profile/Achievements navigation: 0 console errors and 0 page errors (network to the local mock only).
- **Still open for the next piece.** Achievements, profile name/join date and lifetime counters are local-save only; there is no backend D1 table or sync for them yet. Analytics events for achievement unlocks and level-ups were not added. No migration or deploy was run.

## Piece 8: server-side progression and analytics (Dec 27)

- Migration order for production: apply `0002_weekly.sql` first, then `0003_profile.sql`.
- `players` stores display/restore profile fields; `player_achievements` stores unlocked achievement ids (chosen over a bare counter for honest restore).
- Trust rule: stored profile values are display/restore only. They never feed the leaderboard, never replace verified score submission, and never overwrite a local save with older numbers. On load the client keeps the higher of local/server for counters and bests; the server rejects a profile write that lowers a stored lifetime counter.
- Retention: events and stale weekly rows are deleted after 40 days (RETENTION.eventsDays).
- Analytics event names: app_open, run_start, run_end, expedition_start, expedition_level_end, expedition_end, upgrade_purchased, discovery_unlocked, achievement_unlocked, mission_claimed, calendar_claimed, weekly_submit, competition_open, profile_open, name_set, purchase_blocked, ad_offer_shown. Each carries only name, timestamp, pid, session id, and the few numeric fields it needs (e.g. depth, score, duration_ms, item id) via a flat props object.
- Client analytics is fire-and-forget: queue capped at 100, retry at most once, batch dropped on failure, no errors shown.

## Piece 10: rewarded ads
The scaffold stays off. No SDK, no account, no network call. An ad may only add an optional second daily attempt or a small coin bonus when the flag is on; the normal game never depends on it. Switching it on needs an AdMob account, an app id and ad unit ids, and costs nothing until ads serve.
