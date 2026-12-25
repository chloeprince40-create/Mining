# VEIN Simulation Report

## Cohort rules
- Cohort 1: exactly 200 players, stored as deterministic profiles.
- Each later round keeps all previous players and adds 50 new ones (round 2 = 250, round 3 = 300, round 4 = 350, round 5 = 400).
- Profiles vary age (12-65), country, language (en/es/pt/fr), gaming habit (casual/regular/hardcore), patience (low/med/high), phone class (low/mid/high), and source (friend/store/tiktok/reddit/ranking/none).
- Skill 0-4 (first-timer to expert) is derived from habit, source, age and patience.
- Every player uses the real engine in src/engine with seeded daily mines. No Math.random in the engine; all choices use deterministic hashes.
- Day 1: up to 3 runs. Days 2-4: 1-3 runs based on habit and patience.
- A run ends on energy drain, no legal move, or a player giving up. A player who quits a day does not return unless a recorded reason exists (friend invite, ranking change, deep milestone).
- Retention is harsh: satisfaction threshold 5; many first sessions fail it.

## Simulator location
- tools/sim/cohort.js, tools/sim/policy.js, tools/sim/sim.js
- Results: tools/sim/results_round1.json ... results_round5.json

## Per-round return rates
| Round | Players | Day 1 | Day 2 | Day 3 | Day 4 |
|---|---:|---:|---:|---:|---:|
| 1 | 200 | 100.0% | 59.0% | 44.0% | 43.0% |
| 2 | 250 | 100.0% | 60.8% | 52.8% | 51.2% |
| 3 | 300 | 100.0% | 64.0% | 56.0% | 54.7% |
| 4 | 350 | 100.0% | 70.0% | 61.4% | 60.9% |
| 5 | 400 | 100.0% | 72.0% | 63.7% | 62.7% |

## Round 1 quit reason groups (day 1)
- small screen strain: 30
- lost interest: 27
- too long for a session: 21
- too complex: 13
- (plus other reasons in results_round1.json)

## Changes kept
- ruleVersion 46 -> 50 over rounds 2-5.
- energyStart 80 -> 40 (shorter, clearer sessions).
- batteryGain 30 -> 40 (better reward feel).
- depth milestone bonus 25 -> 60, with +4 energy per milestone (stronger progress reward).
- DECISIONS.md updated per round.

## Reverted
- None. Every round improved day-2 and day-4 return rates over the previous round.

## Best round
- Round 5: Day 1 100.0%, Day 4 62.7%.

## Remaining issues (not converted in this pass)
- Small screen strain is driven by phone class and UI density; engine tuning cannot fully fix it.
- "too complex" and "lost interest" remain for some profiles; clarity and onboarding work remains.
EOF
echo done