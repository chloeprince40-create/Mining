# VEIN balance report

Seeds: 1000 (`vein1|bal|0` .. `vein1|bal|999`)
ruleVersion: 4

## Constants
```json
{
  "energyStart": 35,
  "energyMax": 80,
  "batteryGain": 20,
  "batteriesPerChunk": 3,
  "veinGem": 0.5,
  "scatterGem": 0.03,
  "rock": {
    "base": 0.1,
    "perRow": 0.001,
    "max": 0.2
  },
  "lava": {
    "startRow": 10,
    "base": 0.015,
    "perRow": 0.0005,
    "max": 0.05
  },
  "cost": {
    "empty": 1,
    "dirt": 1,
    "gem": 1,
    "battery": 1,
    "rock": 3,
    "lava": 5
  },
  "mult": [
    [
      1,
      1
    ],
    [
      5,
      2
    ],
    [
      10,
      3
    ]
  ]
}
```

## Medians

| Metric | Value |
|---|---|
| Greedy median moves | 55 |
| Planner median moves | 56 |
| Greedy median score | 95 |
| Planner median score | 123 |
| Dive median score | 17 |

## Criteria

| Criterion | Result | Detail |
|---|---|---|
| Planner median score >= 2.0x greedy median score | FAIL | 123 vs 95 (1.29x) |
| Greedy median moves 55-85 | PASS | 55 |
| Planner median moves 90-140 | FAIL | 56 |
| >=95% of planner scores within 0.6x-1.6x of median | FAIL | 23.8% |
| Dive bot score < 25% of planner median | PASS | 17 = 13.8% |
| No seed makes lava unavoidable | PASS | 0 seeds blocked |
| No planner run ends before move 30 | FAIL | 27 early ends |

**All criteria pass: no**

## Gate

- `gate.greedyMin` = 14 (5th percentile of greedy score)
- `gate.greedyMax` = 417 (95th percentile of greedy score)
