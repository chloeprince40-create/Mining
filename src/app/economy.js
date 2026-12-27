// VEIN 2.0 economy: coins, crystals, XP and level, plus a transaction history.
// Every currency change goes through this module. Later pieces call these functions.

export const SAVE_VERSION = 2;

export const CURRENCIES = Object.freeze({ COINS: 'coins', CRYSTALS: 'crystals', XP: 'xp' });

// XP thresholds are defined here only. Total XP to finish level L is the sum of xpToNextLevel(1..L).
// Piece 7 curve: 80 + 12 per level (level 1 needs 80, level 10 needs 188, level 25 needs 368).
// The old 100 + 60 curve stalled after level 10; this one keeps every level reachable.
export const XP_BASE = 80;
export const XP_STEP = 12;
export const MAX_LEVEL = 999;
export const MAX_HISTORY = 200;
export const MAX_AMOUNT = 1000000000;
// Level-up reward (coins, and one crystal every 5th level). Paid once per level.
export const LEVEL_REWARD = Object.freeze({ baseCoins: 30, stepCoins: 15, crystalEvery: 5 });

export function levelRewardFor(level) {
  const l = Math.max(2, Math.floor(Number(level) || 2));
  return { coins: LEVEL_REWARD.baseCoins + (l - 2) * LEVEL_REWARD.stepCoins, crystals: l % LEVEL_REWARD.crystalEvery === 0 ? 1 : 0 };
}

export function xpToNextLevel(level) {
  const l = Math.max(1, Math.floor(Number(level) || 1));
  return XP_BASE + (l - 1) * XP_STEP;
}

export function levelFromXp(xp) {
  let rest = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  while (level < MAX_LEVEL && rest >= xpToNextLevel(level)) {
    rest -= xpToNextLevel(level);
    level += 1;
  }
  const need = xpToNextLevel(level);
  return { level, xpIntoLevel: rest, xpToNextLevel: need, progress: need > 0 ? rest / need : 1 };
}

export function totalXpForLevel(level) {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(level) || 1)));
  let total = 0;
  for (let i = 1; i < l; i++) total += xpToNextLevel(i);
  return total;
}

export function defaultEconomy() {
  return { coins: 0, crystals: 0, xp: 0, level: 1, tx: [], earned: { coins: 0, xp: 0 } };
}

function cleanInt(v, fallback = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.trunc(n);
}

export function sanitizeEconomy(raw) {
  const out = defaultEconomy();
  if (!raw || typeof raw !== 'object') return out;
  out.coins = Math.max(0, cleanInt(raw.coins));
  out.crystals = Math.max(0, cleanInt(raw.crystals));
  out.xp = Math.max(0, cleanInt(raw.xp));
  out.level = levelFromXp(out.xp).level;
  const hasEarned = !!(raw.earned && typeof raw.earned === 'object');
  let derivedCoins = 0;
  let derivedXp = 0;
  if (Array.isArray(raw.tx)) {
    const seen = new Set();
    for (const item of raw.tx) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
      if (!Object.values(CURRENCIES).includes(item.kind)) continue;
      const amount = cleanInt(item.amount);
      if (!Number.isFinite(amount) || amount === 0) continue;
      seen.add(item.id);
      if (!hasEarned && amount > 0) {
        if (item.kind === CURRENCIES.COINS) derivedCoins += amount;
        else if (item.kind === CURRENCIES.XP) derivedXp += amount;
      }
      out.tx.push({
        id: item.id,
        kind: item.kind,
        amount,
        reason: typeof item.reason === 'string' ? item.reason : '',
        ts: cleanInt(item.ts),
        balance: Math.max(0, cleanInt(item.balance)),
      });
    }
    if (out.tx.length > MAX_HISTORY) out.tx = out.tx.slice(-MAX_HISTORY);
  }
  // Lifetime counters for coins and XP earned (achievements need them).
  // Old saves without the block start from the positive history still kept.
  out.earned = hasEarned
    ? { coins: Math.max(0, cleanInt(raw.earned.coins)), xp: Math.max(0, cleanInt(raw.earned.xp)) }
    : { coins: Math.max(0, derivedCoins), xp: Math.max(0, derivedXp) };
  return out;
}

