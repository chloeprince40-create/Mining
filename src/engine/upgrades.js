// VEIN 2.0 Workshop upgrades. One central price table and one central effect
// table for all six upgrades. Pure: no DOM, no Date, no random.
// Upgrades boost Expedition runs. Daily Mine, Chase and multiplayer keep the
// unchanged ruleVersion 77 rules, so score verification stays exact.

export const UPGRADE_IDS = Object.freeze(['pickaxe', 'energy', 'lamp', 'backpack', 'hardness', 'gems']);
export const MAX_UPGRADE_LEVEL = 5;

// Short names and icon names for the Workshop cards (icon style from icons.js).
export const UPGRADE_META = Object.freeze({
  pickaxe: { name: 'Pickaxe', icon: 'pickaxe', line: 'Ore per cracked rock' },
  energy: { name: 'Energy Cell', icon: 'battery', line: 'Energy at run start' },
  lamp: { name: 'Lamp', icon: 'lamp', line: 'Light radius and dark time' },
  backpack: { name: 'Backpack', icon: 'backpack', line: 'Maximum energy carried' },
  hardness: { name: 'Rock Drill', icon: 'hardrock', line: 'Deep rock effort per tap' },
  gems: { name: 'Gem Lens', icon: 'gems', line: 'Gem score value' },
});

// Price in coins for upgrade level 1..5. Level index is level - 1.
export const PRICE_TABLE = Object.freeze({
  pickaxe: Object.freeze([45, 110, 240, 430, 720]),
  energy: Object.freeze([50, 120, 260, 460, 760]),
  lamp: Object.freeze([55, 130, 280, 500, 820]),
  backpack: Object.freeze([60, 145, 300, 540, 880]),
  hardness: Object.freeze([65, 155, 320, 580, 940]),
  gems: Object.freeze([70, 165, 340, 610, 990]),
});

// Base values at level 0 (used for display and for the effect tables).
export const UPGRADE_BASE = Object.freeze({
  pickaxe: 0,      // bonus coins per cracked rock
  energy: 50,      // starting energy
  lampRadius: 0,   // light radius in rows (0 = no lamp light in blackout)
  lampDark: 1,     // dark time multiplier
  backpack: 100,   // max energy
  hardness: 1,     // hit progress per tap on deep rocks
  gems: 100,       // gem score percent
});

// Effect table for levels 1..5. Each array index is level - 1.
export const EFFECT_TABLE = Object.freeze({
  // (a) ore per crack: coins granted per broken rock in an Expedition.
  pickaxe: Object.freeze([1, 2, 3, 4, 5]),
  // (b) starting energy: 56, 62, 68, 74, 80.
  energy: Object.freeze([56, 62, 68, 74, 80]),
  // (c) lamp: light radius in rows and fraction of dark time.
  lamp: Object.freeze([
    Object.freeze({ radius: 3, darkFactor: 0.9 }),
    Object.freeze({ radius: 3.5, darkFactor: 0.8 }),
    Object.freeze({ radius: 4, darkFactor: 0.7 }),
    Object.freeze({ radius: 4.5, darkFactor: 0.6 }),
    Object.freeze({ radius: 5, darkFactor: 0.5 }),
  ]),
  // (d) backpack: max energy 110, 120, 130, 140, 150.
  backpack: Object.freeze([110, 120, 130, 140, 150]),
  // (e) hardness handling: hit progress per tap on rocks in zone 1+.
  hardness: Object.freeze([2, 3, 4, 5, 6]),
  // (f) gem value multiplier, in percent.
  gems: Object.freeze([110, 120, 130, 140, 150]),
});

export function defaultUpgrades() {
  return { pickaxe: 0, energy: 0, lamp: 0, backpack: 0, hardness: 0, gems: 0 };
}

export function sanitizeUpgrades(raw) {
  const out = defaultUpgrades();
  if (!raw || typeof raw !== 'object') return out;
  for (const id of UPGRADE_IDS) {
    const n = Math.floor(Number(raw[id]));
    out[id] = Number.isFinite(n) ? Math.max(0, Math.min(MAX_UPGRADE_LEVEL, n)) : 0;
  }
  return out;
}

export function clampLevel(level) {
  const n = Math.floor(Number(level));
  return Number.isFinite(n) ? Math.max(0, Math.min(MAX_UPGRADE_LEVEL, n)) : 0;
}

// Price to go from level to level + 1. Returns 0 when already maxed.
export function priceFor(id, currentLevel) {
  const cur = clampLevel(currentLevel);
  if (!PRICE_TABLE[id] || cur >= MAX_UPGRADE_LEVEL) return 0;
  return PRICE_TABLE[id][cur];
}

