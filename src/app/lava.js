// Pure helpers for chase-mode lava. No DOM, no state.
// Rows increase downward; the lava wall comes from the top and follows the
// miner down (row increases). It catches the miner when lavaRow >= minerRow.

export const CHASE_DEFAULTS = {
  lavaStartOffset: 4,
  lavaBaseIntervalMs: 1500,
  speedupEveryRows: 20,
  speedupFactor: 0.1,
  pushBackRows: 2,
  freezeMs: 3000,
  graceMs: 3000,
  maxGap: 6,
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

// Gap in rows between the miner and the lava wall (positive = lava above).
export function lavaGap(lavaRow, minerRow) {
  return (Number(minerRow) || 0) - (Number(lavaRow) || 0);
}

// Follow rule: a downward move drags the lava down by the same number of rows.
// Sideways moves and blocked hits leave the lava where it is.
export function lavaFollow(lavaRow, minerRowBefore, minerRowAfter) {
  const before = Number(minerRowBefore) || 0;
  const after = Number(minerRowAfter) || 0;
  const lava = Number(lavaRow) || 0;
  return after > before ? lava + (after - before) : lava;
}

// Chain of 5 pushes the lava back, but the gap never exceeds maxGap rows.
export function pushLavaBackClamped(lavaRow, minerRow, rows, maxGap) {
  rows = Number.isFinite(rows) ? rows : CHASE_DEFAULTS.pushBackRows;
  maxGap = Number.isFinite(maxGap) ? maxGap : CHASE_DEFAULTS.maxGap;
  return Math.max(pushLavaBack(lavaRow, rows), (Number(minerRow) || 0) - maxGap);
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