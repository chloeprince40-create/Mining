import * as economy from '../app/economy.js';

export const COSMETIC_KINDS = Object.freeze(['suit', 'helmet', 'lamp', 'pickaxe', 'backpack']);

const TIER_COLORS = {
  ruby: { skin: '#f2d6b3', suit: '#e4572e', suitDark: '#a8321a', helmet: '#ff6b6b', helmetDark: '#c0392b', lamp: '#fff9d6', lampCore: '#ffde5c', hatStyle: 'hardhat', pickaxe: 'iron', pickaxeStyle: 'classic', backpack: true, backpackColor: '#a8321a' },
};

export const COSMETICS = Object.freeze([
  // Tier (already existing) skins
  { id: 'cos_tier_ruby', name: 'Ruby Miner', kind: 'suit', rarity: 'rare', price: 0, currency: 'coins', unlock: { type: 'tier', value: 1 }, unlockRule: 'Reach tier 1', colors: { skin: '#f2d6b3', suit: '#e4572e', suitDark: '#a8321a', helmet: '#ff6b6b', helmetDark: '#c0392b', lamp: '#fff9d6', lampCore: '#ffde5c', hatStyle: 'hardhat', pickaxe: 'iron', pickaxeStyle: 'classic', backpack: true, backpackColor: '#a8321a' } },
  { id: 'cos_tier_sapphire', name: 'Sapphire Miner', kind: 'suit', rarity: 'epic', price: 0, currency: 'coins', unlock: { type: 'tier', value: 2 }, unlockRule: 'Reach tier 2', colors: { skin: '#d4a574', suit: '#2e86de', suitDark: '#1b5fa0', helmet: '#6bcfff', helmetDark: '#2980b9', lamp: '#bfe7ff', lampCore: '#00e5ff', hatStyle: 'cap', pickaxe: 'crystal', pickaxeStyle: 'pointed', backpack: true, backpackColor: '#1b5fa0' } },
  { id: 'cos_tier_emerald', name: 'Emerald Miner', kind: 'suit', rarity: 'epic', price: 0, currency: 'coins', unlock: { type: 'tier', value: 3 }, unlockRule: 'Reach tier 3', colors: { skin: '#8d5524', suit: '#27ae60', suitDark: '#1e8449', helmet: '#7cff6b', helmetDark: '#27ae60', lamp: '#d6ffe0', lampCore: '#39ff14', hatStyle: 'beanie', pickaxe: 'emerald', pickaxeStyle: 'wide', backpack: true, backpackColor: '#1e8449' } },
  { id: 'cos_tier_gold', name: 'Gold Miner', kind: 'suit', rarity: 'legendary', price: 0, currency: 'coins', unlock: { type: 'tier', value: 4 }, unlockRule: 'Reach tier 4', colors: { skin: '#f2d6b3', suit: '#f5c518', suitDark: '#d9a800', helmet: '#ffe06a', helmetDark: '#e0a800', lamp: '#fff9d6', lampCore: '#ffde5c', hatStyle: 'fullhat', pickaxe: 'gold', pickaxeStyle: 'axe', backpack: true, backpackColor: '#d9a800' } },
  // Coin suits
  { id: 'cos_suit_ember', name: 'Ember Suit', kind: 'suit', rarity: 'common', price: 120, currency: 'coins', unlock: { type: 'coins', value: 120 }, unlockRule: 'Buy for 120 coins', colors: { skin: '#f2d6b3', suit: '#e4572e', suitDark: '#a8321a', helmet: '#ff6b6b', helmetDark: '#c0392b', lamp: '#ffe0c8', lampCore: '#ff8c00', hatStyle: 'bandana', pickaxe: 'copper', pickaxeStyle: 'axe', backpack: true, backpackColor: '#a8321a' } },
  { id: 'cos_suit_frost', name: 'Frost Suit', kind: 'suit', rarity: 'common', price: 120, currency: 'coins', unlock: { type: 'coins', value: 120 }, unlockRule: 'Buy for 120 coins', colors: { skin: '#d4a574', suit: '#6bcfff', suitDark: '#2980b9', helmet: '#bfe7ff', helmetDark: '#00e5ff', lamp: '#ffffff', lampCore: '#bfe7ff', hatStyle: 'cap', pickaxe: 'crystal', pickaxeStyle: 'pointed', backpack: true, backpackColor: '#2980b9' } },
  { id: 'cos_suit_forest', name: 'Forest Suit', kind: 'suit', rarity: 'uncommon', price: 200, currency: 'coins', unlock: { type: 'coins', value: 200 }, unlockRule: 'Buy for 200 coins', colors: { skin: '#8d5524', suit: '#27ae60', suitDark: '#1e8449', helmet: '#7cff6b', helmetDark: '#27ae60', lamp: '#d6ffe0', lampCore: '#39ff14', hatStyle: 'beanie', pickaxe: 'emerald', pickaxeStyle: 'wide', backpack: true, backpackColor: '#1e8449' } },
  { id: 'cos_suit_shadow', name: 'Shadow Suit', kind: 'suit', rarity: 'uncommon', price: 200, currency: 'coins', unlock: { type: 'coins', value: 200 }, unlockRule: 'Buy for 200 coins', colors: { skin: '#3b2211', suit: '#1a1a1a', suitDark: '#000000', helmet: '#c084fc', helmetDark: '#8e44ad', lamp: '#d6d6ff', lampCore: '#9b59b6', hatStyle: 'fullhat', pickaxe: 'void', pickaxeStyle: 'classic', backpack: true, backpackColor: '#000000' } },
  // Crystal suits
  { id: 'cos_suit_crystal', name: 'Crystal Suit', kind: 'suit', rarity: 'rare', price: 8, currency: 'crystals', unlock: { type: 'crystals', value: 8 }, unlockRule: 'Buy for 8 crystals', colors: { skin: '#f2d6b3', suit: '#bfe7ff', suitDark: '#6bcfff', helmet: '#ffffff', helmetDark: '#bfe7ff', lamp: '#ffffff', lampCore: '#00e5ff', hatStyle: 'cap', pickaxe: 'crystal', pickaxeStyle: 'pointed', backpack: true, backpackColor: '#6bcfff' } },
  { id: 'cos_suit_void', name: 'Void Suit', kind: 'suit', rarity: 'rare', price: 12, currency: 'crystals', unlock: { type: 'crystals', value: 12 }, unlockRule: 'Buy for 12 crystals', colors: { skin: '#3b2211', suit: '#4a0e4e', suitDark: '#1a001a', helmet: '#ff00ff', helmetDark: '#8e44ad', lamp: '#ff66ff', lampCore: '#ff00ff', hatStyle: 'fullhat', pickaxe: 'void', pickaxeStyle: 'axe', backpack: true, backpackColor: '#1a001a' } },
  // Helmet
  { id: 'cos_helmet_neon', name: 'Neon Helmet', kind: 'helmet', rarity: 'uncommon', price: 60, currency: 'coins', unlock: { type: 'coins', value: 60 }, unlockRule: 'Buy for 60 coins', colors: { helmet: '#39ff14', helmetDark: '#27ae60', hatStyle: 'hardhat' } },
  { id: 'cos_helmet_crown', name: 'Crown Hat', kind: 'helmet', rarity: 'legendary', price: 0, currency: 'coins', unlock: { type: 'level', value: 10 }, unlockRule: 'Reach level 10', colors: { helmet: '#f5c518', helmetDark: '#d9a800', hatStyle: 'fullhat' } },
  // Lamp
  { id: 'cos_lamp_blue', name: 'Blue Lamp', kind: 'lamp', rarity: 'common', price: 40, currency: 'coins', unlock: { type: 'coins', value: 40 }, unlockRule: 'Buy for 40 coins', colors: { lamp: '#bfe7ff', lampCore: '#00e5ff' } },
  { id: 'cos_lamp_green', name: 'Green Lamp', kind: 'lamp', rarity: 'uncommon', price: 3, currency: 'crystals', unlock: { type: 'crystals', value: 3 }, unlockRule: 'Buy for 3 crystals', colors: { lamp: '#d6ffe0', lampCore: '#39ff14' } },
  // Pickaxe
  { id: 'cos_pick_neon', name: 'Neon Pickaxe', kind: 'pickaxe', rarity: 'uncommon', price: 50, currency: 'coins', unlock: { type: 'coins', value: 50 }, unlockRule: 'Buy for 50 coins', colors: { pickaxe: 'neon', pickaxeStyle: 'pointed' } },
  { id: 'cos_pick_sunset', name: 'Sunset Pickaxe', kind: 'pickaxe', rarity: 'rare', price: 6, currency: 'crystals', unlock: { type: 'crystals', value: 6 }, unlockRule: 'Buy for 6 crystals', colors: { pickaxe: 'sunset', pickaxeStyle: 'wide' } },
  { id: 'cos_pick_void', name: 'Void Pickaxe', kind: 'pickaxe', rarity: 'rare', price: 0, currency: 'coins', unlock: { type: 'achievement', value: 'ach_rocks_500' }, unlockRule: 'Unlock achievement Stone Veteran', colors: { pickaxe: 'void', pickaxeStyle: 'axe' } },
  // Backpack
  { id: 'cos_backpack_red', name: 'Red Backpack', kind: 'backpack', rarity: 'common', price: 30, currency: 'coins', unlock: { type: 'coins', value: 30 }, unlockRule: 'Buy for 30 coins', colors: { backpack: true, backpackColor: '#c0392b' } },
  { id: 'cos_backpack_none', name: 'No Backpack', kind: 'backpack', rarity: 'common', price: 0, currency: 'coins', unlock: { type: 'discovery', value: 'exp_end' }, unlockRule: 'Unlock discovery Expedition Log', colors: { backpack: false, backpackColor: '#3a2e24' } },
  { id: 'cos_backpack_gold', name: 'Gold Backpack', kind: 'backpack', rarity: 'legendary', price: 0, currency: 'coins', unlock: { type: 'level', value: 20 }, unlockRule: 'Reach level 20', colors: { backpack: true, backpackColor: '#d9a800' } },
]);

