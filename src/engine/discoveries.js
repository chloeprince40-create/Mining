// VEIN 2.0 Collection discoveries. Pure: no DOM, no Date, no random.
// Every discovery maps to a real event the engine or app already produces.
// Rewards are paid through the economy layer by a grant callback with the
// stable prefix `discovery:<id>`, so each discovery pays exactly once, ever.

export const DISCOVERY_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'rocks', label: 'Rocks & Ores' }),
  Object.freeze({ id: 'gems', label: 'Gemstones' }),
  Object.freeze({ id: 'treasures', label: 'Geodes & Finds' }),
  Object.freeze({ id: 'deep', label: 'The Deep' }),
  Object.freeze({ id: 'expedition', label: 'Expedition' }),
  Object.freeze({ id: 'rare', label: 'Rare Finds' }),
]);
export const DISCOVERY_RARITIES = Object.freeze(['common', 'uncommon', 'rare', 'legendary']);
export const RARITY_LABEL = Object.freeze({ common: 'Common', uncommon: 'Uncommon', rare: 'Rare', legendary: 'Legendary' });

const D = (id, category, name, rarity, desc, hint, icon, reward, on, extra = {}) => ({
  id, category, name, rarity, desc, hint, icon,
  reward: { coins: reward[0], xp: reward[1], crystals: reward[2] || 0 },
  on, repeat: extra.repeat !== false, ...extra,
});

