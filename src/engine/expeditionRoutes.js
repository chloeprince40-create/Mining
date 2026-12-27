// Expedition route generation. Pure: no Date, no Math.random, no DOM.
// Deterministic from the expedition seed. Each junction offers three routes:
// safe (green), treasure (gold), challenge (purple). A route changes the level
// seed and the tiles of that level, and it sets the reward profile.
import { CONFIG } from './config.js';
import { T, getTile } from './gen.js';
import { h01 } from './rng.js';

export const ROUTE_IDS = Object.freeze(['safe', 'treasure', 'challenge']);

// accent = token name used by the map cards. rarity = shared rarity token.
export const ROUTES = Object.freeze({
  safe: Object.freeze({
    id: 'safe', name: 'Safe route', accent: 'primary', rarity: 'uncommon',
    difficulty: 1, difficultyLabel: 'Easy', treasure: false,
    rewardCategory: 'Coins and XP', rewardMult: 1, crystals: 0,
    risk: 'Fewer rocks and rockfall. Lower reward.',
  }),
  treasure: Object.freeze({
    id: 'treasure', name: 'Treasure route', accent: 'gold', rarity: 'rare',
    difficulty: 2, difficultyLabel: 'Medium', treasure: true,
    rewardCategory: 'Coins, XP and crystal', rewardMult: 1.35, crystals: 1,
    risk: 'Some extra rocks. More gems and geodes. Bonus crystal.',
  }),
  challenge: Object.freeze({
    id: 'challenge', name: 'Challenge route', accent: 'epic', rarity: 'epic',
    difficulty: 3, difficultyLabel: 'Hard', treasure: false,
    rewardCategory: 'Big coins and XP', rewardMult: 1.9, crystals: 0,
    risk: 'Many rocks. Best reward.',
  }),
});

export function routeDef(id) {
  return ROUTES[id] || ROUTES.safe;
}

// Route choices for a junction. Shown BEFORE the player commits.
export function routeChoices() {
  return ROUTE_IDS.map((id) => {
    const r = ROUTES[id];
    return {
      id: r.id, name: r.name, accent: r.accent, rarity: r.rarity,
      difficulty: r.difficulty, difficultyLabel: r.difficultyLabel,
      treasure: r.treasure, rewardCategory: r.rewardCategory, risk: r.risk,
    };
  });
}

// Deterministic level seed for one level + route.
export function levelSeed(expeditionSeed, levelIndex, routeId) {
  return `vein1|exp|${expeditionSeed}|L${levelIndex}|${routeId}`;
}

// Deterministic tile wrapper: same generator, then route modifiers.
// Safe: rocks and rockfall become dirt. Treasure: more gems and geodes.
// Challenge: dirt becomes rock.
export function tileAtForRoute(routeId) {
  const mpr = CONFIG.metersPerRow || 5;
  void mpr;
  return (seed, row, col) => {
    const base = getTile(seed, row, col);
    if (row < 3) return base; // first rows stay friendly on every route
    if (routeId === 'safe') {
      if ((base === T.ROCK || base === T.HARDROCK) && h01(seed, 'expS', row, col) < 0.65) return T.DIRT;
      if (base === T.ROCKFALL && h01(seed, 'expSf', row, col) < 0.75) return T.DIRT;
      return base;
    }
    if (routeId === 'treasure') {
      if (base === T.DIRT) {
        const r = h01(seed, 'expT', row, col);
        if (r < 0.07) return T.GEM0 + Math.floor(h01(seed, 'expTc', row, col) * 2);
        if (r < 0.10 && row >= 5) return T.GEODE;
      }
      if ((base === T.ROCK || base === T.HARDROCK) && h01(seed, 'expTr', row, col) < 0.15) return T.DIRT;
      return base;
    }
    if (routeId === 'challenge') {
      if (base === T.DIRT && h01(seed, 'expC', row, col) < 0.12) return h01(seed, 'expCh', row, col) < 0.35 ? T.HARDROCK : T.ROCK;
      return base;
    }
    return base;
  };
}