export function getCosmetic(id) {
  return COSMETICS.find((c) => c.id === id) || null;
}

export function unlockMet(state, item) {
  const s = state && typeof state === 'object' ? state : {};
  const u = item && item.unlock ? item.unlock : {};
  switch (u.type) {
    case 'coins':
    case 'crystals':
      return true;
    case 'level':
      return Number(economy.getLevelInfo(s).level) >= Number(u.value);
    case 'tier':
      return Number(s.bestTier || 0) >= Number(u.value);
    case 'achievement':
      return !!(s.achievements && s.achievements.unlocked && s.achievements.unlocked[u.value]);
    case 'discovery':
      return !!(s.discoveries && s.discoveries.found && s.discoveries.found[u.value]);
    default:
      return false;
  }
}

export function isOwned(state, item) {
  const it = typeof item === 'string' ? getCosmetic(item) : item;
  if (!it) return false;
  const s = state && typeof state === 'object' ? state : {};
  const u = it.unlock || {};
  if (u.type !== 'coins' && u.type !== 'crystals') return unlockMet(s, it);
  return economy.hasTransaction(s, 'cosmetic:' + it.id);
}

export function buyCosmetic(state, id) {
  const item = getCosmetic(id);
  if (!item) return { ok: false, error: 'not-found' };
  const s = state;
  if (!unlockMet(s, item)) return { ok: false, error: 'locked' };
  if (isOwned(s, item)) return { ok: true, duplicate: true, id };
  const txId = 'cosmetic:' + item.id;
  let res;
  if (item.currency === 'crystals') res = economy.spendCrystals(s, item.price, 'cosmetic', txId);
  else res = economy.spendCoins(s, item.price, 'cosmetic', txId);
  if (!res.ok) return { ok: false, error: res.error || 'insufficient' };
  if (!s.cosmetics || typeof s.cosmetics !== 'object') s.cosmetics = { owned: [], equipped: {} };
  if (!Array.isArray(s.cosmetics.owned)) s.cosmetics.owned = [];
  if (!s.cosmetics.owned.includes(item.id)) s.cosmetics.owned.push(item.id);
  if (!s.cosmetics.equipped || typeof s.cosmetics.equipped !== 'object') s.cosmetics.equipped = {};
  return { ok: true, id };
}

export function equipCosmetic(state, id) {
  const item = getCosmetic(id);
  if (!item) return { ok: false, error: 'not-found' };
  const s = state;
  if (!isOwned(s, item)) return { ok: false, error: 'not-owned' };
  if (!s.cosmetics || typeof s.cosmetics !== 'object') s.cosmetics = { owned: [], equipped: {} };
  if (!s.cosmetics.equipped || typeof s.cosmetics.equipped !== 'object') s.cosmetics.equipped = {};
  s.cosmetics.equipped[item.kind] = item.id;
  // Apply colors to the live save so the render code reads them.
  if (item.colors && typeof item.colors === 'object') {
    if (!s.colors || typeof s.colors !== 'object') s.colors = {};
    Object.assign(s.colors, item.colors);
  }
  return { ok: true, id };
}

export function equippedCosmetic(state, kind) {
  const s = state && typeof state === 'object' ? state : {};
  const id = s.cosmetics && s.cosmetics.equipped ? s.cosmetics.equipped[kind] : null;
  return id ? getCosmetic(id) : null;
}