// 55 discoveries in 6 categories. Conditions:
// when: exact event field match (true = truthy); min: event field >= value;
// statAtLeast: cumulative counter in state.stats >= value (after this event).
export const DISCOVERIES = Object.freeze([
  // --- Rocks & Ores (8): rock_break, bomb_clear, rockfall_hit events ---
  D('rock_first', 'rocks', 'First Crack', 'common', 'Break your first rock.', 'Break a rock.', 'rocks', [10, 5], 'rock_break'),
  D('rock_5', 'rocks', 'Stone Breaker', 'common', 'Break 5 rocks.', 'Break more rocks.', 'rocks', [15, 8], 'rock_break', { statAtLeast: { rocksBroken: 5 } }),
  D('rock_25', 'rocks', 'Rock Hound', 'uncommon', 'Break 25 rocks.', 'Keep cracking stone.', 'hardrock', [30, 15], 'rock_break', { statAtLeast: { rocksBroken: 25 }, repeat: false }),
  D('rock_100', 'rocks', 'Tunnel Rat', 'rare', 'Break 100 rocks.', 'Stone by stone.', 'pickaxe', [60, 30], 'rock_break', { statAtLeast: { rocksBroken: 100 }, repeat: false }),
  D('rock_hard', 'rocks', 'Hard Case', 'uncommon', 'Break a hard rock.', 'Find a hard rock.', 'hardrock', [20, 10], 'rock_break', { when: { hard: true } }),
  D('rock_deep', 'rocks', 'Deep Cutter', 'rare', 'Break a rock 140 m down or deeper.', 'Crack stone in the deep zones.', 'hazard', [40, 20], 'rock_break', { min: { depthRow: 28 } }),
  D('bomb_3', 'rocks', 'Bombardier', 'rare', 'Clear 3 rocks with one bomb.', 'Use a bomb on a cluster.', 'bomb', [50, 22], 'bomb_clear', { min: { count: 3 } }),
  D('rockfall_runner', 'rocks', 'Rockfall Runner', 'uncommon', 'Take a falling rock hit and keep mining.', 'Survive a falling rock.', 'rockfall', [35, 15], 'rockfall_hit', { when: { survived: true } }),

  // --- Gemstones (9): gem events (color, len, pts) ---
  D('gem_first', 'gems', 'First Spark', 'common', 'Collect your first gem.', 'Collect a gem.', 'gems', [10, 5], 'gem'),
  D('gem_ruby', 'gems', 'Ruby Red', 'common', 'Collect a ruby gem.', 'Collect a ruby.', 'ruby', [15, 8], 'gem', { when: { color: 0 } }),
  D('gem_sapphire', 'gems', 'Sapphire Blue', 'common', 'Collect a sapphire gem.', 'Collect a sapphire.', 'sapphire', [15, 8], 'gem', { when: { color: 1 } }),
  D('gem_chain5', 'gems', 'Five in a Row', 'uncommon', 'Chain 5 gems of one colour.', 'Link 5 gems in a chain.', 'gem', [25, 12], 'gem', { min: { len: 5 } }),
  D('gem_chain10', 'gems', 'Perfect Ten', 'rare', 'Chain 10 gems of one colour.', 'Link 10 gems in a chain.', 'gem', [50, 22], 'gem', { min: { len: 10 } }),
  D('gem_chain20', 'gems', 'Mother Lode', 'legendary', 'Chain 20 gems of one colour.', 'Link a very long chain.', 'gems', [150, 60, 1], 'gem', { min: { len: 20 } }),
  D('gem_ruby10', 'gems', 'Ruby Vein', 'rare', 'Chain 10 rubies.', 'Link 10 rubies.', 'ruby', [45, 20], 'gem', { when: { color: 0 }, min: { len: 10 } }),
  D('gem_sapphire10', 'gems', 'Sapphire Vein', 'rare', 'Chain 10 sapphires.', 'Link 10 sapphires.', 'sapphire', [45, 20], 'gem', { when: { color: 1 }, min: { len: 10 } }),
  D('gem_hoard', 'gems', 'Gem Hoard', 'rare', 'Collect 100 gems in total.', 'Collect gems across runs.', 'gems', [70, 30], 'gem', { statAtLeast: { gems: 100 }, repeat: false }),

  // --- Geodes & Finds (10): geode and item pickup events ---
  D('geode_first', 'treasures', 'Geode Glint', 'common', 'Find your first geode.', 'Find a geode.', 'geode', [20, 10], 'geode'),
  D('geode_5', 'treasures', 'Geode Hunter', 'uncommon', 'Find 5 geodes.', 'Find more geodes.', 'geode', [35, 18], 'geode', { statAtLeast: { geodes: 5 }, repeat: false }),
  D('geode_15', 'treasures', 'Geode Collector', 'rare', 'Find 15 geodes.', 'Keep finding geodes.', 'geode', [70, 30], 'geode', { statAtLeast: { geodes: 15 }, repeat: false }),
  D('geode_deep', 'treasures', 'Deep Geode', 'rare', 'Find a geode 100 m down or deeper.', 'Find treasure in the deep.', 'geode', [60, 25], 'geode', { min: { depthM: 100 } }),
  D('item_shield', 'treasures', 'Shield Bearer', 'common', 'Pick up a shield.', 'Find a shield tile.', 'shield', [20, 10], 'item', { when: { item: 'shield' } }),
  D('item_battery', 'treasures', 'Power Up', 'common', 'Pick up a battery.', 'Find a battery tile.', 'battery', [15, 8], 'item', { when: { item: 'battery' } }),
  D('item_candle', 'treasures', 'Candle Keeper', 'uncommon', 'Find a candle.', 'Look for a candle tile.', 'candle', [35, 15], 'item', { when: { item: 'candle' } }),
  D('item_speed', 'treasures', 'Quick Hands', 'uncommon', 'Pick up a speed pick.', 'Find a speed pick tile.', 'speed', [25, 12], 'item', { when: { item: 'speedPick' } }),
  D('item_ghost', 'treasures', 'Ghost Step', 'rare', 'Pick up a ghost.', 'Find a ghost tile.', 'ghost', [45, 20], 'item', { when: { item: 'ghost' } }),
  D('item_bomb', 'treasures', 'Fuse Lit', 'uncommon', 'Pick up a bomb.', 'Find a bomb tile.', 'bomb', [25, 12], 'item', { when: { item: 'bomb' } }),

  // --- The Deep (8): depth events in meters (state.depth * 5) ---
  D('depth_25', 'deep', 'Dust and Dirt', 'common', 'Reach 25 m deep.', 'Dig to 25 m.', 'depth', [15, 8], 'depth', { statAtLeast: { depthMaxM: 25 }, repeat: false }),
  D('depth_60', 'deep', 'Crystal Cavern', 'uncommon', 'Enter the Crystal Cavern at 60 m.', 'Dig to 60 m.', 'zone', [25, 12], 'depth', { statAtLeast: { depthMaxM: 60 }, repeat: false }),
  D('depth_100', 'deep', 'Mine Gate', 'uncommon', 'Reach the 100 m tier.', 'Dig to 100 m.', 'depth', [35, 15], 'depth', { statAtLeast: { depthMaxM: 100 }, repeat: false }),
  D('depth_140', 'deep', 'Rockfall Cavern', 'rare', 'Enter the Rockfall Cavern at 140 m.', 'Dig to 140 m.', 'hazard', [50, 22], 'depth', { statAtLeast: { depthMaxM: 140 }, repeat: false }),
  D('depth_240', 'deep', 'Deep Squeeze', 'rare', 'Enter the Deep Squeeze at 240 m.', 'Dig to 240 m.', 'zone', [70, 30], 'depth', { statAtLeast: { depthMaxM: 240 }, repeat: false }),
  D('depth_250', 'deep', 'Crystal Hall', 'rare', 'Reach the 250 m tier.', 'Dig to 250 m.', 'star', [80, 35], 'depth', { statAtLeast: { depthMaxM: 250 }, repeat: false }),
  D('depth_500', 'deep', 'The Long Drop', 'legendary', 'Reach the 500 m tier.', 'Dig to 500 m.', 'crown', [150, 60, 1], 'depth', { statAtLeast: { depthMaxM: 500 }, repeat: false }),
  D('depth_1000', 'deep', 'The Bottom', 'legendary', 'Reach the 1000 m tier.', 'Dig to 1000 m.', 'trophy', [200, 80, 1], 'depth', { statAtLeast: { depthMaxM: 1000 }, repeat: false }),

  // --- Expedition Feats (11): route, level, geode and end events ---
  D('exp_start', 'expedition', 'Expedition Begins', 'common', 'Choose your first route.', 'Start an expedition.', 'flag', [10, 5], 'exp_route'),
  D('exp_level1', 'expedition', 'First Footing', 'common', 'Clear Expedition Level 1.', 'Clear level 1.', 'pickaxe', [20, 10], 'exp_level', { when: { success: true, level: 0 } }),
  D('exp_level2', 'expedition', 'Second Wind', 'uncommon', 'Clear Expedition Level 2.', 'Clear level 2.', 'pickaxe', [25, 12], 'exp_level', { when: { success: true, level: 1 } }),
  D('exp_level3', 'expedition', 'Third Descent', 'uncommon', 'Clear Expedition Level 3.', 'Clear level 3.', 'pickaxe', [30, 15], 'exp_level', { when: { success: true, level: 2 } }),
  D('exp_level4', 'expedition', 'Fourth Floor', 'rare', 'Clear Expedition Level 4.', 'Clear level 4.', 'pickaxe', [40, 20], 'exp_level', { when: { success: true, level: 3 } }),
  D('exp_safe', 'expedition', 'Safe Passage', 'common', 'Clear a level on the Safe route.', 'Clear a Safe route.', 'shield', [20, 10], 'exp_level', { when: { success: true, route: 'safe' } }),
  D('exp_treasure_route', 'expedition', 'Treasure Trail', 'uncommon', 'Clear a level on the Treasure route.', 'Clear a Treasure route.', 'chest', [35, 15], 'exp_level', { when: { success: true, route: 'treasure' } }),
  D('exp_challenge', 'expedition', 'Challenge Accepted', 'rare', 'Clear a level on the Challenge route.', 'Clear a Challenge route.', 'hazard', [55, 25], 'exp_level', { when: { success: true, route: 'challenge' } }),
  D('exp_treasure_find', 'expedition', 'Buried Glint', 'rare', 'Find a geode during an Expedition.', 'Find a geode on an expedition.', 'geode', [40, 18], 'geode', { when: { expedition: true } }),
  D('exp_end', 'expedition', 'Expedition Log', 'common', 'Finish any expedition, complete or not.', 'Finish an expedition.', 'missions', [15, 8], 'exp_end'),
  D('exp_complete', 'expedition', 'Expedition Complete', 'legendary', 'Clear all 4 levels of an expedition.', 'Clear a full expedition.', 'trophy', [150, 60, 1], 'exp_end', { when: { complete: true } }),

  // --- Rare Finds (9): run, goal, magnet, doubler, shield block, blackout ---
  D('run_first', 'rare', 'Day Shift Done', 'common', 'Finish a Daily Mine, Chase or practice run.', 'Finish a run.', 'pickaxe', [10, 5], 'run_end'),
  D('goal_done', 'rare', 'Goal Getter', 'uncommon', 'Complete a run goal.', 'Finish a run goal.', 'tick', [20, 10], 'goal_done'),
  D('chase_first', 'rare', 'Lava Runner', 'uncommon', 'Finish a Chase run.', 'Outrun the lava in Chase.', 'lava', [25, 12], 'run_end', { when: { mode: 'chase' } }),
  D('high_roller', 'rare', 'High Roller', 'rare', 'Score 500 points in one run.', 'Score 500 in a run.', 'star', [55, 25], 'run_end', { min: { score: 500 } }),
  D('magnet_10', 'rare', 'Magnet Master', 'uncommon', 'Pull 10 gems with a magnet.', 'Use a magnet on gems.', 'magnet', [35, 15], 'magnet_pull', { statAtLeast: { magnetPulls: 10 } }),
  D('doubler_used', 'rare', 'Double Up', 'uncommon', 'Use a doubler on a gem.', 'Use a doubler.', 'gem', [25, 12], 'doubled'),
  D('shield_block', 'rare', 'Saved by the Shield', 'rare', 'Block a falling rock with a shield.', 'Block a rockfall.', 'shield', [40, 18], 'shield_block'),
  D('blackout_1', 'rare', 'Into the Dark', 'common', 'Enter a blackout.', 'Go deep enough for a blackout.', 'lamp', [20, 10], 'blackout'),
  D('blackout_3', 'rare', 'Night Owl', 'rare', 'Reach 3 blackouts.', 'Survive several blackouts.', 'lamp', [55, 25], 'blackout', { statAtLeast: { blackouts: 3 }, repeat: false }),
]);

