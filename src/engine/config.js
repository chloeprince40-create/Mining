export const CONFIG = {
  ruleVersion: 77,
  ads: { enabled: false, provider: null, slots: {} },
  chase: { lavaStartOffset: 5, lavaBaseIntervalMs: 1500, speedupEveryRows: 20, speedupFactor: 0.1, pushBackRows: 2, freezeMs: 3000, graceMs: 3000, maxGap: 6 },
  // Weekly event goals (meters). Event mine is deterministic from the ISO week.
  eventGoalM: 300,
  events: [
    { name: 'Crystal Rush', mood: '#4fd1c5', rule: 'Gems score double this week.' },
    { name: 'Rockfall Rising', mood: '#ff6b5b', rule: 'Falling rocks fall faster.' },
    { name: 'Deep Dive', mood: '#5ee39a', rule: 'Batteries restore +25 energy.' },
    { name: 'Golden Vein', mood: '#f5c518', rule: 'Geodes pay +100 points.' },
  ],
  // Depth tiers: named goals every run aims for. Reaching one is a win moment.
  tiers: [
    { m: 100, name: 'Mine Gate', skin: 'ruby' },
    { m: 250, name: 'Crystal Hall', skin: 'sapphire' },
    { m: 500, name: 'Deep Squeeze', skin: 'emerald' },
    { m: 1000, name: 'The Bottom', skin: 'gold' },
  ],
  speedPickMoves: 32,
  ghostMoves: 12,
  cols: 7,
  startCol: 3,
  chunkRows: 16,
  energyStart: 50,
  energyMax: 100,
  batteryGain: 50,
  // One simple economy: dirt, gems and batteries cost 1; each rock hit costs 2
  // (rocks take 2-4 hits depending on the rock); falling rock costs 5 and breaks the chain.
  cost: { empty: 1, dirt: 1, gem: 1, battery: 1, rock: 2, rockfall: 5, candle: 1 },
  mult: [[1, 1], [5, 2], [10, 3]],
  veinsPerChunk: [3, 5],
  veinLen: [6, 14],
  veinWide: 0.3,
  veinGem: 0.85,
  scatterGem: 0.18,
  rock: { base: 0.22, perRow: 0.007, max: 0.8 },
  rockfall: { startRow: 12, base: 0.08, perRow: 0.006, max: 0.5 },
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
  darkFirstDepthM: 80,
  darkSpreadM: 120,
  darkMinMs: 4000,
  darkMaxMs: 45000,
  candleLightMs: 12000,
};
