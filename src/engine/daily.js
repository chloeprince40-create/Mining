// Daily seed and quality gate. Every client and the server run the same loop.
import { CONFIG } from './config.js';
import { greedyRun } from './greedy.js';

export const dailySeed = (date, salt) => `vein1|${date}|${salt}`;

const saltCache = new Map();

export function dailySalt(date) {
  const hit = saltCache.get(date);
  if (hit !== undefined) return hit;
  let salt = 0;
  for (let i = 0; i <= 8; i++) {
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
