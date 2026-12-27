import test from 'node:test';
import assert from 'node:assert/strict';
import * as upgrades from '../src/engine/upgrades.js';
import { createState, step, rockHpAt } from '../src/engine/engine.js';
import { T } from '../src/engine/gen.js';
import { CONFIG } from '../src/engine/config.js';
import * as economy from '../src/app/economy.js';
import * as store from '../src/app/store.js';

function makeStorage(initial) {
  const data = new Map();
  if (initial !== undefined) data.set('vein:v1', initial);
  return {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); },
  };
}

function flat(events) {
  return Array.isArray(events) ? events : [];
}

test('upgrades: price and effect tables are consistent for all 6 x 5 levels', () => {
  assert.equal(upgrades.UPGRADE_IDS.length, 6);
  assert.equal(upgrades.MAX_UPGRADE_LEVEL, 5);
  for (const id of upgrades.UPGRADE_IDS) {
    const meta = upgrades.UPGRADE_META[id];
    assert.ok(meta && meta.name && meta.icon, id + ' meta');
    const prices = upgrades.PRICE_TABLE[id];
    assert.equal(prices.length, 5, id + ' has 5 prices');
    let last = 0;
    for (let i = 0; i < 5; i++) {
      assert.ok(Number.isInteger(prices[i]) && prices[i] > last, id + ' price ' + (i + 1));
      last = prices[i];
      assert.equal(upgrades.priceFor(id, i), prices[i], id + ' priceFor ' + (i + 1));
    }
    assert.equal(upgrades.priceFor(id, 5), 0, id + ' no price when maxed');
    const table = upgrades.EFFECT_TABLE[id];
    assert.equal(table.length, 5, id + ' has 5 effect levels');
    for (let lvl = 0; lvl <= 5; lvl++) {
      const eff = upgrades.effectAt(id, lvl);
      assert.ok(eff !== undefined && eff !== null, id + ' effect at ' + lvl);
      const text = upgrades.effectText(id, lvl);
      assert.ok(typeof text === 'string' && text.length > 3, id + ' text at ' + lvl);
      if (lvl < 5) {
        assert.notEqual(upgrades.effectText(id, lvl + 1), text, id + ' next effect differs at ' + lvl);
      }
    }
  }
  // Monotonic effect curves for each upgrade.
  for (const id of ['pickaxe', 'energy', 'backpack', 'hardness', 'gems']) {
    let last = upgrades.effectAt(id, 0);
    for (let lvl = 1; lvl <= 5; lvl++) {
      const v = upgrades.effectAt(id, lvl);
      assert.ok(v > last, id + ' level ' + lvl + ' improves');
      last = v;
    }
  }
  let lastR = 0;
  let lastD = 1;
  for (let lvl = 1; lvl <= 5; lvl++) {
    const v = upgrades.effectAt('lamp', lvl);
    assert.ok(v.radius > lastR, 'lamp radius grows');
    assert.ok(v.darkFactor < lastD, 'lamp dark time shrinks');
    lastR = v.radius;
    lastD = v.darkFactor;
  }
  // Effect texts show plain short numbers.
  assert.equal(upgrades.effectText('pickaxe', 0), '0 coins per cracked rock');
  assert.equal(upgrades.effectText('pickaxe', 2), '+2 coins per cracked rock');
  assert.equal(upgrades.effectText('energy', 0), 'Start energy: 50');
  assert.equal(upgrades.effectText('energy', 1), 'Start energy: 56');
  assert.equal(upgrades.effectText('backpack', 0), 'Max energy: 100');
  assert.equal(upgrades.effectText('backpack', 1), 'Max energy: 110');
  assert.equal(upgrades.effectText('gems', 0), 'Gem value: ×1.0');
  assert.equal(upgrades.effectText('gems', 5), 'Gem value: ×1.5');
  assert.equal(upgrades.effectText('hardness', 0), 'Deep rock hits per tap: 1');
  assert.equal(upgrades.effectText('lamp', 0), 'No lamp light · Dark time 100%');
  assert.match(upgrades.effectText('lamp', 1), /Light 3 rows · Dark time 90%/);
});

