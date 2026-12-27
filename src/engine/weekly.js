// Weekly challenge: period key, bounds, deterministic seed and reward tiers.
// Pure helpers shared by the client, the Worker and the tests.
export const DAY_MS = 86400000;
export const WEEK_MS = 7 * DAY_MS;

// Period key is the UTC Monday date (YYYY-MM-DD) of the week that holds ms.
// Periods run Monday 00:00 UTC to Sunday 23:59:59.999 UTC.
export function weeklyPeriodKey(ms = Date.now()) {
  const t = Number.isFinite(Number(ms)) ? Number(ms) : Date.now();
  const days = Math.floor(t / DAY_MS);
  const dow = new Date(days * DAY_MS).getUTCDay(); // 0 = Sunday .. 6 = Saturday
  const sinceMonday = (dow + 6) % 7;
  return new Date((days - sinceMonday) * DAY_MS).toISOString().slice(0, 10);
}

export function isValidPeriod(period) {
  if (typeof period !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(period)) return false;
  const start = Date.parse(period + 'T00:00:00Z');
  if (!Number.isFinite(start)) return false;
  return new Date(start).toISOString().slice(0, 10) === period && new Date(start).getUTCDay() === 1;
}

export function weeklyPeriodBounds(period) {
  const start = Date.parse(String(period) + 'T00:00:00Z');
  if (!Number.isFinite(start)) return { start: 0, end: 0 };
  return { start, end: start + WEEK_MS };
}

// Seed derives from the period key alone: every player digs the same layout.
// The existing generator (gen.js) reads this seed; no second generator exists.
export function weeklySeed(period) {
  return `vein1|weekly|${period}`;
}

// Honest placement tiers by absolute rank, never scaled to player count.
// The top rank is always paid its tier even when only two players submitted.
export const WEEKLY_REWARDS = Object.freeze({
  participation: Object.freeze({ coins: 20, xp: 10 }),
  placement: Object.freeze([
    Object.freeze({ rank: 1, coins: 120, xp: 50, crystals: 1 }),
    Object.freeze({ rank: 2, coins: 80, xp: 35, crystals: 0 }),
    Object.freeze({ rank: 3, coins: 50, xp: 25, crystals: 0 }),
    Object.freeze({ min: 4, max: 10, coins: 30, xp: 15, crystals: 0 }),
  ]),
});

export function weeklyRewardFor(rank) {
  const r = Number.isInteger(rank) && rank >= 1 ? rank : null;
  let placement = null;
  if (r !== null) {
    for (const tier of WEEKLY_REWARDS.placement) {
      const hit = tier.rank !== undefined ? tier.rank === r : (r >= tier.min && r <= tier.max);
      if (hit) {
        placement = { coins: tier.coins, xp: tier.xp, crystals: tier.crystals };
        break;
      }
    }
  }
  return { participation: { ...WEEKLY_REWARDS.participation }, placement };
}
