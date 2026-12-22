# VEIN core gameplay diagnosis

## What the game is today

VEIN is a one-thumb digger on a 7-column grid. Each run: choose left, right, or down. Tiles cost energy. Matching gems build a chain with a multiplier. Lava breaks the chain and costs 5 energy. Batteries restore energy. Rocks take 2-4 hits. The run ends when energy reaches 0. There are 3 tries per day, a country ranking, mini-goals, geodes, and a daily twist.

## Numbers from the engine and bots

Source: `tools/bot.js`, `tools/balance.js`, `src/engine/*`. Sample: 100 balance seeds (`vein1|bal|0..99`).

- Greedy bot (1-ply heuristic that chases matching gems) median: 50 moves, score 3770, depth 250m.
- Dive bot (always down) median: 32 moves, score 160, depth 160m.
- Planner bot (7-move lookahead) on 5 seeds: scores 81, 5644, 3620, 3621, 3795. It is not consistently better than greedy. In one seed it scored 81 against greedy 3329.
- Legal moves per turn: average 2.93 of 3. 4,610 of 4,976 sampled moves (93%) had all 3 moves legal.
- Every greedy run in the 100-seed sample ended by energy (100/100). None ended by blockage.
- Baseline panel: 200 simulated players, average fun 4.61/10, 87/200 (43.5%) would not play tomorrow. 93/200 are hard to please.

## Why it is boring

1. **Too few real decisions.** Most moves have 3 legal options, but the choice is usually "which adjacent tile." There is no build, no loadout, no route commitment that lasts. The grid is narrow (7 columns), so left and right are short detours. The player is mostly following a gem vein downward.

2. **Skill does not clearly matter.** The greedy bot (simple 1-ply) scores far more than the dive bot (160 vs 3770), so reading the board helps. But the 7-move planner does not reliably beat greedy. A player who thinks hard gets an inconsistent return. The skill ceiling is low and noisy.

3. **Low agency, high punishment.** Energy is the only resource. One bad lava tile costs 5 energy and breaks a chain. Rocks take 2-4 hits and can trap the player. Deaths feel like resource starvation, not a chosen risk. There is no way to recover except find a battery.

4. **No reason to return beyond the daily board.** The daily mine is shared, which is good for competition. But the core action is the same every day. The twist changes lava or gem rates, but the player still digs left/right/down. There are no unlocks, no progression, no new verbs.

5. **Feedback is consistent.** Baseline panel top pain points: low score (20), lava surprise (18), tutorial length (17), rock hits (16), energy drain (15). Players stop around move 8, when they cannot see below, or when the game asks for a refresh.

## What is not the problem

- The game is free, one-thumb, no ads, no accounts. Keep that.
- The daily shared mine and country ranking give a social hook.
- The art and layout are acceptable after the front-end pass. This is not a UI problem.

## Summary

The boredom is in the verb: dig, dig, dig. The player makes many small moves but few meaningful choices. Energy is the only tension, and it punishes without offering a counter-play. A redesign should add a second verb or a real trade-off, not more tiles or colors.
EOF
echo done