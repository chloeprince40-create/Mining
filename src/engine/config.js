export const CONFIG = {
  ruleVersion: 22,
  cols: 7,
  startCol: 3,
  chunkRows: 16,
  energyStart: 50,
  energyMax: 60,
  batteryGain: 15,
  // One simple economy: dirt, gems and batteries cost 1; each rock hit costs 2
  // (rocks take 2-4 hits depending on the rock); lava costs 5 and breaks the chain.
  cost: { empty: 1, dirt: 1, gem: 1, battery: 1, rock: 2, lava: 5 },
  mult: [[1, 1], [5, 2], [10, 3]],
  veinsPerChunk: [3, 5],
  veinLen: [6, 14],
  veinWide: 0.3,
  veinGem: 0.8,
  scatterGem: 0.15,
  rock: { base: 0.12, perRow: 0.002, max: 0.25 },
  lava: { startRow: 8, base: 0.02, perRow: 0.001, max: 0.08 },
  batteriesPerChunk: 1,
  safeRows: 3,
  metersPerRow: 5,
  maxAttempts: 3,
  shrinkK: 5,
  minPlayers: 5,
  launchDate: '2026-12-20',
  // Kept only so old clients / tests reading these fields do not crash.
  // The daily rules no longer emit random events, boosts or cave-ins.
  zones: [{ name: 'Shallow', fromRow: 0 }],
  gate: { greedyMin: 250, greedyMax: 4000 },
  // v22: mini-goals give players short-term objectives per mine
  goals: { maxPerRun: 3, requiredForNextMine: 1 },
  // geode treasure tile: rare bonus reward (1% per row deepened)
  geodeChance: 0.01,
};
