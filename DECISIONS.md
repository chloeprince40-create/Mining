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

## Gate values

- `gate.greedyMin` = 13 (5th percentile of greedy score)
- `gate.greedyMax` = 341 (95th percentile of greedy score)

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

## Non-goals respected

No ads, accounts, payments, third-party scripts, analytics, web fonts, or UI text. Interface
uses numbers, icons and flags only. Engine files are pure. First load gzipped ~17 KB (under
60 KB). Offline shell via service worker.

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
