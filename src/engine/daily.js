// Daily seed and quality gate. Every client and the server run the same loop.
import { CONFIG } from './config.js';
import { greedyRun } from './greedy.js';

export const dailySeed = (date, salt) => `vein1|${date}|${salt}`;

const saltCache = new Map();

export function dailySalt(date) {
  const hit = saltCache.get(date);
  if (hit !== undefined) return hit;
  let salt = 0;
  for (let i = 0; i < 32; i++) {
    salt = i;
    const state = greedyRun(dailySeed(date, salt));
    if (state.score >= CONFIG.gate.greedyMin && state.score <= CONFIG.gate.greedyMax) break;
  }
  saltCache.set(date, salt);
  return salt;
}

export function dailyMap(date) {
  const salt = dailySalt(date);
  return { salt, seed: dailySeed(date, salt) };
}

const TWISTS = ['gem rush', 'rockfall rising', 'rock storm', 'power hour'];
export function dailyTwist(date) {
  // day index from date string
  let idx = 0;
  try {
    const d = new Date(date + 'T00:00:00Z');
    idx = Math.floor(d.getTime() / 86400000);
  } catch {
    idx = 0;
  }
  // ensure not same as previous day
  let t = idx % TWISTS.length;
  const prev = (idx - 1) % TWISTS.length;
  if (t === prev) t = (t + 1) % TWISTS.length;
  return TWISTS[t];
}
