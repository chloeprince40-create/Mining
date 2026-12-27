import test from 'node:test';
import assert from 'node:assert/strict';
import * as discoveries from '../src/engine/discoveries.js';
import { createState, step } from '../src/engine/engine.js';
import { T } from '../src/engine/gen.js';
import * as economy from '../src/app/economy.js';
import * as store from '../src/app/store.js';
import * as collectionView from '../src/app/collectionView.js';
import * as missionView from '../src/app/missionView.js';
import { hasIcon } from '../src/app/icons.js';

function makeStorage(initial) {
  const data = new Map();
  if (initial !== undefined) data.set('vein:v1', initial);
  return {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); },
  };
}

function fresh() {
  const state = { economy: economy.defaultEconomy(), discoveries: discoveries.defaultDiscoveries() };
  const grant = (prefix, reward, reason) => economy.grantReward(state, reward, reason, prefix);
  return { state, disc: state.discoveries, grant };
}

function flat(events) {
  return Array.isArray(events) ? events : [];
}

function txIds(state) {
  return economy.getHistory(state).map((t) => t.id);
}

// Build the real event shape that satisfies a discovery's own rule.
function satisfyingEvent(def) {
  const ev = { type: def.on };
  if (def.when) {
    for (const k of Object.keys(def.when)) ev[k] = def.when[k] === true ? true : def.when[k];
  }
  if (def.min) {
    for (const k of Object.keys(def.min)) ev[k] = def.min[k];
  }
  if (def.statAtLeast && def.statAtLeast.depthMaxM != null) ev.depthM = def.statAtLeast.depthMaxM;
  if (def.id === 'geode_deep') ev.depthM = 100;
  if (def.id === 'exp_treasure_find') ev.expedition = true;
  return ev;
}

test('discoveries: table is consistent (ids, categories, rarities, rewards, icons)', () => {
  assert.ok(discoveries.DISCOVERY_TOTAL >= 40, 'at least 40 discoveries');
  assert.equal(discoveries.DISCOVERY_TOTAL, 55);
  assert.equal(discoveries.DISCOVERIES.length, discoveries.DISCOVERY_TOTAL);
  const catIds = discoveries.DISCOVERY_CATEGORIES.map((c) => c.id);
  assert.equal(catIds.length, 6);
  assert.equal(new Set(catIds).size, 6);
  const ids = new Set();
  const perCat = {};
  for (const d of discoveries.DISCOVERIES) {
    assert.ok(typeof d.id === 'string' && d.id.length > 2, 'id ' + d.id);
    assert.equal(ids.has(d.id), false, 'unique id ' + d.id);
    ids.add(d.id);
    assert.ok(catIds.includes(d.category), d.id + ' valid category');
    perCat[d.category] = (perCat[d.category] || 0) + 1;
    assert.ok(discoveries.DISCOVERY_RARITIES.includes(d.rarity), d.id + ' valid rarity');
    assert.ok(discoveries.RARITY_LABEL[d.rarity], d.id + ' rarity label');
    assert.ok(typeof d.name === 'string' && d.name.length >= 3 && d.name.length <= 28, d.id + ' name');
    assert.ok(typeof d.desc === 'string' && d.desc.length >= 8 && d.desc.length <= 80, d.id + ' desc');
    assert.ok(typeof d.hint === 'string' && d.hint.length >= 4 && d.hint.length <= 60, d.id + ' hint');
    assert.notEqual(d.hint, d.desc, d.id + ' hint is not the description');
    assert.equal(hasIcon(d.icon), true, d.id + ' icon exists: ' + d.icon);
    assert.ok(typeof d.on === 'string' && d.on.length > 2, d.id + ' real event');
    const r = d.reward;
    assert.ok(Number.isInteger(r.coins) && r.coins >= 10 && r.coins <= 300, d.id + ' coin reward');
    assert.ok(Number.isInteger(r.xp) && r.xp >= 0 && r.xp <= 100, d.id + ' xp reward');
    assert.ok(Number.isInteger(r.crystals) && r.crystals >= 0 && r.crystals <= 1, d.id + ' crystal reward');
    assert.ok(r.coins < economy.MAX_AMOUNT && r.xp < economy.MAX_AMOUNT, d.id + ' within economy limits');
    if (d.rarity === 'legendary') assert.ok(r.coins >= 100, d.id + ' legendary reward feels rare');
  }
  for (const c of catIds) assert.ok(perCat[c] >= 8, 'category ' + c + ' has 8+ discoveries');
  const names = discoveries.DISCOVERIES.map((d) => d.name);
  assert.equal(new Set(names).size, names.length, 'names are unique');
  // Legendary colour is a named token (gold/legendary) and every fan rarity has a label.
  assert.equal(discoveries.RARITY_LABEL.legendary, 'Legendary');
  assert.equal(discoveries.RARITY_LABEL.common, 'Common');
});