test('upgrades: purchase deducts once and grants exactly one level (repeat tap, reload)', () => {
  const state = { economy: economy.defaultEconomy(), upgrades: upgrades.defaultUpgrades() };
  economy.addCoins(state, 200, 'seed', 'seed-coins');
  const spend = (price, txId) => economy.spendCoins(state, price, 'upgrade', txId);
  const first = upgrades.buyUpgrade(state.upgrades, 'pickaxe', 0, spend);
  assert.equal(first.ok, true);
  assert.equal(first.level, 1);
  assert.equal(first.price, upgrades.PRICE_TABLE.pickaxe[0]);
  assert.equal(state.upgrades.pickaxe, 1);
  assert.equal(economy.getCoins(state), 200 - first.price);
  const txCount = economy.getHistory(state).length;
  // Repeated tap with the same card level is stale: no second spend, no second level.
  const again = upgrades.buyUpgrade(state.upgrades, 'pickaxe', 0, spend);
  assert.equal(again.ok, false);
  assert.equal(again.error, 'stale');
  assert.equal(state.upgrades.pickaxe, 1);
  assert.equal(economy.getCoins(state), 200 - first.price);
  assert.equal(economy.getHistory(state).length, txCount);
  // Reload after purchase keeps level and balance, and the tx id is only once.
  const reloaded = JSON.parse(JSON.stringify(state));
  reloaded.upgrades = upgrades.sanitizeUpgrades(reloaded.upgrades);
  assert.equal(reloaded.upgrades.pickaxe, 1);
  assert.equal(economy.getCoins(reloaded), 200 - first.price);
  assert.equal(economy.getHistory(reloaded).filter((t) => t.id === 'upgrade:pickaxe:1').length, 1);
  // Even if the level were rolled back, the stable tx id blocks a second payment.
  const dup = economy.spendCoins(reloaded, first.price, 'upgrade', 'upgrade:pickaxe:1');
  assert.equal(dup.ok, false);
  assert.equal(dup.error, 'duplicate');
  assert.equal(economy.getCoins(reloaded), 200 - first.price);
  // The next level needs the next level displayed and the next price.
  const second = upgrades.buyUpgrade(reloaded.upgrades, 'pickaxe', 1, (p, tx) => economy.spendCoins(reloaded, p, 'upgrade', tx));
  assert.equal(second.ok, true);
  assert.equal(reloaded.upgrades.pickaxe, 2);
  assert.equal(economy.getCoins(reloaded), 200 - first.price - upgrades.PRICE_TABLE.pickaxe[1]);
});

test('upgrades: an unaffordable purchase changes nothing', () => {
  const state = { economy: economy.defaultEconomy(), upgrades: upgrades.defaultUpgrades() };
  economy.addCoins(state, 10, 'seed', 'seed-coins');
  const before = JSON.stringify(state);
  const res = upgrades.buyUpgrade(state.upgrades, 'pickaxe', 0, (price, txId) => economy.spendCoins(state, price, 'upgrade', txId));
  assert.equal(res.ok, false);
  assert.equal(res.error, 'insufficient');
  assert.equal(JSON.stringify(state), before, 'no level, no coins, no tx change');
  assert.equal(state.upgrades.pickaxe, 0);
  assert.equal(economy.getCoins(state), 10);
  assert.equal(economy.getHistory(state).length, 1);
});

test('upgrades: maxed level refuses further purchase', () => {
  const state = { economy: economy.defaultEconomy(), upgrades: upgrades.defaultUpgrades() };
  economy.addCoins(state, 5000, 'seed', 'seed-coins');
  const spend = (price, txId) => economy.spendCoins(state, price, 'upgrade', txId);
  // Buy level 4 then level 5, then refuse.
  state.upgrades.energy = 4;
  const last = upgrades.buyUpgrade(state.upgrades, 'energy', 4, spend);
  assert.equal(last.ok, true);
  assert.equal(state.upgrades.energy, 5);
  const coins = economy.getCoins(state);
  const txCount = economy.getHistory(state).length;
  const refused = upgrades.buyUpgrade(state.upgrades, 'energy', 5, spend);
  assert.equal(refused.ok, false);
  assert.equal(refused.error, 'maxed');
  assert.equal(state.upgrades.energy, 5);
  assert.equal(economy.getCoins(state), coins);
  assert.equal(economy.getHistory(state).length, txCount);
  assert.equal(upgrades.priceFor('energy', 5), 0);
});

// Helper: break the rock at row 1, col 3 from the start position and return all step events.
function breakRock(mods) {
  const tileAt = (seed, row, col) => (row === 1 && col === 3 ? T.ROCK : (row === 1 ? T.EMPTY : T.DIRT));
  const st = createState('upg-rock', tileAt, mods);
  st.energy = 100;
  const evs = [];
  for (let i = 0; i < 8 && st.row < 1; i++) evs.push(...flat(step(st, 2)));
  return { st, evs };
}