export const DISCOVERY_BY_ID = Object.freeze(Object.fromEntries(DISCOVERIES.map((d) => [d.id, d])));
export const DISCOVERY_TOTAL = DISCOVERIES.length;

const STAT_KEYS = [
  'rocksBroken', 'hardRocksBroken', 'deepRocksBroken', 'bombsBig', 'rockfallsSurvived',
  'gems', 'ruby', 'sapphire', 'bestChain', 'bestRubyChain', 'bestSapphireChain',
  'geodes', 'deepGeodes', 'depthMaxM', 'magnetPulls', 'doublersUsed', 'shieldBlocks',
  'blackouts', 'runs', 'chaseRuns', 'goalsDone', 'scoreMax',
  'expRoutes', 'expLevels', 'expSafeLevels', 'expTreasureLevels', 'expChallengeLevels',
  'expEnds', 'expComplete', 'expGeodes',
];
export const DISCOVERY_STAT_KEYS = Object.freeze(STAT_KEYS);

export function defaultStats() {
  const s = {};
  for (const k of STAT_KEYS) s[k] = 0;
  return s;
}

export function defaultDiscoveries() {
  return { found: {}, stats: defaultStats(), retro: false };
}

export function sanitizeDiscoveries(raw) {
  const base = defaultDiscoveries();
  if (!raw || typeof raw !== 'object') return base;
  const foundRaw = raw.found && typeof raw.found === 'object' ? raw.found : {};
  for (const def of DISCOVERIES) {
    const f = foundRaw[def.id];
    if (!f || typeof f !== 'object') continue;
    const count = Math.max(1, Math.floor(Number(f.count) || 1));
    const first = typeof f.first === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f.first) ? f.first : '';
    base.found[def.id] = { count, first };
  }
  const statsRaw = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
  for (const k of STAT_KEYS) {
    const n = Math.floor(Number(statsRaw[k]));
    base.stats[k] = Number.isFinite(n) && n > 0 ? n : 0;
  }
  base.retro = !!raw.retro;
  return base;
}

