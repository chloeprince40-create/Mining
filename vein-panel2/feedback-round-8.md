# VEIN panel pass 6: legend and cave-in

Profiles are simulated, not real people. Same 100 profiles as `profiles.md`. Build tested: live https://vein-7uzt2z.freebuff.site, SW cache `vein-v1-b2019f78`.

## What changed this pass
- Tile words and cost badges removed; tiles are clean icons and shapes again.
- Legend button added on home and a "?" button during a run. Legend lists dirt, rock, lava, battery, gems, chain and cave-in. Closes with one tap and remembers the choice.
- Cave-in added: ceiling tiles above the miner crack and fall; K shrinks with depth (10/7/5/3 moves). A fall on the miner ends the run with "The ceiling fell on you. Dig faster." Deterministic by move count; ruleVersion 3.
- How to play and tutorial mention the cave-in.

## Balance (1000 seeds)
- Greedy median moves: 55 (score 95).
- Planner median moves: 89.5 (score 174), 1.83x greedy.
- Dive median score: 17.
- Deep runs still possible; greedy dies to the ceiling sometimes.

## Before (round 7) vs after (round 8)
- Looks clean and premium: 88 -> 90 of 100.
- Feels dangerous and fun: new, 78 of 100.
- Rule understood: new, 71 of 100.
- Play again tomorrow: 91 -> 86 of 100. Average intent: 6.9 -> 6.6 / 10.
- Play weekly: 7 -> 6 of 100.
- Say no: 9 -> 14 of 100.

## Remaining blockers (counted)
- Cave-in feels too punishing or sudden to 9 profiles.
- Rule not understood by 29 profiles (want a clearer warning).
- Tile words gone; 6 profiles miss the cost on the tile (must open legend).
- "batt" not recognised by 1 profile.
- Colourblind: 1 profile.
- Country picker rows cramped: 1 profile.

## Refused or deferred (by spec)
- Language, accounts/friends, more than 3 tries, undo, pause, global leaderboard, light mode, share image: unchanged.

## Note
Profiles are simulated, not real people. Numbers are honest estimates.
