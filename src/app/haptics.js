// Pure vibration pattern helpers for VEIN. No DOM, no state.
// Patterns are arrays of milliseconds (or a single number) for navigator.vibrate.

export function digPattern() {
  return [14];
}

export function rockHitPattern(hit, total) {
  hit = Math.max(1, Number(hit) || 1);
  total = Math.max(1, Number(total) || 1);
  if (hit >= total) return [60];
  if (hit === 1) return [20];
  if (hit === 2) return [30];
  return [40];
}

export function rockBreakPattern() {
  return [60];
}

export function rockfallWarningPattern() {
  return [120, 60, 120];
}

export function rockfallHitPattern() {
  return [90];
}

export function itemPickupPattern(enhanced) {
  const base = [14, 50, 14];
  return enhanced ? base.concat([50, 20]) : base.slice();
}

export function chainPattern() {
  return [14, 40, 14, 40, 14];
}

export function runEndPattern() {
  return [150, 100, 250];
}

export function magnetTickPattern() {
  return [5];
}

export function mergePatterns(list) {
  const out = [];
  for (const p of (list || [])) {
    const arr = Array.isArray(p) ? p : [p];
    for (const v of arr) out.push(v);
  }
  return out;
}

export function patternFor(action, ...args) {
  switch (action) {
    case 'dig': return digPattern();
    case 'rockHit': return rockHitPattern(args[0], args[1]);
    case 'rockBreak': return rockBreakPattern();
    case 'rockfallWarning': return rockfallWarningPattern();
    case 'rockfallHit': return rockfallHitPattern();
    case 'itemPickup': return itemPickupPattern(!!args[0]);
    case 'chain': return chainPattern();
    case 'runEnd': return runEndPattern();
    case 'magnet': return magnetTickPattern();
    default: return [];
  }
}

let _enabled = true;
export function setVibeEnabled(v) { _enabled = !!v; }
export function isVibeEnabled() { return _enabled; }

export function vibrate(pattern, opts) {
  opts = opts || {};
  try {
    if (typeof navigator === 'undefined' || !navigator.vibrate) return false;
    if (opts.enabled === false) return false;
    if (opts.enabled === undefined && !_enabled) return false;
    if (opts.paused || opts.home || opts.hidden) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    navigator.vibrate(pattern);
    return true;
  } catch (e) {
    return false;
  }
}