// Versioned migration from an old save (no economy block) to save version 2.
// Old coins are called ore. The old ore balance becomes the coin balance once.
export function migrateEconomy(raw) {
  if (raw && typeof raw === 'object' && raw.economy && typeof raw.economy === 'object') {
    return sanitizeEconomy(raw.economy);
  }
  const out = defaultEconomy();
  if (raw && typeof raw === 'object') out.coins = Math.max(0, cleanInt(raw.coins != null ? raw.coins : raw.ore));
  if (raw && typeof raw === 'object') out.crystals = Math.max(0, cleanInt(raw.crystals));
  return out;
}

export function makeTxId(prefix = 'tx') {
  const p = String(prefix || 'tx').replace(/[^a-zA-Z0-9_-]/g, '');
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return `${p}-${globalThis.crypto.randomUUID()}`;
    }
  } catch {}
  const b = new Uint8Array(8);
  try {
    if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(b);
    else for (let i = 0; i < 8; i++) b[i] = Math.floor(Math.random() * 256);
  } catch {
    for (let i = 0; i < 8; i++) b[i] = Math.floor(Math.random() * 256);
  }
  return `${p}-${[...b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

export function ensureEconomy(state) {
  if (!state || typeof state !== 'object') return defaultEconomy();
  if (!state.economy || typeof state.economy !== 'object') {
    state.economy = migrateEconomy(state);
  } else {
    if (!Array.isArray(state.economy.tx)) state.economy.tx = [];
    if (!state.economy.earned || typeof state.economy.earned !== 'object') state.economy.earned = { coins: 0, xp: 0 };
    for (const k of ['coins', 'crystals', 'xp', 'level']) {
      if (!Number.isFinite(Number(state.economy[k]))) state.economy[k] = k === 'level' ? 1 : 0;
    }
    if (!Number.isFinite(Number(state.economy.earned.coins))) state.economy.earned.coins = 0;
    if (!Number.isFinite(Number(state.economy.earned.xp))) state.economy.earned.xp = 0;
  }
  return state.economy;
}

export function getBalance(state, kind) {
  const eco = ensureEconomy(state);
  if (kind === CURRENCIES.COINS) return Math.max(0, eco.coins | 0);
  if (kind === CURRENCIES.CRYSTALS) return Math.max(0, eco.crystals | 0);
  if (kind === CURRENCIES.XP) return Math.max(0, eco.xp | 0);
  return 0;
}

export function getCoins(state) { return getBalance(state, CURRENCIES.COINS); }
export function getCrystals(state) { return getBalance(state, CURRENCIES.CRYSTALS); }
export function getLevelInfo(state) {
  const eco = ensureEconomy(state);
  return levelFromXp(eco.xp);
}

export function getHistory(state, limit = 20) {
  const eco = ensureEconomy(state);
  const n = Math.max(1, Math.floor(Number(limit) || 20));
  return eco.tx.slice(-n);
}

export function hasTransaction(state, id) {
  if (typeof id !== 'string' || !id) return false;
  const eco = ensureEconomy(state);
  return eco.tx.some((t) => t.id === id);
}

// Low-level entry point. All balance changes go through here.
// Returns { ok, error?, id, kind, amount, balance, level }.
// Errors: 'bad-state' | 'bad-id' | 'bad-kind' | 'bad-amount' | 'duplicate' | 'insufficient'.
export function applyTransaction(state, tx) {
  if (!state || typeof state !== 'object') return { ok: false, error: 'bad-state' };
  const eco = ensureEconomy(state);
  if (!tx || typeof tx !== 'object') return { ok: false, error: 'bad-amount' };
  const id = typeof tx.id === 'string' ? tx.id.trim() : '';
  if (!id) return { ok: false, error: 'bad-id' };
  const kind = tx.kind;
  if (!Object.values(CURRENCIES).includes(kind)) return { ok: false, error: 'bad-kind' };
  const amount = cleanInt(tx.amount);
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > MAX_AMOUNT) {
    return { ok: false, error: 'bad-amount' };
  }
  if (hasTransaction(state, id)) return { ok: false, error: 'duplicate', id };

  let balance;
  if (kind === CURRENCIES.XP) {
    if (amount < 0) return { ok: false, error: 'insufficient', balance: eco.xp | 0 };
    const next = Math.max(0, (eco.xp | 0) + amount);
    eco.xp = next;
    eco.level = levelFromXp(next).level;
    if (amount > 0) eco.earned.xp += amount;
    balance = next;
  } else {
    const cur = Math.max(0, eco[kind] | 0);
    const next = cur + amount;
    // Never allow a negative balance.
    if (next < 0) return { ok: false, error: 'insufficient', balance: cur };
    eco[kind] = next;
    if (kind === CURRENCIES.COINS && amount > 0) eco.earned.coins += amount;
    balance = next;
  }

  eco.tx.push({
    id,
    kind,
    amount,
    reason: typeof tx.reason === 'string' ? tx.reason.slice(0, 80) : '',
    ts: Number.isFinite(Number(tx.ts)) ? Math.trunc(Number(tx.ts)) : Date.now(),
    balance,
  });
  if (eco.tx.length > MAX_HISTORY) eco.tx.splice(0, eco.tx.length - MAX_HISTORY);
  return { ok: true, id, kind, amount, balance, level: eco.level, xp: eco.xp };
}

function change(state, kind, amount, reason, id) {
  return applyTransaction(state, { id: id || makeTxId(kind), kind, amount, reason });
}

export function addCoins(state, amount, reason = '', id) {
  return change(state, CURRENCIES.COINS, Math.abs(cleanInt(amount)), reason, id);
}
export function spendCoins(state, amount, reason = '', id) {
  return change(state, CURRENCIES.COINS, -Math.abs(cleanInt(amount)), reason, id);
}
export function addCrystals(state, amount, reason = '', id) {
  return change(state, CURRENCIES.CRYSTALS, Math.abs(cleanInt(amount)), reason, id);
}
export function spendCrystals(state, amount, reason = '', id) {
  return change(state, CURRENCIES.CRYSTALS, -Math.abs(cleanInt(amount)), reason, id);
}
export function addXp(state, amount, reason = '', id) {
  return change(state, CURRENCIES.XP, Math.abs(cleanInt(amount)), reason, id);
}

// Pay every reached level-up reward once, with a stable transaction id.
// Called by the app after XP is granted (run end, expedition, missions, calendar).
export function payLevelRewards(state) {
  if (!state || typeof state !== 'object') return 1;
  const lvl = getLevelInfo(state).level;
  for (let l = 2; l <= lvl; l++) {
    const rew = levelRewardFor(l);
    const coinsId = `level:${l}`;
    if (!hasTransaction(state, coinsId)) {
      applyTransaction(state, { id: coinsId, kind: CURRENCIES.COINS, amount: rew.coins, reason: 'level-up' });
    }
    if (rew.crystals > 0) {
      const cryId = `level:${l}:crystals`;
      if (!hasTransaction(state, cryId)) {
        applyTransaction(state, { id: cryId, kind: CURRENCIES.CRYSTALS, amount: rew.crystals, reason: 'level-up' });
      }
    }
  }
  return lvl;
}

// Grant a reward bundle (coins, crystals, xp) with one shared id prefix.
// Each currency gets a stable id, so sending the same bundle twice is rejected.
export function grantReward(state, reward, reason = 'reward', idPrefix) {
  const prefix = idPrefix || makeTxId('reward');
  const out = { ok: true, results: [] };
  for (const key of [CURRENCIES.COINS, CURRENCIES.CRYSTALS, CURRENCIES.XP]) {
    const amount = cleanInt(reward && reward[key]);
    if (amount <= 0) continue;
    const res = change(state, key, amount, reason, `${prefix}:${key}`);
    out.results.push(res);
    if (!res.ok) {
      out.ok = false;
      if (!out.error) out.error = res.error || 'failed';
    }
  }
  return out;
}
