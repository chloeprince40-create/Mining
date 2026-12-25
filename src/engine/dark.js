import { CONFIG } from './config.js';
import { h01 } from './rng.js';

export const DARK_FIRST_DEPTH_M = CONFIG.darkFirstDepthM;
export const DARK_SPREAD_M = CONFIG.darkSpreadM;
export const DARK_MIN_MS = CONFIG.darkMinMs;
export const DARK_MAX_MS = CONFIG.darkMaxMs;
export const CANDLE_LIGHT_MS = CONFIG.candleLightMs;
export const CANDLE_RARITY = CONFIG.candleChance;

// First blackout depth for a run (meters).
export function darkTriggerDepth(seed) {
  const r = h01(seed, 'darkdepth', 0, 0);
  return CONFIG.darkFirstDepthM + Math.floor(r * CONFIG.darkSpreadM);
}

// Blackout length for a blackout (ms). Varies per blackout but stays 4-45s.
export function darkDurationMs(seed, depthMeters = 0, moves = 0) {
  const r = h01(seed, 'darkdur', depthMeters, moves);
  return CONFIG.darkMinMs + Math.floor(r * (CONFIG.darkMaxMs - CONFIG.darkMinMs));
}

export function candleLightMs() {
  return CONFIG.candleLightMs;
}

export function isDarkActive(game, now) {
  const t = (now == null) ? Date.now() : now;
  return !!(game && game.darkUntil && t < game.darkUntil);
}

export function isCandleLit(game, now) {
  const t = (now == null) ? Date.now() : now;
  return !!(game && game.lightUntil && t < game.lightUntil);
}

export function redMarksAboveDarkness() {
  return true;
}

// Chance (0..1) that another blackout happens after the current one.
// Grows with depth and run length, but never reaches certainty.
export function darkChance(seed, depthMeters, moves) {
  const base = 0.12;
  const depthPart = Math.min(0.45, (depthMeters || 0) / 400);
  const runPart = Math.min(0.25, (moves || 0) / 200);
  return Math.min(0.82, base + depthPart + runPart);
}

// Wait in meters before the next blackout, when one is rolled.
export function darkNextWaitM(seed, depthMeters, moves) {
  const r = h01(seed, 'darkwait', depthMeters || 0, moves || 0);
  const minWait = 45;
  const maxWait = 160;
  const wait = minWait + Math.floor(r * (maxWait - minWait));
  // Deeper, longer runs can have slightly shorter gaps.
  const shrink = Math.min(30, Math.floor((depthMeters || 0) / 120) + Math.floor((moves || 0) / 60));
  return Math.max(30, wait - shrink);
}

// Roll for another blackout after the current one. Returns the depth in meters
// at which it should start, or null when there will not be another one.
export function rollNextDark(seed, depthMeters, moves) {
  const r = h01(seed, 'darkroll', depthMeters || 0, moves || 0);
  if (r >= darkChance(seed, depthMeters, moves)) return null;
  return (depthMeters || 0) + darkNextWaitM(seed, depthMeters, moves);
}

// Aliases for callers/tests.
export const triggerDepth = darkTriggerDepth;
export const durationMs = darkDurationMs;
export const minDarkMs = () => CONFIG.darkMinMs;
export const maxDarkMs = () => CONFIG.darkMaxMs;
export const nextDarkDepth = rollNextDark;
export const darkNextDepth = rollNextDark;