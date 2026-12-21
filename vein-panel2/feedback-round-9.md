# VEIN panel pass 7: cave-in tunnel and death card

Profiles are simulated, not real people. Same 100 profiles as `profiles.md`. Build tested: live https://vein-7uzt2z.freebuff.site, SW cache `vein-v1-50fcb12f`.

## What changed this pass
- Death card now states the reason: "The ceiling fell on you. Dig faster." or "Out of energy." Big number reads "Score N". Try again shows when tries remain (including Practice).
- Cave-in now cracks a 3-tile band above the miner (left, centre, right), not one tile. Cracks look like breaking rock with dust and pebbles, clearer as they get closer. First crack shows a toast: "The ceiling is cracking. Keep moving."
- Cave-in stays deterministic by move count. ruleVersion 4. K by depth: 18 / 14 / 10 / 7 moves.
- Home summary line removed; Legend button kept. Home fits without scroll at 390/360/320.
- Energy can reach 0 before the run ends, matching "at 0 energy the run ends".
- Verified in cloud browser: cave-in death card and energy death card captured.

## Balance (1000 seeds)
- Greedy median moves: 55 (score 95).
- Planner median moves: 56 (score 123), 1.29x greedy.
- Dive median score: 17.
- Deep straight-down runs remain possible (dive never dies to cave-in).

## Before (round 8) vs after (round 9)
- Looks clean and premium: 90 -> 91 of 100.
- Feels dangerous and fun: 78 -> 82 of 100.
- Rule understood: 71 -> 76 of 100.
- Play again tomorrow: 86 -> 84 of 100. Average intent: 6.6 -> 6.5 / 10.
- Play weekly: 6 -> 6 of 100.
- Say no: 14 -> 15 of 100.

## Remaining blockers (counted)
- Cave-in still feels sudden to 7 profiles.
- Rule not understood by 24 profiles.
- Tile costs must be learned from Legend; 5 profiles miss them.
- Colourblind: 1 profile.
- Country picker rows cramped: 1 profile.

## Refused or deferred (by spec)
- Language, accounts/friends, more than 3 tries, undo, pause, global leaderboard, light mode, share image: unchanged.

## Note
Profiles are simulated, not real people. Numbers are honest estimates.
