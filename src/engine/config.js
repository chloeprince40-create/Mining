export const CONFIG = {
  ruleVersion: 44,
  speedPickMoves: 32,
  ghostMoves: 12,
  cols: 7,
  startCol: 3,
  chunkRows: 16,
  energyStart: 80,
  energyMax: 100,
  batteryGain: 30,
  // One simple economy: dirt, gems and batteries cost 1; each rock hit costs 2
  // (rocks take 2-4 hits depending on the rock); falling rock costs 5 and breaks the chain.
  cost: { empty: 1, dirt: 1, gem: 1, battery: 1, rock: 2, rockfall: 5, candle: 1 },
  mult: [[1, 1], [5, 2], [10, 3]],
  veinsPerChunk: [3, 5],
  veinLen: [6, 14],
  veinWide: 0.3,
  veinGem: 0.8,
  scatterGem: 0.15,
  rock: { base: 0.12, perRow: 0.002, max: 0.25 },
  rockfall: { startRow: 8, base: 0.02, perRow: 0.001, max: 0.08 },
  batteriesPerChunk: 1,
  safeRows: 3,
  metersPerRow: 5,
  maxAttempts: 3,
  shrinkK: 5,
  minPlayers: 5,
  launchDate: '2026-12-20',
  zones: [
    { name: 'Packed Dirt', fromRow: 0 },
    { name: 'Crystal Cavern', fromRow: 12 },
    { name: 'Rockfall Cavern', fromRow: 28 },
    { name: 'Deep Squeeze', fromRow: 48 },
  ],
  twists: ['gem rush', 'rockfall rising', 'rock storm', 'power hour'],
  gate: { greedyMin: 250, greedyMax: 4000 },
  // v22: mini-goals give players short-term objectives per mine
  goals: { maxPerRun: 3, requiredForNextMine: 1 },
  // geode treasure tile: rare bonus reward (1% per row deepened)
  geodeChance: 0.01,
  // light candle: rare light item
  candleChance: 0.006,
  // dark mode trigger thresholds
  darkFirstDepthM: 60,
  darkSpreadM: 120,
  darkMinMs: 5000,
  darkMaxMs: 120000,
  candleLightMs: 12000,
};