test('upgrade pickaxe: engine counts ore per cracked rock and sets the mod', () => {
  const base = breakRock(null);
  assert.equal(base.st.row, 1, 'rock broken in base run');
  assert.equal(base.evs.some((e) => e.type === 'ore'), false, 'base has no ore');
  for (let lvl = 1; lvl <= 5; lvl++) {
    const mods = upgrades.expeditionMods({ ...upgrades.defaultUpgrades(), pickaxe: lvl });
    assert.equal(mods.orePerCrack, upgrades.EFFECT_TABLE.pickaxe[lvl - 1]);
    const run = breakRock(mods);
    const ore = run.evs.filter((e) => e.type === 'ore');
    assert.equal(ore.length, 1, 'one ore event per cracked rock at level ' + lvl);
    assert.equal(ore[0].amount, lvl, 'ore amount equals level');
    assert.equal(ore[0].key, 1 * CONFIG.cols + 3);
    assert.equal(run.evs.some((e) => e.type === 'rockHit' && e.hits >= e.hp), true);
  }
});

test('upgrade energy: engine starts with more energy', () => {
  const base = createState('upg-energy', (s, r, c) => T.DIRT, null);
  assert.equal(base.energy, CONFIG.energyStart);
  for (let lvl = 1; lvl <= 5; lvl++) {
    const mods = upgrades.expeditionMods({ ...upgrades.defaultUpgrades(), energy: lvl });
    const st = createState('upg-energy', (s, r, c) => T.DIRT, mods);
    const expect = upgrades.EFFECT_TABLE.energy[lvl - 1];
    assert.equal(st.energy, expect, 'level ' + lvl);
    assert.ok(st.energy > base.energy);
    assert.equal(upgrades.effectText('energy', lvl), 'Start energy: ' + expect);
  }
});

test('upgrade backpack: engine max energy and battery cap change', () => {
  const tileAt = (seed, row, col) => (row === 1 && col === 3 ? T.BATTERY : T.DIRT);
  const base = createState('upg-bag', tileAt, null);
  base.energy = 90;
  step(base, 2);
  assert.equal(base.energy, 100, 'base battery caps at 100');
  for (let lvl = 1; lvl <= 5; lvl++) {
    const mods = upgrades.expeditionMods({ ...upgrades.defaultUpgrades(), backpack: lvl });
    const st = createState('upg-bag', tileAt, mods);
    const expect = upgrades.EFFECT_TABLE.backpack[lvl - 1];
    assert.equal(st.energyMax, expect, 'level ' + lvl);
    st.energy = 90;
    step(st, 2);
    assert.equal(st.energy, Math.min(expect, 90 - 1 + CONFIG.batteryGain), 'battery uses new cap');
    assert.ok(st.energy > 100);
  }
});

test('upgrade hardness: deep rock effort per tap changes in the engine', () => {
  const tileAt = (seed, row, col) => (row === 13 && col === 3 ? T.ROCK : (row >= 13 ? T.DIRT : T.DIRT));
  const hp = rockHpAt('upg-deep', 13, 3);
  assert.ok(hp >= 2 && hp <= 4);
  function hitOnce(mods) {
    const st = createState('upg-deep', tileAt, mods);
    st.row = 12; st.col = 3; st.depth = 12; st.energy = 100;
    const ev = flat(step(st, 2));
    return { st, hit: ev.find((e) => e.type === 'rockHit') };
  }
  const base = hitOnce(null);
  assert.equal(base.hit.hits, 1, 'base deep rock takes one hit progress');
  for (let lvl = 1; lvl <= 5; lvl++) {
    const mods = upgrades.expeditionMods({ ...upgrades.defaultUpgrades(), hardness: lvl });
    assert.equal(mods.deepRockPower, upgrades.EFFECT_TABLE.hardness[lvl - 1] - 1);
    const run = hitOnce(mods);
    const expectHits = Math.min(hp, 1 + mods.deepRockPower);
    assert.equal(run.hit.hits, expectHits, 'level ' + lvl + ' deep hit progress');
    assert.ok(run.hit.hits > base.hit.hits, 'level ' + lvl + ' beats base');
    if (expectHits >= hp) assert.equal(run.st.row, 13, 'deep rock breaks in one tap');
  }
  // Shallow rock (zone 0) is unchanged by the deep-rock upgrade.
  const shallowAt = (seed, row, col) => (row === 1 && col === 3 ? T.ROCK : T.DIRT);
  const mods = upgrades.expeditionMods({ ...upgrades.defaultUpgrades(), hardness: 5 });
  const sh = createState('upg-shallow', shallowAt, mods);
  const shEv = flat(step(sh, 2)).find((e) => e.type === 'rockHit');
  assert.equal(shEv.hits, 1, 'zone 0 rock not affected');
});

