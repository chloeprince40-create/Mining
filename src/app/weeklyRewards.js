// VEIN 2.0 weekly rewards: paid on the client through the existing economy
// layer with stable transaction ids per period, so each reward is claimed once.
import * as economy from './economy.js';
import { weeklyRewardFor } from '../engine/weekly.js';

export function weeklyRewardIds(period) {
  return {
    participation: `weekly:${period}:participation`,
    placement: `weekly:${period}:placement`,
  };
}

export function claimWeeklyRewards(state, period, rank) {
  const out = { claimed: false, granted: [] };
  if (!state || typeof state !== 'object' || typeof period !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(period)) return out;
  const rw = weeklyRewardFor(rank);
  const ids = weeklyRewardIds(period);
  const grant = (kind, amount, id, reason) => {
    if (!(Number(amount) > 0)) return;
    const res = kind === 'coins' ? economy.addCoins(state, amount, reason, id)
      : kind === 'xp' ? economy.addXp(state, amount, reason, id)
        : economy.addCrystals(state, amount, reason, id);
    if (res && res.ok) {
      out.claimed = true;
      out.granted.push({ id, kind, amount });
    }
  };
  grant('coins', rw.participation.coins, ids.participation, 'weekly participation');
  grant('xp', rw.participation.xp, `${ids.participation}:xp`, 'weekly participation');
  if (rw.placement) {
    grant('coins', rw.placement.coins, ids.placement, 'weekly placement');
    grant('xp', rw.placement.xp, `${ids.placement}:xp`, 'weekly placement');
    grant('crystals', rw.placement.crystals, `${ids.placement}:crystals`, 'weekly placement');
  }
  try { economy.payLevelRewards(state); } catch {}
  return out;
}
