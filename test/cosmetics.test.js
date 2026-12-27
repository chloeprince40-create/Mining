import assert from 'node:assert/strict';
import test from 'node:test';

import * as cosmetics from '../src/engine/cosmetics.js';
import * as economy from '../src/app/economy.js';
import * as store from '../src/app/store.js';
import * as shareCard from '../src/app/shareCard.js';

const VALID_KINDS = new Set(['suit', 'helmet', 'lamp', 'pickaxe', 'backpack']);
const VALID_UNLOCK_TYPES = new Set(['coins', 'crystals', 'level', 'tier', 'achievement', 'discovery']);

test('cosmetics: table has 20 unique items with valid kinds, prices and unlocks', () => {
  assert.equal(cosmetics.COSMETICS.length, 20);
  const ids = cosmetics.COSMETICS.map((c) => c.id);
  assert.equal(new Set(ids).size, 20);
  for (const item of cosmetics.COSMETICS) {
    assert.ok(VALID_KINDS.has(item.kind), item.id + ' bad kind');
    assert.equal(typeof item.id, 'string');
    assert.equal(typeof item.name, 'string');
    assert.ok(Number.isFinite(item.price) && item.price >= 0 && item.price <= economy.MAX_AMOUNT);
    assert.ok(item.unlock && VALID_UNLOCK_TYPES.has(item.unlock.type), item.id + ' bad unlock');
    assert.equal(typeof item.unlockRule, 'string');
  }
});

test('cosmetics: buying charges once and a repeat buys nothing', () => {
  const state = { coins: 1000, crystals: 0 };
  const item = cosmetics.COSMETICS.find((c) => c.currency === 'coins' && c.price > 0);
  const first = cosmetics.buyCosmetic(state, item.id);
  assert.equal(first.ok, true);
  const coinsAfter = economy.getCoins(state);
  const second = cosmetics.buyCosmetic(state, item.id);
  assert.equal(second.ok, true);
  assert.equal(second.duplicate, true);
  assert.equal(economy.getCoins(state), coinsAfter);
  assert.equal(cosmetics.isOwned(state, item), true);
});

test('cosmetics: unaffordable and locked items change nothing', () => {
  const broke = { coins: 0, crystals: 0 };
  const purchasable = cosmetics.COSMETICS.find((c) => c.currency === 'coins' && c.price > 0);
  const beforeCoins = economy.getCoins(broke);
  const r1 = cosmetics.buyCosmetic(broke, purchasable.id);
  assert.equal(r1.ok, false);
  assert.equal(economy.getCoins(broke), beforeCoins);
  assert.equal(cosmetics.isOwned(broke, purchasable), false);

  const lockedState = { coins: 10000, crystals: 0, level: 1, bestTier: 0 };
  const locked = cosmetics.COSMETICS.find((c) => c.unlock.type === 'level' && c.unlock.value > 1);
  const r2 = cosmetics.buyCosmetic(lockedState, locked.id);
  assert.equal(r2.ok, false);
  assert.equal(r2.error, 'locked');
  assert.equal(cosmetics.isOwned(lockedState, locked), false);
});

test('cosmetics: equip persists across reload and fresh save uses default look', () => {
  const state = { coins: 1000, crystals: 0 };
  const item = cosmetics.COSMETICS.find((c) => c.currency === 'coins' && c.price > 0);
  cosmetics.buyCosmetic(state, item.id);
  const eq = cosmetics.equipCosmetic(state, item.id);
  assert.equal(eq.ok, true);
  const reloaded = store.migrate(JSON.parse(JSON.stringify(state)));
  assert.equal(reloaded.cosmetics.equipped[item.kind], item.id);
  assert.equal(cosmetics.isOwned(reloaded, item), true);

  const fresh = store.migrate({});
  assert.deepEqual(fresh.cosmetics.equipped, {});
  assert.equal(fresh.colors.hatStyle, 'hardhat');
});

test('cosmetics: render values change when a cosmetic is equipped', () => {
  const state = { coins: 1000, crystals: 0 };
  const item = cosmetics.COSMETICS.find((c) => c.kind === 'helmet' && c.unlock.type === 'coins');
  cosmetics.buyCosmetic(state, item.id);
  const before = state.colors && state.colors.helmet;
  cosmetics.equipCosmetic(state, item.id);
  assert.notEqual(state.colors.helmet, before);
  assert.equal(state.colors.hatStyle, item.colors.hatStyle);
});

test('share card: builder is 1080x1080 with real values and omits empty name', () => {
  const card = shareCard.buildShareCard({ mode: 'Daily', depth: 120, score: 999, level: 7, name: '' });
  assert.equal(card.width, 1080);
  assert.equal(card.height, 1080);
  assert.equal(card.mode, 'Daily');
  assert.equal(card.depth, 120);
  assert.equal(card.score, 999);
  assert.equal(card.level, 7);
  assert.equal(card.name, '');
});

test('share card: fallback is used when navigator.share is missing', async () => {
  const previous = globalThis.navigator;
  delete globalThis.navigator;
  try {
    const result = await shareCard.shareCardResult({ mode: 'Run', depth: 10, score: 5, level: 2 });
    assert.equal(result, 'downloaded');
  } finally {
    if (previous) globalThis.navigator = previous;
  }
});