test('discoveries: every discovery unlocks from its real event and pays once', () => {
  for (const def of discoveries.DISCOVERIES) {
    const { state, disc, grant } = fresh();
    const ev = satisfyingEvent(def);
    // Set cumulative counters just below the threshold so this event crosses it.
    if (def.statAtLeast) {
      for (const k of Object.keys(def.statAtLeast)) {
        if (k === 'depthMaxM') continue;
        const need = def.statAtLeast[k];
        disc.stats[k] = Math.max(0, need - 1);
      }
    }
    const res = discoveries.applyDiscoveryEvent(disc, ev, '2026-12-27', grant);
    assert.ok(res.unlocked.includes(def.id), def.id + ' unlocks from ' + JSON.stringify(ev));
    const found = disc.found[def.id];
    assert.ok(found && found.count >= 1 && found.first === '2026-12-27', def.id + ' found record');
    const hist = economy.getHistory(state);
    const coinTx = hist.filter((t) => t.id === 'discovery:' + def.id + ':coins');
    assert.equal(coinTx.length, 1, def.id + ' coin reward paid once with its stable tx id');
    assert.equal(coinTx[0].amount, def.reward.coins, def.id + ' coin reward amount');
    if (def.reward.crystals) {
      const cryTx = hist.filter((t) => t.id === 'discovery:' + def.id + ':crystals');
      assert.equal(cryTx.length, 1, def.id + ' crystal reward paid once');
      assert.equal(cryTx[0].amount, def.reward.crystals, def.id + ' crystal reward amount');
    }
  }
});

test('discoveries: real engine events feed the rules (rock, hard rock, gem chain, geode, item)', () => {
  // Shallow rock break: real rockHit carries hard=false and unlocks First Crack, not Hard Case.
  const rockAt = (tile) => (seed, row, col) => (row === 1 && col === 3 ? tile : T.DIRT);
  {
    const st = createState('disc-rock', rockAt(T.ROCK));
    st.energy = 100;
    let broke = null;
    for (let i = 0; i < 10 && !broke; i++) {
      const ev = flat(step(st, 2));
      const rh = ev.find((e) => e.type === 'rockHit' && e.hits >= e.hp);
      if (rh) broke = rh;
    }
    assert.ok(broke, 'rock broke');
    assert.equal(broke.hard, false, 'shallow rock is not hard');
    const { state, disc, grant } = fresh();
    const res = discoveries.applyDiscoveryEvent(disc, { type: 'rock_break', hard: broke.hard, depthRow: Math.max(st.depth || 0, 1) }, '2026-12-27', grant);
    assert.ok(res.unlocked.includes('rock_first'));
    assert.equal(res.unlocked.includes('rock_hard'), false);
    assert.equal(economy.getCoins(state), 10);
  }
  // Hard rock: engine event has hard=true and unlocks Hard Case too.
  {
    const st = createState('disc-hard', rockAt(T.HARDROCK));
    st.energy = 100;
    let broke = null;
    for (let i = 0; i < 14 && !broke; i++) {
      const ev = flat(step(st, 2));
      const rh = ev.find((e) => e.type === 'rockHit' && e.hits >= e.hp);
      if (rh) broke = rh;
    }
    assert.ok(broke, 'hard rock broke');
    assert.equal(broke.hard, true, 'hard rock flagged');
    const { disc, grant } = fresh();
    const res = discoveries.applyDiscoveryEvent(disc, { type: 'rock_break', hard: broke.hard, depthRow: 1 }, '2026-12-27', grant);
    assert.ok(res.unlocked.includes('rock_hard'));
    assert.equal(disc.stats.hardRocksBroken, 1);
  }
  // Ruby chain of 5 from a real engine gem event (color 0, len 5).
  {
    const st = createState('disc-gem', rockAt(T.GEM0));
    st.chain = { color: 0, len: 4, value: 0 };
    const gem = flat(step(st, 2)).find((e) => e.type === 'gem');
    assert.ok(gem && gem.color === 0 && gem.len === 5);
    const { disc, grant } = fresh();
    const res = discoveries.applyDiscoveryEvent(disc, { type: 'gem', color: gem.color, len: gem.len, pts: gem.pts }, '2026-12-27', grant);
    assert.ok(res.unlocked.includes('gem_first'));
    assert.ok(res.unlocked.includes('gem_ruby'));
    assert.ok(res.unlocked.includes('gem_chain5'));
    assert.equal(res.unlocked.includes('gem_sapphire'), false);
  }
  // Sapphire chain of 10 from a real engine gem event (color 1, len 10).
  {
    const st = createState('disc-gem-b', rockAt(T.GEM1));
    st.chain = { color: 1, len: 9, value: 0 };
    const gem = flat(step(st, 2)).find((e) => e.type === 'gem');
    assert.ok(gem && gem.color === 1 && gem.len === 10);
    const { disc, grant } = fresh();
    const res = discoveries.applyDiscoveryEvent(disc, { type: 'gem', color: gem.color, len: gem.len, pts: gem.pts }, '2026-12-27', grant);
    assert.ok(res.unlocked.includes('gem_sapphire'));
    assert.ok(res.unlocked.includes('gem_chain10'));
    assert.ok(res.unlocked.includes('gem_sapphire10'));
  }
  // Geode and shield item straight from engine tiles.
  {
    const st = createState('disc-geode', rockAt(T.GEODE));
    const ev = flat(step(st, 2));
    assert.ok(ev.some((e) => e.type === 'geode'));
    const { disc, grant } = fresh();
    const res = discoveries.applyDiscoveryEvent(disc, { type: 'geode', depthM: 5, expedition: false }, '2026-12-27', grant);
    assert.ok(res.unlocked.includes('geode_first'));
  }
  {
    const st = createState('disc-shield', rockAt(T.SHIELD));
    const ev = flat(step(st, 2));
    assert.ok(ev.some((e) => e.type === 'shield'));
    const { disc, grant } = fresh();
    const res = discoveries.applyDiscoveryEvent(disc, { type: 'item', item: 'shield' }, '2026-12-27', grant);
    assert.ok(res.unlocked.includes('item_shield'));
  }
});

