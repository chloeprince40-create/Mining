// Expedition reward calculation and single-grant helpers. Pure: no Date, no
// Math.random, no DOM. The caller passes a grant callback (backed by economy.js).
import { routeDef } from './expeditionRoutes.js';

export const LEVEL_REWARD_BASE = Object.freeze({ coins: 20, xp: 15 });
export const LEVEL_REWARD_STEP = Object.freeze({ coins: 10, xp: 5 });
export const FINAL_REWARD_BASE = Object.freeze({ coins: 60, xp: 40, crystals: 1 });
export const FINAL_CHALLENGE_BONUS = Object.freeze({ coins: 15, xp: 10 });

export const TREASURE_TILE_BONUS = 5; // coins value shown per treasure in the summary

export function levelReward(levelIndex, routeId) {
  const route = routeDef(routeId);
  const i = Math.max(0, Math.floor(Number(levelIndex) || 0));
  const mult = route.rewardMult || 1;
  const coins = Math.round((LEVEL_REWARD_BASE.coins + i * LEVEL_REWARD_STEP.coins) * mult);
  const xp = Math.round((LEVEL_REWARD_BASE.xp + i * LEVEL_REWARD_STEP.xp) * mult);
  const crystals = route.crystals || 0;
  return { coins, xp, crystals, category: route.rewardCategory };
}

// Final reward at the end of the run. Grows with completed levels and challenge routes.
// A run that ends with no completed level gets no final reward.
export function finalExpeditionReward(exp) {
  const levels = Array.isArray(exp && exp.levels) ? exp.levels : [];
  const total = levels.length || 1;
  const done = levels.filter((l) => l && l.completed).length;
  if (done === 0) return { coins: 0, xp: 0, crystals: 0 };
  const challenges = levels.filter((l) => l && l.completed && l.route === 'challenge').length;
  const ratio = done / total;
  const coins = Math.round((FINAL_REWARD_BASE.coins + challenges * FINAL_CHALLENGE_BONUS.coins) * ratio);
  const xp = Math.round((FINAL_REWARD_BASE.xp + challenges * FINAL_CHALLENGE_BONUS.xp) * ratio);
  const crystals = done === total ? FINAL_REWARD_BASE.crystals + (challenges > 0 ? 1 : 0) : 0;
  return { coins, xp, crystals };
}

// Total rewards earned so far (level rewards already claimed + final reward if claimed).
export function earnedRewards(exp) {
  const out = { coins: 0, xp: 0, crystals: 0 };
  const levels = Array.isArray(exp && exp.levels) ? exp.levels : [];
  for (const l of levels) {
    if (l && l.rewarded && l.reward) {
      out.coins += l.reward.coins || 0;
      out.xp += l.reward.xp || 0;
      out.crystals += l.reward.crystals || 0;
    }
  }
  if (exp && exp.finalClaimed && exp.finalReward) {
    out.coins += exp.finalReward.coins || 0;
    out.xp += exp.finalReward.xp || 0;
    out.crystals += exp.finalReward.crystals || 0;
  }
  return out;
}

// Claim one level reward. Safe to call again: the level flag and the unique
// transaction id in economy.js both block a second payment.
export function grantLevelReward(exp, levelIndex, grant) {
  const lvl = exp && exp.levels ? exp.levels[levelIndex] : null;
  if (!lvl) return { granted: false, reason: 'no-level' };
  if (!lvl.completed) return { granted: false, reason: 'not-completed' };
  if (lvl.rewarded) return { granted: false, reason: 'already-claimed' };
  const reward = lvl.reward || levelReward(levelIndex, lvl.route);
  lvl.reward = reward;
  const res = grant(`exp:${exp.id}:L${levelIndex}`, reward, 'expedition-level');
  if (res && (res.ok || res.error === 'duplicate')) {
    lvl.rewarded = true;
    return { granted: !!res.ok, duplicate: res.error === 'duplicate', reward };
  }
  return { granted: false, reason: (res && res.error) || 'failed', reward };
}

// Claim the final expedition reward. Safe to call again.
export function grantFinalReward(exp, grant) {
  if (!exp) return { granted: false, reason: 'no-expedition' };
  if (exp.status !== 'complete') return { granted: false, reason: 'not-complete' };
  if (exp.finalClaimed) return { granted: false, reason: 'already-claimed' };
  const reward = exp.finalReward || finalExpeditionReward(exp);
  exp.finalReward = reward;
  if (!(reward.coins > 0 || reward.xp > 0 || reward.crystals > 0)) {
    return { granted: false, reason: 'no-reward', reward };
  }
  const res = grant(`exp:${exp.id}:final`, reward, 'expedition-final');
  if (res && (res.ok || res.error === 'duplicate')) {
    exp.finalClaimed = true;
    return { granted: !!res.ok, duplicate: res.error === 'duplicate', reward };
  }
  return { granted: false, reason: (res && res.error) || 'failed', reward };
}
