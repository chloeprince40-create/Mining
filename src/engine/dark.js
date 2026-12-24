import { CONFIG } from './config.js';
import { h01 } from './rng.js';

export const DARK_FIRST_DEPTH_M = CONFIG.darkFirstDepthM;
export const DARK_SPREAD_M = CONFIG.darkSpreadM;
export const DARK_MIN_MS = CONFIG.darkMinMs;
export const DARK_MAX_MS = CONFIG.darkMaxMs;
export const CANDLE_LIGHT_MS = CONFIG.candleLightMs;
export const CANDLE_RARITY = CONFIG.candleChance;

// Each run gets its own random trigger depth (meters) and duration (ms).
export function darkTriggerDepth(seed) {
  const r = h01(seed, 'darkdepth', 0, 0);
  return CONFIG.darkFirstDepthM + Math.floor(r * CONFIG.darkSpreadM);
}

export function darkDurationMs(seed) {
  const r = h01(seed, 'darkdur', 0, 0);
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

// Visibility rule: red danger marks are drawn above the darkness overlay.
export function redMarksAboveDarkness() {
  return true;
}

// Aliases for tests / callers.
export const triggerDepth = darkTriggerDepth;
export const durationMs = darkDurationMs;
export const minDarkMs = () => CONFIG.darkMinMs;
export const maxDarkMs = () => CONFIG.darkMaxMs;