test('discoveries: reward pays once across replays and reloads; count rises without pay', () => {
  const { state, disc, grant } = fresh();
  const ev = { type: 'ruby', color: 0, len: 1, pts: 10 };
  ev.type = 'gem';
  const first = discoveries.applyDiscoveryEvent(disc, ev, '2026-12-27', grant);
  assert.ok(first.unlocked.includes('gem_ruby'));
  const coins1 = economy.getCoins(state);
  const tx1 = txIds(state).filter((id) => id === 'discovery:gem_ruby:coins').length;
  assert.equal(tx1, 1);
  assert.equal(coins1, 25, 'First Spark + Ruby Red');
  // Replay the same event twice: count rises, no new payment.
  const r2 = discoveries.applyDiscoveryEvent(disc, ev, '2026-12-27', grant);
  const r3 = discoveries.applyDiscoveryEvent(disc, ev, '2026-12-27', grant);
  assert.deepEqual(r2.unlocked, []);
  assert.deepEqual(r3.unlocked, []);
  assert.equal(disc.found.gem_ruby.count, 3);
  assert.equal(economy.getCoins(state), coins1);
  assert.equal(txIds(state).filter((id) => id === 'discovery:gem_ruby:coins').length, 1);
  // Reload: sanitize keeps found/count/date; another replay still pays nothing.
  const reloaded = { economy: economy.sanitizeEconomy(JSON.parse(JSON.stringify(state.economy))), discoveries: discoveries.sanitizeDiscoveries(JSON.parse(JSON.stringify(disc))) };
  const g2 = (prefix, reward, reason) => economy.grantReward(reloaded, reward, reason, prefix);
  const r4 = discoveries.applyDiscoveryEvent(reloaded.discoveries, ev, '2026-12-27', g2);
  assert.deepEqual(r4.unlocked, []);
  assert.equal(reloaded.discoveries.found.gem_ruby.count, 4);
  assert.equal(reloaded.discoveries.found.gem_ruby.first, '2026-12-27');
  assert.equal(economy.getCoins(reloaded), coins1);
  // Even if the found flag were lost, the stable transaction id blocks a second payment.
  delete reloaded.discoveries.found.gem_ruby;
  const r5 = discoveries.applyDiscoveryEvent(reloaded.discoveries, ev, '2026-12-27', g2);
  assert.ok(r5.unlocked.includes('gem_ruby'), 'find is restored');
  assert.equal(economy.getCoins(reloaded), coins1, 'no double payment');
  assert.equal(txIds(reloaded).filter((id) => id === 'discovery:gem_ruby:coins').length, 1);
});

