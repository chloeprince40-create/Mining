// Pure helpers for chase-mode lava. No DOM, no state.
// Rows increase downward; lava lives below the miner and rises (row decreases).

export const CHASE_DEFAULTS = {
  lavaStartOffset: 4,
  lavaBaseIntervalMs: 1500,
  speedupEveryRows: 20,
  speedupFactor: 0.1,
  pushBackRows: 2,
  freezeMs: 3000,
  graceMs: 3000,
};

// Lava comes from the top of the mine and follows the miner downward.
// So it starts above the miner.
export function lavaStartRow(minerRow, offset) {
  offset = Number.isFinite(offset) ? offset : CHASE_DEFAULTS.lavaStartOffset;
  return (Number(minerRow) || 0) - offset;
}

export function lavaStepDown(lavaRow, rows) {
  rows = Number.isFinite(rows) ? rows : 1;
  return (Number(lavaRow) || 0) + rows;
}
export const stepLavaDown = lavaStepDown;
export const advanceLava = lavaStepDown;
export const lavaAdvanceDown = lavaStepDown;

// Interval shrinks by speedupFactor every speedupEveryRows dug.
export function lavaIntervalMs(baseMs, rowsDug, speedupEvery, speedupFactor) {
  baseMs = Number.isFinite(baseMs) ? baseMs : CHASE_DEFAULTS.lavaBaseIntervalMs;
  speedupEvery = Number.isFinite(speedupEvery) ? speedupEvery : CHASE_DEFAULTS.speedupEveryRows;
  speedupFactor = Number.isFinite(speedupFactor) ? speedupFactor : CHASE_DEFAULTS.speedupFactor;
  const steps = speedupEvery > 0 ? Math.floor((Number(rowsDug) || 0) / speedupEvery) : 0;
  let ms = baseMs;
  for (let i = 0; i < steps; i++) ms = ms * (1 - speedupFactor);
  return Math.max(200, ms);
}

export function pushLavaBack(lavaRow, rows) {
  rows = Number.isFinite(rows) ? rows : CHASE_DEFAULTS.pushBackRows;
  // Push the lava upward, away from the miner.
  return (Number(lavaRow) || 0) - rows;
}

export function freezeUntil(now, freezeMs) {
  freezeMs = Number.isFinite(freezeMs) ? freezeMs : CHASE_DEFAULTS.freezeMs;
  return (Number(now) || 0) + freezeMs;
}

export function isFrozen(frozenUntil, now) {
  return (Number(frozenUntil) || 0) > (Number(now) || 0);
}

export function lavaReached(lavaRow, minerRow) {
  return (Number(lavaRow) || 0) >= (Number(minerRow) || 0);
}

// Chase end rule: lava that reaches the miner's row ends the run. Returns true
// only when this call ended the run, so an energy death keeps its own cause.
export function chaseEnded(state, lavaRow) {
  if (!state || state.over) return false;
  if (!lavaReached(lavaRow, state.row)) return false;
  state.lavaDeath = true;
  state.over = true;
  return true;
}