test('upgrade gems: engine gem score changes with the multiplier', () => {
  const tileAt = (seed, row, col) => (row === 1 && col === 3 ? T.GEM0 : T.DIRT);
  function gemAtLen5(mods) {
    const st = createState('upg-gem', tileAt, mods);
    st.chain = { color: 0, len: 4, value: 0 };
    const ev = flat(step(st, 2));
    const g = ev.find((e) => e.type === 'gem');
    return g.pts;
  }
  const base = gemAtLen5(null);
  assert.equal(base, 10, 'len 5 chain = 10 base points');
  for (let lvl = 1; lvl <= 5; lvl++) {
    const mods = upgrades.expeditionMods({ ...upgrades.defaultUpgrades(), gems: lvl });
    const pct = upgrades.EFFECT_TABLE.gems[lvl - 1];
    assert.equal(mods.gemPct, pct);
    const pts = gemAtLen5(mods);
    assert.equal(pts, Math.round(10 * pct / 100), 'level ' + lvl);
    assert.ok(pts > base, 'level ' + lvl + ' gem value changes');
  }
});

test('upgrade lamp: engine and dark-time values change the light radius and dark time', () => {
  const base = createState('upg-lamp', (s, r, c) => T.DIRT, null);
  assert.equal(base.lampTiles, 0, 'base has no lamp radius');
  assert.equal(upgrades.darkDurationFor(10000, 0), 10000);
  for (let lvl = 1; lvl <= 5; lvl++) {
    const mods = upgrades.expeditionMods({ ...upgrades.defaultUpgrades(), lamp: lvl });
    const st = createState('upg-lamp', (s, r, c) => T.DIRT, mods);
    const eff = upgrades.EFFECT_TABLE.lamp[lvl - 1];
    assert.equal(st.lampTiles, eff.radius, 'level ' + lvl + ' light radius in state');
    assert.equal(st.mods.darkFactor, eff.darkFactor);
    assert.equal(upgrades.darkDurationFor(10000, lvl), Math.round(10000 * eff.darkFactor));
    assert.ok(upgrades.darkDurationFor(10000, lvl) < 10000, 'dark time closes faster');
  }
});

test('upgrades: Daily Mine path without mods stays at ruleVersion 77 values', () => {
  const st = createState('vein1|daily|check');
  assert.equal(st.mods, null);
  assert.equal(st.energy, CONFIG.energyStart);
  assert.equal(st.energyMax, CONFIG.energyMax);
  assert.equal(st.lampTiles, 0);
  // Even with all upgrades owned, no mods means base behaviour.
  const all = { pickaxe: 5, energy: 5, lamp: 5, backpack: 5, hardness: 5, gems: 5 };
  assert.equal(upgrades.expeditionMods(all).orePerCrack, 5);
  const baseRun = breakRock(null);
  assert.equal(baseRun.evs.some((e) => e.type === 'ore'), false);
});

test('upgrades: old-save migration adds zero upgrades and sanitizes bad values', () => {
  const old = JSON.stringify({
    pid: '11111111-2222-4333-8444-555555555555',
    country: 'US',
    tutorialDone: true,
    ore: 12,
    record: { bestScore: 55, bestDepth: 210, bestChain: 9 },
    chaseRecord: { bestScore: 12, bestDepth: 25, bestChain: 5 },
    colors: { skin: '#112233' },
    days: { '2026-12-26': { salt: 3, best: 55, submitted: true, attempts: [{ moves: '4.AA', score: 55, depth: 4, longest: 3, runId: 'run-keep-0001' }] } },
  });
  global.localStorage = makeStorage(old);
  const s = store.load();
  assert.equal(s.saveVersion, 2);
  assert.equal(s.record.bestScore, 55);
  assert.equal(s.chaseRecord.bestScore, 12);
  assert.equal(s.colors.skin, '#112233');
  assert.equal(s.days['2026-12-26'].attempts[0].runId, 'run-keep-0001');
  assert.equal(economy.getCoins(s), 12);
  assert.deepEqual(s.upgrades, upgrades.defaultUpgrades(), 'old save gets zero upgrades');
  // Save then reload keeps purchases in the same existing save.
  s.upgrades = { ...s.upgrades, energy: 2, lamp: 1 };
  store.save(s);
  const s2 = store.load();
  assert.equal(s2.upgrades.energy, 2);
  assert.equal(s2.upgrades.lamp, 1);
  assert.equal(s2.ore, 12, 'old ore field still kept');
  // Bad values are clamped or zeroed.
  global.localStorage = makeStorage(JSON.stringify({ pid: 'p', upgrades: { pickaxe: 99, energy: -3, lamp: 'x', backpack: 2.7, hardness: null, gems: 4 } }));
  const s3 = store.load();
  assert.equal(s3.upgrades.pickaxe, 5);
  assert.equal(s3.upgrades.energy, 0);
  assert.equal(s3.upgrades.lamp, 0);
  assert.equal(s3.upgrades.backpack, 2);
  assert.equal(s3.upgrades.hardness, 0);
  assert.equal(s3.upgrades.gems, 4);
  delete global.localStorage;
});