// Effect table value at a level. Level 0 returns the base value.
export function effectAt(id, level) {
  const lvl = clampLevel(level);
  const table = EFFECT_TABLE[id];
  if (!table) return 0;
  if (lvl <= 0) {
    if (id === 'lamp') return { radius: UPGRADE_BASE.lampRadius, darkFactor: UPGRADE_BASE.lampDark };
    if (id === 'pickaxe') return UPGRADE_BASE.pickaxe;
    if (id === 'energy') return UPGRADE_BASE.energy;
    if (id === 'backpack') return UPGRADE_BASE.backpack;
    if (id === 'hardness') return UPGRADE_BASE.hardness;
    if (id === 'gems') return UPGRADE_BASE.gems;
    return 0;
  }
  return table[lvl - 1];
}

// Short plain-text effect for a level (shown as "Now" and "Next" on cards).
export function effectText(id, level) {
  const lvl = clampLevel(level);
  const v = effectAt(id, lvl);
  switch (id) {
    case 'pickaxe':
      return lvl <= 0 ? '0 coins per cracked rock' : `+${v} ${v === 1 ? 'coin' : 'coins'} per cracked rock`;
    case 'energy':
      return `Start energy: ${v}`;
    case 'backpack':
      return `Max energy: ${v}`;
    case 'hardness':
      return `Deep rock hits per tap: ${v}`;
    case 'gems':
      return `Gem value: ×${(v / 100).toFixed(1)}`;
    case 'lamp': {
      if (lvl <= 0) return 'No lamp light · Dark time 100%';
      const radius = Number.isInteger(v.radius) ? v.radius : v.radius.toFixed(1);
      return `Light ${radius} rows · Dark time ${Math.round(v.darkFactor * 100)}%`;
    }
    default:
      return '';
  }
}

// Lamp dark time helper: real gameplay multiplies a rolled dark duration by
// the lamp factor. Kept here so tests and main.js use the same value.
export function darkDurationFor(baseMs, lampLevel) {
  const lvl = clampLevel(lampLevel);
  const factor = lvl <= 0 ? 1 : EFFECT_TABLE.lamp[lvl - 1].darkFactor;
  return Math.max(0, Math.round(Number(baseMs || 0) * factor));
}

// Values passed into the expedition engine state (createState third argument).
// These are applied ONLY to Expedition runs. Daily, Chase and multiplayer call
// createState without mods and keep the untouched ruleVersion 77 behaviour.
export function expeditionMods(upgrades) {
  const u = sanitizeUpgrades(upgrades);
  const lamp = u.lamp > 0 ? EFFECT_TABLE.lamp[u.lamp - 1] : null;
  return {
    orePerCrack: u.pickaxe > 0 ? EFFECT_TABLE.pickaxe[u.pickaxe - 1] : UPGRADE_BASE.pickaxe,
    energyStartBonus: (u.energy > 0 ? EFFECT_TABLE.energy[u.energy - 1] : UPGRADE_BASE.energy) - UPGRADE_BASE.energy,
    energyMax: u.backpack > 0 ? EFFECT_TABLE.backpack[u.backpack - 1] : UPGRADE_BASE.backpack,
    lampTiles: lamp ? lamp.radius : 0,
    darkFactor: lamp ? lamp.darkFactor : 1,
    deepRockPower: (u.hardness > 0 ? EFFECT_TABLE.hardness[u.hardness - 1] : UPGRADE_BASE.hardness) - UPGRADE_BASE.hardness,
    gemPct: u.gems > 0 ? EFFECT_TABLE.gems[u.gems - 1] : UPGRADE_BASE.gems,
  };
}

// Buy the next level of one upgrade. `expectedLevel` is the level the player
// saw on the card. A repeated tap (same expectedLevel) is rejected as stale,
// so one tap buys exactly one level. The spend callback must be atomic and
// use the stable transaction id `upgrade:<id>:<nextLevel>`.
// spendFn(price, txId) returns { ok, error }.
export function buyUpgrade(upgrades, id, expectedLevel, spendFn) {
  if (!upgrades || typeof upgrades !== 'object') return { ok: false, error: 'bad-state' };
  if (!PRICE_TABLE[id]) return { ok: false, error: 'bad-upgrade' };
  const current = clampLevel(upgrades[id]);
  const expected = clampLevel(expectedLevel);
  if (current >= MAX_UPGRADE_LEVEL) return { ok: false, error: 'maxed', level: current };
  if (current !== expected) return { ok: false, error: 'stale', level: current };
  const nextLevel = current + 1;
  const price = priceFor(id, current);
  const txId = `upgrade:${id}:${nextLevel}`;
  if (typeof spendFn !== 'function') return { ok: false, error: 'no-spend' };
  const res = spendFn(price, txId) || {};
  if (!res.ok) {
    return { ok: false, error: res.error || 'failed', level: current, price };
  }
  upgrades[id] = nextLevel;
  return { ok: true, id, level: nextLevel, price, txId };
}