test('discoveries: silhouette and revealed state survive save and reload', () => {
  const disc = discoveries.defaultDiscoveries();
  const html0 = collectionView.collectionHtml({ found: disc.found, filter: 'all', coins: 0, crystals: 0 });
  assert.ok(html0.includes('0 / 55 found'));
  assert.ok(html0.includes('id="collectionBack"'));
  assert.equal((html0.match(/class="colTile /g) || []).length, 55, 'all 55 tiles render');
  assert.equal(html0.includes('is-found'), false, 'all tiles start as silhouettes');
  assert.equal(html0.includes('First Crack'), false, 'locked tiles show no name');
  assert.ok(html0.includes('>Common<') && html0.includes('>Rare<') && html0.includes('>Legendary<'), 'rarity text labels for colourblind players');
  assert.ok(html0.includes('data-col-tile="rock_first"'));
  assert.ok(html0.includes(' is-locked'), 'locked tile class');

  const { disc: disc2, grant } = fresh();
  discoveries.applyDiscoveryEvent(disc2, { type: 'rock_break', hard: false, depthRow: 1 }, '2026-12-27', grant);
  discoveries.applyDiscoveryEvent(disc2, { type: 'rock_break', hard: false, depthRow: 1 }, '2026-12-27', grant);
  const saved = JSON.parse(JSON.stringify(disc2));
  const reloaded = discoveries.sanitizeDiscoveries(saved);
  assert.equal(discoveries.foundCount(reloaded), 1);
  assert.equal(reloaded.found.rock_first.count, 2);
  const html1 = collectionView.collectionHtml({ found: reloaded.found, filter: 'all', coins: 10, crystals: 0 });
  assert.ok(html1.includes('1 / 55 found'));
  assert.equal((html1.match(/class="colTile /g) || []).length, 55);
  assert.ok(html1.includes('First Crack'), 'found tile shows its name');
  assert.ok(html1.includes('is-found'), 'found tile class');
  assert.ok(html1.includes('×2'), 'count shows on found tile');
  // Filter by category: Gemstones only.
  const gemsHtml = collectionView.collectionHtml({ found: reloaded.found, filter: 'gems', coins: 10, crystals: 0 });
  assert.equal((gemsHtml.match(/class="colTile /g) || []).length, 9, '9 gemstone tiles');
  assert.ok(gemsHtml.includes('data-col-tile="gem_first"'));
  assert.equal(gemsHtml.includes('data-col-tile="rock_first"'), false);
  assert.ok(gemsHtml.includes('data-col-filter="gems" aria-pressed="true"'));
  // Detail panel: found shows art, name, rarity, description, date and count.
  const foundDetail = collectionView.collectionHtml({ found: reloaded.found, selected: 'rock_first', coins: 10, crystals: 0 });
  assert.ok(foundDetail.includes('id="colDetail"'));
  assert.ok(foundDetail.includes('First Crack'));
  assert.ok(foundDetail.includes('Break your first rock.'));
  assert.ok(foundDetail.includes('First found 2026-12-27'));
  assert.ok(foundDetail.includes('×2'));
  assert.ok(foundDetail.includes('Common'));
  // Detail panel: locked shows only a hint, never the name or reward.
  const lockedDetail = collectionView.collectionHtml({ found: reloaded.found, selected: 'gem_first', coins: 10, crystals: 0 });
  assert.ok(lockedDetail.includes('Undiscovered'));
  assert.ok(lockedDetail.includes('Collect a gem.'));
  const lockedPanel = lockedDetail.slice(lockedDetail.indexOf('id="colDetail"'));
  assert.equal(lockedPanel.includes('First Spark'), false, 'locked name stays hidden');
  assert.equal(lockedPanel.includes('coin'), false, 'locked panel shows no reward');
  assert.equal(lockedPanel.includes('Collect your first gem.'), false, 'locked panel hides the full description');
});

test('discoveries: safe retro-unlock only pays what an old save provably did', () => {
  // Old save with a stored best depth of 150 m and no finished run.
  const { state, disc, grant } = fresh();
  const first = discoveries.retroUnlock(disc, { bestDepthM: 150, hasRun: false }, '2026-12-27', grant);
  assert.deepEqual(first.unlocked.sort(), ['depth_100', 'depth_140', 'depth_25', 'depth_60']);
  assert.equal(disc.found.depth_240, undefined, '240 m not proven');
  assert.equal(disc.found.gem_first, undefined, 'gem finds are not guessed');
  assert.equal(disc.found.run_first, undefined, 'no finished run proven');
  assert.equal(disc.retro, true);
  assert.equal(disc.stats.depthMaxM, 150);
  assert.equal(economy.getCoins(state), 15 + 25 + 35 + 50, 'four depth rewards paid');
  assert.ok(txIds(state).includes('discovery:depth_140:coins'));
  // Second call is a no-op: no new unlock, no new payment.
  const txCount = txIds(state).length;
  const again = discoveries.retroUnlock(disc, { bestDepthM: 1000, hasRun: true }, '2026-12-27', grant);
  assert.deepEqual(again.unlocked, []);
  assert.equal(economy.getCoins(state), 125);
  assert.equal(txIds(state).length, txCount);
  // A proven finished run unlocks only run_first, and pays once.
  const second = fresh();
  const r2 = discoveries.retroUnlock(second.disc, { bestDepthM: 0, hasRun: true }, '2026-12-28', second.grant);
  assert.deepEqual(r2.unlocked, ['run_first']);
  assert.equal(second.disc.found.run_first.first, '2026-12-28');
  assert.equal(economy.getCoins(second.state), 10);
  // A brand new save unlocks nothing and is marked as handled.
  const third = fresh();
  const r3 = discoveries.retroUnlock(third.disc, { bestDepthM: 0, hasRun: false }, '2026-12-28', third.grant);
  assert.deepEqual(r3.unlocked, []);
  assert.equal(discoveries.foundCount(third.disc), 0);
  assert.equal(third.disc.retro, true);
  assert.equal(economy.getCoins(third.state), 0);
});

test('discoveries: old-save migration, bad data cleanup and nav state', () => {
  const prev = globalThis.localStorage;
  try {
    globalThis.localStorage = makeStorage(JSON.stringify({ tutorialDone: true, days: {}, ore: 25, saveVersion: 2, record: { bestScore: 0, bestDepth: 0, bestChain: 0 } }));
    const loaded = store.load();
    assert.equal(loaded.discoveries.retro, false, 'old save waits for safe retro check at boot');
    assert.deepEqual(loaded.discoveries.found, {});
    assert.equal(discoveries.foundCount(loaded.discoveries), 0);
    assert.equal(loaded.discoveries.stats.depthMaxM, 0);
    assert.equal(economy.getCoins(loaded), 25, 'old coins kept');
    // Save and reload a discovered state.
    loaded.discoveries = discoveries.sanitizeDiscoveries({
      found: { rock_first: { count: 3, first: '2026-12-20' } },
      stats: { rocksBroken: 12, gems: 5 },
      retro: true,
    });
    store.save(loaded);
    const back = store.load();
    assert.equal(back.discoveries.found.rock_first.count, 3);
    assert.equal(back.discoveries.found.rock_first.first, '2026-12-20');
    assert.equal(back.discoveries.stats.rocksBroken, 12);
    assert.equal(back.discoveries.retro, true);
    // Corrupt or unknown values are cleaned, never trusted.
    const bad = discoveries.sanitizeDiscoveries({
      found: { not_a_find: { count: 9 }, rock_first: { count: -4, first: 'yesterday' } },
      stats: { gems: 'lots', rocksBroken: 7, depthMaxM: -20 },
      retro: 'yes',
    });
    assert.equal(bad.found.not_a_find, undefined);
    assert.deepEqual(bad.found.rock_first, { count: 1, first: '' });
    assert.equal(bad.stats.gems, 0);
    assert.equal(bad.stats.rocksBroken, 7);
    assert.equal(bad.stats.depthMaxM, 0);
    assert.equal(bad.retro, true);
    assert.deepEqual(discoveries.sanitizeDiscoveries(null), discoveries.defaultDiscoveries());
  } finally {
    globalThis.localStorage = prev;
  }
  // Bottom nav: Collection is ready and Competition is ready (Piece 6), so all four tabs show.
  const colNav = missionView.NAV_DESTINATIONS.find((d) => d.id === 'collection');
  const compNav = missionView.NAV_DESTINATIONS.find((d) => d.id === 'competition');
  assert.equal(colNav.ready, true);
  assert.equal(compNav.ready, true);
  const items = missionView.navItems().map((i) => i.id);
  assert.deepEqual(items, ['home', 'workshop', 'collection', 'competition']);
  assert.equal(missionView.navItems().some((i) => i.id === 'competition'), true);
});