export function foundIds(disc) {
  if (!disc || !disc.found) return [];
  return DISCOVERIES.filter((d) => !!disc.found[d.id]).map((d) => d.id);
}

export function foundCount(disc) {
  return foundIds(disc).length;
}

function updateStats(stats, ev) {
  if (!stats || !ev) return;
  const inc = (k, n = 1) => { stats[k] = Math.max(0, Math.floor(Number(stats[k]) || 0)) + n; };
  const max = (k, n) => { stats[k] = Math.max(Math.floor(Number(stats[k]) || 0), Math.floor(Number(n) || 0)); };
  switch (ev.type) {
    case 'rock_break':
      inc('rocksBroken');
      if (ev.hard) inc('hardRocksBroken');
      if (Number(ev.depthRow) >= 28) inc('deepRocksBroken');
      break;
    case 'bomb_clear':
      if (Number(ev.count) >= 3) inc('bombsBig');
      break;
    case 'rockfall_hit':
      if (ev.survived) inc('rockfallsSurvived');
      break;
    case 'gem':
      inc('gems');
      if (ev.color === 0) inc('ruby');
      if (ev.color === 1) inc('sapphire');
      if (Number(ev.len) > 0) {
        max('bestChain', ev.len);
        if (ev.color === 0) max('bestRubyChain', ev.len);
        if (ev.color === 1) max('bestSapphireChain', ev.len);
      }
      break;
    case 'geode':
      inc('geodes');
      if (Number(ev.depthM) >= 100) inc('deepGeodes');
      if (ev.expedition) inc('expGeodes');
      break;
    case 'depth':
      max('depthMaxM', ev.depthM);
      break;
    case 'magnet_pull':
      inc('magnetPulls');
      break;
    case 'doubled':
      inc('doublersUsed');
      break;
    case 'shield_block':
      inc('shieldBlocks');
      break;
    case 'blackout':
      inc('blackouts');
      break;
    case 'run_end':
      inc('runs');
      if (ev.mode === 'chase') inc('chaseRuns');
      if (Number(ev.score) > 0) max('scoreMax', ev.score);
      break;
    case 'goal_done':
      inc('goalsDone');
      break;
    case 'exp_route':
      inc('expRoutes');
      break;
    case 'exp_level':
      if (ev.success) {
        inc('expLevels');
        if (ev.route === 'safe') inc('expSafeLevels');
        if (ev.route === 'treasure') inc('expTreasureLevels');
        if (ev.route === 'challenge') inc('expChallengeLevels');
      }
      break;
    case 'exp_end':
      inc('expEnds');
      if (ev.complete) inc('expComplete');
      break;
    default:
      break;
  }
}

function matches(def, ev, stats) {
  if (def.when) {
    for (const k of Object.keys(def.when)) {
      const want = def.when[k];
      if (want === true) { if (!ev[k]) return false; }
      else if (want === false) { if (ev[k]) return false; }
      else if (ev[k] !== want) return false;
    }
  }
  if (def.min) {
    for (const k of Object.keys(def.min)) {
      if (!(Number(ev[k]) >= Number(def.min[k]))) return false;
    }
  }
  if (def.statAtLeast) {
    for (const k of Object.keys(def.statAtLeast)) {
      if (!(Number(stats[k]) >= Number(def.statAtLeast[k]))) return false;
    }
  }
  return true;
}

function unlockOne(disc, def, day, grant, unlocked) {
  if (disc.found[def.id]) return false;
  let res = { ok: true };
  if (typeof grant === 'function') {
    try { res = grant(`discovery:${def.id}`, def.reward, 'discovery') || { ok: true }; } catch { res = { ok: true }; }
  }
  // A duplicate transaction means the reward was already paid before a
  // save loss: mark the find but pay nothing. Other errors retry later.
  if (res && res.ok === false && res.error !== 'duplicate') return false;
  disc.found[def.id] = { count: 1, first: String(day || '') };
  unlocked.push(def.id);
  return true;
}

// Feed one real gameplay event. Updates counters, unlocks new discoveries
// (paying each reward once) and raises counts for repeated matching events.
export function applyDiscoveryEvent(disc, event, day, grant) {
  const unlocked = [];
  if (!disc || typeof disc !== 'object' || !event || !event.type) return { unlocked };
  if (!disc.found || typeof disc.found !== 'object') disc.found = {};
  if (!disc.stats || typeof disc.stats !== 'object') disc.stats = defaultStats();
  updateStats(disc.stats, event);
  for (const def of DISCOVERIES) {
    if (def.on !== event.type) continue;
    if (!matches(def, event, disc.stats)) continue;
    const found = disc.found[def.id];
    if (!found) {
      unlockOne(disc, def, day, grant, unlocked);
    } else if (def.repeat !== false) {
      found.count = Math.max(1, Math.floor(Number(found.count) || 1)) + 1;
    }
  }
  return { unlocked };
}

// Safe retro-unlock on the first load of an old save: only what the old save
// provably already did. Proven best depth (from record/chaseRecord bestDepth)
// unlocks matching depth discoveries, and a stored best score above zero
// proves a finished run (run_first). Nothing else is granted retroactively.
export function retroUnlock(disc, proven, day, grant) {
  const unlocked = [];
  if (!disc || typeof disc !== 'object') return { unlocked };
  if (!disc.found || typeof disc.found !== 'object') disc.found = {};
  if (!disc.stats || typeof disc.stats !== 'object') disc.stats = defaultStats();
  if (disc.retro) return { unlocked };
  const bestDepth = Math.max(0, Math.floor(Number(proven && proven.bestDepthM) || 0));
  if (bestDepth > disc.stats.depthMaxM) disc.stats.depthMaxM = bestDepth;
  for (const def of DISCOVERIES) {
    if (def.on !== 'depth') continue;
    if (!def.statAtLeast || def.statAtLeast.depthMaxM == null) continue;
    if (disc.stats.depthMaxM >= def.statAtLeast.depthMaxM) {
      unlockOne(disc, def, day, grant, unlocked);
    }
  }
  if (proven && proven.hasRun) {
    const runDef = DISCOVERY_BY_ID.run_first;
    if (runDef) unlockOne(disc, runDef, day, grant, unlocked);
  }
  disc.retro = true;
  return { unlocked };
}
