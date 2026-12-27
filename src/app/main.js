import { CONFIG } from '../engine/config.js';
import { awardTiers } from '../engine/tiers.js';
import { dailySalt, dailySeed, dailyTwist } from '../engine/daily.js';
import { createState, step, simulate, encodeMoves, decodeMoves, hasLegalMove, closeChain, magnetPull, useBomb } from '../engine/engine.js';
import { getTile, T, kindOf } from '../engine/gen.js';
import { COUNTRY_BY_CODE } from '../engine/countries.js';
import * as store from './store.js';
import * as profileSync from './profileSync.js';
import * as economy from './economy.js';
import * as cosmetics from '../engine/cosmetics.js';
import * as shareCard from './shareCard.js';
import * as components from './components.js';
import * as expState from '../engine/expeditionState.js';
import * as expRewards from '../engine/expeditionRewards.js';
import { routeDef, tileAtForRoute } from '../engine/expeditionRoutes.js';
import * as expView from './expeditionView.js';
import * as missions from '../engine/missions.js';
import * as missionView from './missionView.js';
import * as upgrades from '../engine/upgrades.js';
import * as workshopView from './workshopView.js';
import * as discoveries from '../engine/discoveries.js';
import * as collectionView from './collectionView.js';
import * as competitionView from './competitionView.js';
import * as weeklyRewards from './weeklyRewards.js';
import * as weekly from '../engine/weekly.js';
import * as achievements from '../engine/achievements.js';
import * as profileStatsMod from './profileStats.js';
import * as profileView from './profileView.js';
import * as net from './net.js';
import { addPending, flushPending as flushPendingQueue } from './pending.js';
import * as p2p from './p2p.js';
import * as boardsync from './boardsync.js';
import * as mpflow from './mpflow.js';
import * as darkmode from './darkmode.js';
import { rockfallThreat, pickRockfallCols } from './rockfall.js';
import { lavaStartRow, lavaIntervalMs, pushLavaBackClamped, lavaFollow, freezeUntil, isFrozen, lavaReached, lavaStepDown, chaseEnded } from './lava.js';
import * as share from './share.js';
import * as goals from './goals.js';
import * as beatrun from './beatrun.js';
import * as audio from './audio.js';
import * as haptics from './haptics.js';
import * as ui from './ui.js';
import * as analytics from './analytics.js';
import * as i18n from './i18n.js';
import { Renderer } from './render.js';
import { initInput } from './input.js';

const $ = ui.$;
let S = store.load();
let renderer = null;
let game = null;
const MP_PID = store.newPid(); // { state, practice, date, salt, moves, prevTunnel, tutorial, endedAt }
let latestSummary = null; // last verified score summary for the current run
let deadCountRaf = 0;
let updateReloading = false;
let mpRoomId = null;
let mpGeneration = 0;
let mpRole = null;
let mpSyncTimer = null;
let mpPollTimer = null;
let mpWaitingShown = false;
let mpJoinCancelled = false;
let mpJoinInFlight = false;
let mode = 'home';
let moveQueue = [];
const _D = 'Now dig as deep as you can.';
const TUTORIAL_PROMPTS = ['tut.1', 'tut.2', 'tut.3', 'tut.4', 'tut.5', 'tut.6', 'tut.7', 'tut.8', 'tut.9', 'tut.10'];
let rafId = 0;
let lastTick = 0;
let toastTimer = null;
let zoneBannerTimer = null;
let renderErrorCount = 0;

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

// VEIN 2.0 daily missions: state lives in S.missions, reset at UTC midnight.
let missionsPop = null;
let missionsPopTimer = null;
let upgradeBusy = false;
let wsFloatTimer = null;
// VEIN 2.0 Collection state (screen filter/panel and pending reveals).
let collectionFilter = 'all';
let collectionSelected = null;
let pendingDiscoveryReveals = [];
let discoveryStripTimer = null;
// VEIN 2.0 Competition state: Daily and Weekly tabs. Data comes from the server
// or the local save only; nothing is invented.
const compState = {
  tab: 'daily',
  daily: { status: 'idle', date: null, countries: [], winsByCountry: {}, totalPlayers: 0 },
  weekly: { status: 'idle', period: null, seed: '', offset: 0, end: 0, entries: [], me: null, total: 0 },
};
let competitionSeq = 0;
// VEIN 2.0 Profile and Achievements state.
let profileEditing = false;
let profileEditError = '';
let achievementsReturn = 'home';
let lastLevel = 0;
let levelBannerTimer = null;
let achievementBannerTimer = null;

function grantMissionReward(prefix, reward, reason) {
  const res = economy.grantReward(S, reward, reason, prefix);
  if (res && res.ok) { payLevelsAndNotify(); }
  return res;
}

function syncMissions() {
  if (!S.pid) { S.pid = store.newPid(); }
  const day = todayUtc();
  const prev = S.missions;
  const ms = missions.ensureMissions(prev, day, S.pid);
  if (ms !== prev) { S.missions = ms; try { persist(); } catch {} }
  missions.calendarInfo(ms, day); // resets the calendar cycle if a new week started
  return ms;
}

// Real gameplay events feed today's missions. Events for kinds not in today's
// three missions are ignored by applyMissionEvent.
function missionEvent(type, value = 1) {
  try {
    const ms = syncMissions();
    if (missions.applyMissionEvent(ms, type, value)) {
      if (mode === 'missions') renderMissions();
      else if (mode === 'home') refreshHome();
    }
  } catch {}
}

// VEIN 2.0 Collection: every discovery unlocks from a real event and pays
// its reward once through the economy layer with the id discovery:<id>.
function ensureDiscoveries() {
  if (!S.discoveries || typeof S.discoveries !== 'object') S.discoveries = discoveries.defaultDiscoveries();
  else if (!S.discoveries.found || typeof S.discoveries.found !== 'object' || !S.discoveries.stats || typeof S.discoveries.stats !== 'object') S.discoveries = discoveries.sanitizeDiscoveries(S.discoveries);
  return S.discoveries;
}

function grantDiscoveryReward(prefix, reward, reason) {
  const res = economy.grantReward(S, reward, reason, prefix);
  if (res && res.ok) { payLevelsAndNotify(); }
  return res;
}

// VEIN 2.0 Achievements: unlock from real counters, pay once (prefix
// achievement:<id>), non-blocking banner, never interrupts a run.
function ensureAchievements() {
  if (!S.achievements || typeof S.achievements !== 'object') S.achievements = achievements.defaultAchievements();
  else if (!S.achievements.unlocked || typeof S.achievements.unlocked !== 'object' || !S.achievements.stats || typeof S.achievements.stats !== 'object') {
    S.achievements = achievements.sanitizeAchievements(S.achievements);
  }
  return S.achievements;
}

function ensureJoined() {
  if (!S.joined || !/^\d{4}-\d{2}-\d{2}$/.test(String(S.joined))) S.joined = todayUtc();
}

function grantAchievementReward(prefix, reward, reason) {
  const res = economy.grantReward(S, reward, reason, prefix);
  if (res && res.ok) { payLevelsAndNotify(); }
  return res;
}

function nextRewardText(level) {
  const rw = economy.levelRewardFor(level);
  return `+${rw.coins} coins${rw.crystals ? ' + 1 crystal' : ''}`;
}

function showLevelBanner(level) {
  const el = $('levelBanner');
  if (!el) return;
  const next = level + 1;
  el.innerHTML = `<span class="lvlBannerBadge">Lv ${level}</span><span class="lvlBannerText"><strong>Level up!</strong> Next: Level ${next} · ${escCol(nextRewardText(next))}</span>`;
  el.className = 'lvlBanner show';
  if (levelBannerTimer) clearTimeout(levelBannerTimer);
  levelBannerTimer = setTimeout(() => { el.className = 'lvlBanner'; el.innerHTML = ''; }, 2400);
  try { if (!S.mute) audio.soundBank(); } catch {}
  try { if (S.vibe !== false) haptic(haptics.chainPattern()); } catch {}
}

// The only level payment path stays economy.payLevelRewards (stable ids
// level:<n>). This wrapper pays once, then shows a brief banner if the level
// went up. It never pays a level reward twice.
function payLevelsAndNotify() {
  let after = lastLevel || 1;
  try {
    economy.payLevelRewards(S);
    after = economy.getLevelInfo(S).level;
    if (!lastLevel) lastLevel = after;
    else if (after > lastLevel) { lastLevel = after; showLevelBanner(after); }
  } catch {}
  return after;
}

function showAchievementBanner(defs) {
  const el = $('achievementBanner');
  if (!el || !defs || !defs.length) return;
  const first = defs[0];
  const label = defs.length > 1 ? `${defs.length} achievements unlocked` : 'Achievement unlocked';
  const reward = first.reward || {};
  el.innerHTML = `<span class="achBannerIcon">${ui.icon(first.icon || 'achievements', 20)}</span><span class="achBannerText"><span class="achBannerLabel">${escCol(label)}</span><span class="achBannerName">${escCol(first.name)}${defs.length > 1 ? ` +${defs.length - 1}` : ''}</span></span><span class="achBannerReward">${reward.coins ? `+${reward.coins} coins` : ''}</span>`;
  el.className = 'achBanner show';
  if (achievementBannerTimer) clearTimeout(achievementBannerTimer);
  achievementBannerTimer = setTimeout(() => { el.className = 'achBanner'; el.innerHTML = ''; }, 2100);
  try { if (!S.mute) audio.soundGem(0, 5); } catch {}
  try { if (S.vibe !== false) haptic(haptics.chainPattern()); } catch {}
}

// Evaluate every achievement against the real save counters. Two passes cover
// an achievement reward that pushes XP into a new level achievement.
function evaluateAchievements() {
  try {
    const ach = ensureAchievements();
    const unlockedIds = [];
    for (let pass = 0; pass < 2; pass++) {
      const lvl = economy.getLevelInfo(S).level;
      const counters = achievements.achievementCounters(S, lvl);
      const res = achievements.applyAchievements(ach, counters, todayUtc(), grantAchievementReward);
      if (res && res.unlocked && res.unlocked.length) {
        for (const id of res.unlocked) unlockedIds.push(id);
        try { persist(); } catch {}
      }
      if (!res || !res.unlocked || !res.unlocked.length) break;
      if (economy.getLevelInfo(S).level <= lvl) break;
    }
    if (unlockedIds.length) {
      const defs = unlockedIds.map((id) => achievements.ACHIEVEMENT_BY_ID[id]).filter(Boolean);
      showAchievementBanner(defs);
      if (mode === 'profile') renderProfile();
      else if (mode === 'achievements') renderAchievements();
      else if (mode === 'home') refreshHome();
    }
    return unlockedIds;
  } catch { return []; }
}

const escCol = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function showDiscoveryStrip(defs, batched) {
  const el = $('discoveryReveal');
  if (!el || !defs || !defs.length) return;
  const rare = defs.some((d) => d.rarity === 'legendary') ? ' is-legendary' : defs.some((d) => d.rarity === 'rare') ? ' is-rare' : '';
  const items = defs.slice(0, 3).map((d) => `<span class="dcRevealItem"><span class="dcRevealIcon">${ui.icon(d.icon, 16)}</span><span class="dcRevealName">${escCol(d.name)}</span></span>`).join('');
  const more = defs.length > 3 ? `<span class="dcRevealMore">+${defs.length - 3}</span>` : '';
  el.className = 'dcReveal';
  el.innerHTML = `<span class="dcRevealLabel">${defs.length > 1 ? 'New finds' : 'New find'}</span><span class="dcRevealList">${items}${more}</span>`;
  void el.offsetWidth;
  el.className = 'dcReveal show' + rare;
  if (discoveryStripTimer) clearTimeout(discoveryStripTimer);
  discoveryStripTimer = setTimeout(() => { el.className = 'dcReveal'; el.innerHTML = ''; }, 1000);
  try { if (!S.mute) audio.soundGem(0, 5); } catch {}
  try { if (S.vibe !== false) haptic(haptics.chainPattern()); } catch {}
  void batched;
}

function flushDiscoveryReveals() {
  if (!pendingDiscoveryReveals.length) return;
  const defs = pendingDiscoveryReveals.splice(0);
  showDiscoveryStrip(defs, defs.length > 1);
}

function queueDiscoveryReveals(ids) {
  const defs = (ids || []).map((id) => discoveries.DISCOVERY_BY_ID[id]).filter(Boolean);
  if (!defs.length) return;
  for (const d of defs) pendingDiscoveryReveals.push(d);
  // A single new find during play gets one small, non-blocking strip at once.
  // Several at once wait and show as one batch at the end of the run.
  if (mode === 'play' && pendingDiscoveryReveals.length === 1) {
    showDiscoveryStrip(pendingDiscoveryReveals.splice(0), false);
  } else if (mode !== 'play') {
    flushDiscoveryReveals();
  }
}

function discoveryEvent(ev) {
  try {
    if (!ev || !ev.type) return null;
    const disc = ensureDiscoveries();
    const res = discoveries.applyDiscoveryEvent(disc, ev, todayUtc(), grantDiscoveryReward);
    if (res && res.unlocked && res.unlocked.length) {
      try { persist(); } catch {}
      queueDiscoveryReveals(res.unlocked);
      if (mode === 'collection') renderCollection();
      else if (mode === 'home') refreshHome();
    }
    // Achievements read the same real counters. Separate prefix and table:
    // a discovery reward and an achievement reward never share a tx id.
    evaluateAchievements();
    return res;
  } catch { return null; }
}

function initDiscoveriesOnBoot() {
  try {
    const disc = ensureDiscoveries();
    if (disc.retro) return;
    // Safe retro-unlock on the first load of an old save: only what the save
    // provably already did (stored best depth, or a stored best score > 0).
    const proven = {
      bestDepthM: Math.max(Number(S.record && S.record.bestDepth) || 0, Number(S.chaseRecord && S.chaseRecord.bestDepth) || 0),
      hasRun: (Number(S.record && S.record.bestScore) || 0) > 0 || (Number(S.chaseRecord && S.chaseRecord.bestScore) || 0) > 0,
    };
    const res = discoveries.retroUnlock(disc, proven, todayUtc(), grantDiscoveryReward);
    try { persist(); } catch {}
    if (res && res.unlocked && res.unlocked.length) queueDiscoveryReveals(res.unlocked);
  } catch {}
}

// VEIN 2.0 Profile screen: name, level and XP, join date, honest stats.
function profileScreenData() {
  const stats = profileStatsMod.profileStats(S);
  const lvl = stats.level;
  const next = lvl.level + 1;
  return {
    name: S.name || 'Miner',
    hasName: !!S.name,
    joined: S.joined || '',
    country: S.country || '',
    coins: economy.getCoins(S),
    crystals: economy.getCrystals(S),
    level: { ...lvl, xp: economy.getBalance(S, 'xp') },
    nextReward: economy.levelRewardFor(next),
    stats,
    editing: profileEditing,
    editError: profileEditError,
  };
}

function renderProfile() {
  const el = $('profile');
  if (!el) return;
  const keep = el.scrollTop;
  el.innerHTML = profileView.profileHtml(profileScreenData());
  try { el.scrollTop = keep; } catch {}
  if (profileEditing) {
    const inp = $('profileNameInput');
    if (inp) {
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); saveProfileName(); }
        else if (e.key === 'Escape') { e.preventDefault(); profileEditing = false; profileEditError = ''; renderProfile(); }
      });
    }
  }
}

function openProfile() {
  mode = 'profile';
  profileEditing = false;
  profileEditError = '';
  closeSettings();
  hideExpeditionUi();
  if (game) { stopRunTimers(); stopLoop(); game = null; }
  const hudEl = document.querySelector('.hud'); if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap'); if (chainEl) chainEl.style.display = 'none';
  const lrb = $('legendRunBtn'); if (lrb) lrb.style.display = 'none';
  hideBottomNav();
  renderProfile();
  ui.showScreen('profile');
}

function saveProfileName() {
  const inp = $('profileNameInput');
  const clean = profileStatsMod.sanitizePlayerName(inp ? inp.value : '');
  if (!clean) {
    profileEditError = 'Name must be 2-16 characters. Use letters, numbers, spaces, _ - . only. No HTML.';
    renderProfile();
    const again = $('profileNameInput');
    if (again) again.focus();
    return;
  }
  S.name = clean;
  profileEditing = false;
  profileEditError = '';
  persist();
  renderProfile();
  try { ui.toast('Name saved'); } catch {}
}

function handleProfileClick(e) {
  const back = e.target && e.target.closest ? e.target.closest('#profileBack') : null;
  if (back) { goHome(); return; }
  const t = e.target && e.target.closest ? e.target.closest('[data-prof-action]') : null;
  if (!t) return;
  const act = t.getAttribute('data-prof-action');
  if (act === 'edit-name') {
    profileEditing = true;
    profileEditError = '';
    renderProfile();
    const inp = $('profileNameInput');
    if (inp) { inp.focus(); try { inp.select(); } catch {} }
  } else if (act === 'cancel-name') {
    profileEditing = false;
    profileEditError = '';
    renderProfile();
  } else if (act === 'save-name') {
    saveProfileName();
  } else if (act === 'open-achievements') {
    openAchievements('profile');
  } else if (act === 'open-miner') {
    openMinerPicker();
  }
}

// VEIN 2.0 Achievements screen: grouped by category, unlocked first.
function renderAchievements() {
  const el = $('achievements');
  if (!el) return;
  const keep = el.scrollTop;
  const data = profileStatsMod.achievementViewData(S);
  el.innerHTML = profileView.achievementsHtml({
    groups: data.groups,
    unlockedCount: data.unlockedCount,
    total: data.total,
    coins: economy.getCoins(S),
    crystals: economy.getCrystals(S),
  });
  try { el.scrollTop = keep; } catch {}
}

function openAchievements(from) {
  achievementsReturn = from === 'profile' ? 'profile' : 'home';
  mode = 'achievements';
  closeSettings();
  hideExpeditionUi();
  if (game) { stopRunTimers(); stopLoop(); game = null; }
  const hudEl = document.querySelector('.hud'); if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap'); if (chainEl) chainEl.style.display = 'none';
  const lrb = $('legendRunBtn'); if (lrb) lrb.style.display = 'none';
  hideBottomNav();
  renderAchievements();
  ui.showScreen('achievements');
}

function handleAchievementsClick(e) {
  const back = e.target && e.target.closest ? e.target.closest('#achievementsBack') : null;
  if (!back) return;
  if (achievementsReturn === 'profile') openProfile();
  else goHome();
}

function hideBottomNav() {
  const n = $('bottomNav');
  if (n) { n.hidden = true; n.innerHTML = ''; }
}

function showBottomNav(active) {
  const n = $('bottomNav');
  if (!n) return;
  n.innerHTML = missionView.navHtml(active);
  n.hidden = false;
}

function isoWeek(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  const tmp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((tmp - yearStart) / 86400000) + 1) / 7);
  return tmp.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
}

function eventForWeek(dateStr) {
  const wk = isoWeek(dateStr);
  const events = CONFIG.events || [];
  if (events.length === 0) return { week: wk, name: 'Weekly Mine', mood: '#f5c518', rule: 'Reach the goal.', goalM: CONFIG.eventGoalM || 300 };
  // deterministic index from week number
  const num = parseInt(wk.split('-W')[1] || '1', 10);
  const ev = events[(num - 1) % events.length];
  return { week: wk, name: ev.name, mood: ev.mood, rule: ev.rule, goalM: CONFIG.eventGoalM || 300 };
}

function daysBetween(a, b) {
  const da = Date.parse(a + 'T00:00:00Z');
  const db = Date.parse(b + 'T00:00:00Z');
  return Math.round((db - da) / 86400000);
}

function dayNumber(date) {
  return daysBetween(CONFIG.launchDate, date) + 1;
}

function haptic(pattern) {
  try { haptics.vibrate(pattern, { enabled: S && S.vibe !== false, paused: !!(game && game.paused), home: mode !== 'play', hidden: (typeof document !== 'undefined' && document.hidden) }); } catch {}
}

function flagFor(code) {
  return share.flagEmoji(code);
}

function flagImg(code) {
  const c = String(code || '').toLowerCase();
  if (!/^[a-z]{2}$/.test(c)) return null;
  if (net.isOfflineNow()) {
    const s = document.createElement('span');
    s.textContent = c.toUpperCase();
    s.style.fontSize = '9px';
    s.style.fontWeight = '700';
    s.style.color = '#f6efe5';
    s.style.background = 'rgba(20,14,10,0.85)';
    s.style.border = '1px solid #5a4533';
    s.style.borderRadius = '6px';
    s.style.padding = '1px 4px';
    s.style.display = 'inline-block';
    return s;
  }
  const img = document.createElement('img');
  img.src = './flags/' + c + '.svg';
  img.width = 24;
  img.height = 16;
  img.alt = c.toUpperCase();
  img.style.verticalAlign = 'middle';
  img.loading = 'lazy';
        img.onerror = () => {
    const s = document.createElement('span');
    s.textContent = c.toUpperCase();
    s.style.fontSize = '9px';
    s.style.fontWeight = '700';
    s.style.color = '#f6efe5';
    s.style.background = 'rgba(20,14,10,0.85)';
    s.style.border = '1px solid #5a4533';
    s.style.borderRadius = '6px';
    s.style.padding = '1px 4px';
    s.style.display = 'inline-block';
    img.replaceWith(s);
  };
  return img;
}

function personIcon() {
  const span = document.createElement('span');
  span.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg>';
  span.style.display = 'inline-flex';
  span.style.alignItems = 'center';
  return span;
}

function countEl(num) {
  const span = document.createElement('span');
  span.style.display = 'inline-flex';
  span.style.alignItems = 'center';
  span.style.gap = '3px';
  span.appendChild(personIcon());
  const t = document.createElement('span');
  t.textContent = String(num);
  span.appendChild(t);
  return span;
}

function renderRankSlot(el, data, country) {
  if (!el) return;
  el.innerHTML = '';
  const minPlayers = (data && data.minPlayers) || 5;
  const countries = (data && data.countries) || [];
  const own = countries.find((c) => c.c === country);
  const ranked = countries
    .filter((c) => (c.n || 0) >= minPlayers)
    .slice()
    .sort((a, b) => (b.shrunk || b.avg || 0) - (a.shrunk || a.avg || 0));
  const idx = ranked.findIndex((c) => c.c === country);
  if (own && idx >= 0) {
    const r = document.createElement('span');
    r.textContent = i18n.t('rank.ranked', { rank: idx + 1, total: ranked.length, avg: Math.round(own.shrunk != null ? own.shrunk : (own.avg || 0)) });
    el.appendChild(r);
  } else if (own && (own.n || 0) >= minPlayers) {
    const r = document.createElement('span');
    r.textContent = i18n.t('rank.ranked', { rank: ranked.length + 1, total: ranked.length + 1, avg: Math.round(own.avg || 0) });
    el.appendChild(r);
  } else if (own) {
    // Positive framing while the player base is small: never "few players today".
    const r = document.createElement('span');
    r.textContent = i18n.tn('rank.playersToday', own.n || 0, { avg: Math.round(own.avg || 0) });
    el.appendChild(r);
  } else {
    const r = document.createElement('span');
    r.textContent = i18n.t('rank.first', { country: country || i18n.t('country.your') });
    el.appendChild(r);
  }
}

function triggerUpdateRequired(auto) {
  analytics.track('update_required');
  if (auto && !updateReloading) {
    let last = 0;
    try {
      last = Number(sessionStorage.getItem('vein:reloaded') || 0);
    } catch {}
    if (Date.now() - last > 60000) {
      updateReloading = true;
      refreshApp();
      return;
    }
  }
  const el = $('updateNotice');
  if (el) el.classList.add('active');
}

async function refreshApp() {
  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const r of regs) await r.unregister();
    }
  } catch {}
  try {
    if (globalThis.caches && caches.keys) {
      const keys = await caches.keys();
      for (const k of keys) await caches.delete(k);
    }
  } catch {}
  try {
    sessionStorage.setItem('vein:reloaded', String(Date.now()));
  } catch {}
  try {
    const url = new URL(location.href);
    url.searchParams.set('v', String(Date.now()));
    location.replace(url.toString());
  } catch {}
}

function setupMpVisibility(enabled) {
  for (const id of ['mpBtn', 'mpJoinCodeBtn', 'mpAgainBtn', 'mpRow']) {
    const el = $(id);
    if (el) el.style.display = enabled ? '' : 'none';
  }
  const box = $('roomCountryBox');
  if (box) box.style.display = enabled ? '' : 'none';
}

function renderDeadSummary(res) {
  const dr = $('deadRank');
  if (!dr) return;
  dr.style.display = '';
  dr.innerHTML = '';
  const ctry = S.country;
  if (ctry) {
    const fi = flagImg(ctry);
    if (fi) dr.appendChild(fi);
  }
  const bits = [];
  if (res && res.ok) {
    if (res.playersToday >= 2 && res.globalRank && res.globalRank < res.playersToday) bits.push(i18n.t('rank.topPct', { pct: Math.max(1, Math.min(99, Math.round((res.globalRank / res.playersToday) * 100))) }));
    if (res.playersToday) bits.push(i18n.tn('players', res.playersToday));
    if (res.countryRank) bits.push(i18n.t('rank.country', { rank: res.countryRank }));
    if (res.globalRank) bits.push(i18n.t('rank.world', { rank: res.globalRank }));
  } else if (S.country) {
    bits.push(i18n.t('rank.savedOffline'));
  }
  const s = document.createElement('span');
  s.textContent = bits.join(' · ');
  dr.appendChild(s);
}

function ensureAudio() {
  audio.ensureAudio();
}

function vibrate(pattern) {
  haptic(pattern);
}

function noteRenderError(e) {
  renderErrorCount++;
  try { console.error(e); } catch {}
  try { ui.toast(i18n.t('err.render')); } catch {}
  analytics.track('render_error', { message: String((e && e.message) || e).slice(0, 120) });
}

function pauseGame() {
  if (mode !== 'play' || !game || (game.state && game.state.over) || (game && game.paused)) return;
  if (!game.paused) game.paused = true;
  try { __resetMoveQueue(); } catch {}
  if (game._rockTimers) {
    game._rockTimers.forEach((t) => clearTimeout(t));
    game._rockTimers = [];
  }
  if (game.rockWarnings) game.rockWarnings = [];
  game.rockWarning = null;
  if (game._lavaTimers) {
    game._lavaTimers.forEach((t) => clearTimeout(t));
    game._lavaTimers = [];
  }
  try { audio.suspendAudio(); } catch {}
  const po = $('pauseOverlay');
  if (po) {
    const restart = $('pauseRestartBtn'); if (restart) restart.style.display = (game && game.expedition) ? '' : 'none';
    const homeBtn = $('pauseHomeBtn'); if (homeBtn) homeBtn.textContent = (game && game.expedition) ? 'Exit expedition' : i18n.t('pause.home');
    const settings = $('pauseSettings'); if (settings) settings.classList.remove('open');
    updatePauseSettingsLabels();
    po.classList.add('active');
  }
}

function updatePauseSettingsLabels() {
  const s = $('pauseSoundToggle'); if (s) s.textContent = 'Sound: ' + (S.mute ? 'Off' : 'On');
  const v = $('pauseVibeToggle'); if (v) v.textContent = 'Vibration: ' + (S.vibe === false ? 'Off' : 'On');
}

function resumeGame() {
  if (!game || !game.paused) return;
  game.paused = false;
  try { audio.resumeAudio(); } catch {}
  const po = $('pauseOverlay');
  if (po) po.classList.remove('active');
  if (mode === 'play' && game && !(game.state && game.state.over)) {
    try { scheduleRockfall(9000); } catch {}
    if (game.chase) {
      const remaining = Math.max(0, (game.lavaNextAt || performance.now()) - performance.now());
      try { scheduleLava(remaining || 100); } catch {}
    }
  }
}

function homeFromPause() {
  if (!game) { goHome(); return; }
  // Expedition: exiting keeps every completed level and saves the current level.
  if (game.expedition) {
    const exp = S.expedition;
    if (exp && exp.activeLevel) {
      expState.recordLevelProgress(exp, {
        moves: encodeMoves(game.moves || []),
        score: game.state.score,
        depth: game.state.depth,
        gems: game.gems || 0,
        treasures: game.treasures || 0,
      });
      persist();
    }
    stopRunTimers();
    try { audio.resumeAudio(); } catch {}
    const po = $('pauseOverlay'); if (po) po.classList.remove('active');
    openExpeditionMap();
    return;
  }
  // save current progress like applyMove does
  try {
    if (game.moves.length > 0 && !game.practice && !game.tutorial && game.attemptConsumed) {
      const date = game.date;
      const day = S.days[date];
      if (day && day.attempts.length > 0) {
        const last = day.attempts[day.attempts.length - 1];
        last.moves = encodeMoves(game.moves);
        last.score = game.state.score;
        last.depth = game.state.depth;
        last.longest = game.state.longest;
        day.best = Math.max(day.best || 0, game.state.score);
      }
    }
    // A weekly run is its own mode: it never overwrites the saved daily run.
    if (!game.weekly) {
      S.run = {
        date: game.practice ? 'practice' : game.date,
        salt: game.practice ? 0 : game.salt,
        practice: game.practice,
        moves: encodeMoves(game.moves),
        seed: game.state.seed,
        magnetPulls: Array.isArray(game.magnetPulls) ? game.magnetPulls : [],
      };
      persist();
    }
  } catch {}
  // stop timers/warnings/sounds
  try { pauseGame(); } catch {}
  // close multiplayer room with leave message
  try { if (mpRoomId) { try { net.mpUpdate({ roomId: (game && game.roomId) || mpRoomId, pid: MP_PID, score: game.state.score, depth: game.state.depth * CONFIG.metersPerRow, chain: game.state.longest || 0, alive: false, row: game.state.row, col: game.state.col, items: JSON.stringify({ colors: S.colors }) }); } catch {} } } catch {}
  const po = $('pauseOverlay'); if (po) po.classList.remove('active');
  goHome();
}

function startLoop() {
  if (rafId) return;
  lastTick = performance.now();
  const loop = (now) => {
    // Rendering must never kill the loop: catch and continue.
    try {
      if (renderer) {
        renderer.tick(now);
        renderer.draw(now);
      }
    } catch (e) {
      noteRenderError(e);
    }
    // Move processing is independent so a render throw cannot eat a queued move.
    try {
      if (moveQueue.length && mode === 'play' && game && !game.state.over && !(game && game.paused)) {
        applyMove(moveQueue.shift(), false);
      try { updateItemStatus(); } catch {}
      }
    } catch (e) {
      noteRenderError(e);
    }
    // low-energy pulse + heartbeat
    try {
      if (mode === 'play' && game && game.state && !game.state.over && !(game && game.paused)) {
        const eb = $('energyBar');
        if (eb) eb.classList.toggle('low', (game.state.energy || 0) <= 10);
        if ((game.state.energy || 0) <= 10) {
          const now = performance.now();
          if (!game._lastHeartbeat || now - game._lastHeartbeat > 900) {
            game._lastHeartbeat = now;
            try { audio.soundHeartbeat(); } catch {}
          }
        }
      }
    } catch (e) {}
    // Magnet pulls: while active, pull every chain-colour gem in the 8 cells
    // around the miner at once (and again whenever new ones come into range).
    try {
      if (mode === 'play' && game && game.state && !game.state.over && !game.spectating && !game.selfDead && !game.mpDead && !(game && game.paused) && game.magnetUntil) {
        const now = performance.now();
        if (now < game.magnetUntil) {
          const st = game.state;
          if ((st.chain && st.chain.color) >= 0) {
            const targets = [];
            for (let dr = -1; dr <= 1; dr++) {
              for (let dc = -1; dc <= 1; dc++) {
                if (dr === 0 && dc === 0) continue;
                const rr = st.row + dr, cc = st.col + dc;
                if (rr < 0 || cc < 0 || cc >= (CONFIG.cols || 7)) continue;
                const key = rr * (CONFIG.cols || 7) + cc;
                if (st.mined && st.mined.has(key)) continue;
                const t2 = st.tileAt(st.seed, rr, cc);
                if (t2 !== (T.GEM0 + st.chain.color)) continue;
                targets.push({ r: rr, c: cc, d: Math.abs(dr) + Math.abs(dc) });
              }
            }
            if (targets.length > 0) {
              targets.sort((a, b) => a.d - b.d || a.r - b.r || a.c - b.c);
              const snapBefore = (game && game.multiplayer) ? boardSnapshot() : null;
              if (!game.magnetPulls) game.magnetPulls = [];
              for (const tg of targets) {
                const evs = magnetPull(st, tg.r, tg.c);
                game.magnetPulls.push({ i: (game.moves || []).length, r: tg.r, c: tg.c });
                for (const e of evs) {
                  if (e.type === 'magnetPull') {
                    if (!game.tutorial) discoveryEvent({ type: 'magnet_pull' });
                    try { renderer.notifyScorePop(e.pts, e.row, e.col); } catch {}
                    try { renderer.notifyGem(e.row, e.col, st.chain.color, st.chain.len); } catch {}
                    try { audio.soundGem(st.chain.color, st.chain.len); } catch {}
                    try { haptics.magnetTickPattern(); } catch {}
                  }
                  if (e.type === 'gem' && !game.tutorial) discoveryEvent({ type: 'gem', color: e.color, len: e.len, pts: e.pts });
                }
              }
              if (snapBefore) { const snapAfter = boardSnapshot(); emitBoardDiff(snapBefore, snapAfter); }
              try { ui.setHud({ score: st.score, energy: st.energy, maxEnergy: CONFIG.energyMax, flag: S.country || '', rank: null, chainLen: st.chain.len, chainColor: st.chain.color, depth: st.depth * CONFIG.metersPerRow }); } catch {}
              if (game.multiplayer && mpRoomId) {
                try { net.mpUpdate({ roomId: (game && game.roomId) || mpRoomId, pid: MP_PID, score: game.state.score, depth: game.state.depth * CONFIG.metersPerRow, chain: game.state.chain.len, energy: game.state.energy, alive: !game.state.over, row: game.state.row, col: game.state.col, items: JSON.stringify({ bombs: game.state.bombs || 0, shield: game.state.shield || 0, doubler: game.state.doublerCharges || 0, colors: S.colors }) }).catch(() => {}); } catch {}
              }
            }
          }
        } else {
          game.magnetUntil = 0;
        }
      }
      try { updateItemStatus(); } catch {}
    } catch (e) {
      noteRenderError(e);
    }
    // Candle proximity pull: a candle within ~2 tiles is pulled to the miner and collected.
    try {
      if (mode === 'play' && game && game.state && !game.state.over && !(game && game.paused)) {
        const st = game.state;
        const now = performance.now();
        const COLS = (CONFIG && CONFIG.cols) ? CONFIG.cols : 7;
        if (!game.candlePull) {
          let best = null, bestDist = 99;
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
              if (dr === 0 && dc === 0) continue;
              const rr = st.row + dr, cc = st.col + dc;
              if (rr < 0 || cc < 0 || cc >= COLS) continue;
              const key = rr * COLS + cc;
              if (st.mined && st.mined.has(key)) continue;
              let t2 = 0;
              try { t2 = st.tileAt(st.seed, rr, cc); } catch { t2 = 0; }
              if (t2 !== T.CANDLE) continue;
              const d = Math.abs(dr) + Math.abs(dc);
              if (d > 2) continue;
              if (d < bestDist) { bestDist = d; best = { r: rr, c: cc }; }
            }
          }
          if (best) game.candlePull = { r: best.r, c: best.c, start: now, duration: 360 };
        } else {
          const cp = game.candlePull;
          const key = cp.r * COLS + cp.c;
          if (st.mined && st.mined.has(key)) {
            game.candlePull = null;
          } else {
            let stillCandle = false;
            try { stillCandle = (st.tileAt(st.seed, cp.r, cp.c) === T.CANDLE); } catch { stillCandle = false; }
            if (!stillCandle) { game.candlePull = null; }
            else if (now - cp.start >= (cp.duration || 360)) {
              const snapBefore = (game && game.multiplayer) ? boardSnapshot() : null;
              if (!st.mined) st.mined = new Set();
              st.mined.add(key);
              const n = performance.now();
              const base = darkmode.candleLightMs();
              const extra = (game.lightUntil && n < game.lightUntil) ? 2000 : 0;
              game.lightUntil = n + base + extra;
              try { renderer.notifyFloat('+LIGHT', st.row, st.col, '#fff7c2', 900); } catch {}
              if (snapBefore) { const snapAfter = boardSnapshot(); emitBoardDiff(snapBefore, snapAfter); }
              try { audio.soundPickup(); } catch {}
              if (!game.tutorial) discoveryEvent({ type: 'item', item: 'candle' });
              game.candlePull = null;
            }
          }
        }
      }
    } catch (e) { noteRenderError(e); }
    try {
      if (mode === 'play' && game && game.tutorial && game.tutorialStart && (performance.now() - game.tutorialStart) >= 6000 && !game.tutorialEnding) {
        game.tutorialEnding = true;
        S.tutorialDone = true;
        // keep the same mine: just end tutorial mode, do not regenerate the board
        game.tutorial = false;
        game.tutorialStart = null;
        try {
          const tsk = $('tutorialSkip'); if (tsk) tsk.style.display = 'none';
        } catch {}
        try {
          if (game.practice) {
            S.run = { date: 'practice', salt: 0, practice: true, moves: '', seed: game.state.seed };
          } else {
            S.run = { date: game.date, salt: game.salt, practice: false, moves: '', seed: game.state.seed };
          }
        } catch {}
        persist();
        try { analytics.track('tutorial_complete'); } catch {}
        setTimeout(() => { try { game.tutorialEnding = false; } catch {} }, 120);
      }
    } catch {}
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
}

export { startLoop };
export { rockfallThreat, pickRockfallCols } from './rockfall.js';
if (typeof globalThis !== 'undefined') { globalThis.rockfallThreat = rockfallThreat; globalThis.pickRockfallCols = pickRockfallCols; }
export function __setRenderer(r) { renderer = r; }
export function __setGame(g) { game = g; }
export function __setMode(m) { mode = m; }
export function __resetMoveQueue() { moveQueue = []; }
export function __getMoveQueue() { return moveQueue; }
export function __applyMove(dir, auto) { return applyMove(dir, auto); }
export function __onRunEnd() { return onRunEnd(); }
export function __pauseGame() { return pauseGame(); }
export function __resumeGame() { return resumeGame(); }
export function __isPaused() { return !!(game && game.paused); }
if (typeof globalThis !== 'undefined') {
  globalThis.startLoop = startLoop;
  globalThis.__setRenderer = __setRenderer;
  globalThis.__setGame = __setGame;
  globalThis.__getGame = () => game;
  globalThis.__audioDebug = () => audio.audioDebug();
  globalThis.__setMode = __setMode;
  globalThis.__resetMoveQueue = __resetMoveQueue;
  globalThis.__getMoveQueue = __getMoveQueue;
  globalThis.__applyMove = __applyMove;

  globalThis.__onRunEnd = __onRunEnd;
  globalThis.__pauseGame = __pauseGame;
  globalThis.__resumeGame = __resumeGame;
  globalThis.__isPaused = __isPaused;
  globalThis.stopLoop = stopLoop;
}

function stopLoop() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

function persist() {
  store.save(S);
  try { profileSync.schedule(S); } catch {}
}

function showLegend() {
  ui.showScreen('legendOverlay');
  const el = $('legendOverlay');
  if (el) el.classList.add('active');
  paintLegend();
}

function paintLegend() {
  if (!renderer) return;
  const T = renderer.T;
  const sprites = renderer.sprites || {};
  document.querySelectorAll('.legendSym').forEach((cv) => {
    const kind = cv.dataset.kind;
    cv.width = T;
    cv.height = T;
    cv.style.width = T + 'px';
    cv.style.height = T + 'px';
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, T, T);
    let spr = null;
    if (kind === 'empty') spr = sprites.empty;
    else if (kind === 'dirt') spr = sprites.dirt0;
    else if (kind === 'rock') spr = sprites.rock0;
    else if (kind === 'hardRock') spr = sprites.hardRock;
    else if (kind === 'rockfall') spr = sprites.rockfall0;
    else if (kind === 'battery') spr = sprites.battery;
    else if (kind === 'gem0') spr = sprites.gem0;
    else if (kind === 'gem1') spr = sprites.gem1;
    else if (kind === 'speedPick') spr = sprites.speedPick;
    else if (kind === 'shield') spr = sprites.shield;
    else if (kind === 'magnet') spr = sprites.magnet;
    else if (kind === 'doubler') spr = sprites.doubler;
    else if (kind === 'bomb') spr = sprites.bomb;
    else if (kind === 'geode') spr = sprites.geode;
    else if (kind === 'rubble') spr = sprites.rubble;
    else if (kind === 'cracked') spr = sprites.rock0;
    else if (kind === 'outline') {
      ctx.strokeStyle = 'rgba(245,197,24,0.9)';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, T - 4, T - 4);
      return;
    } else if (kind === 'miner') {
      ctx.fillStyle = '#F5C518';
      ctx.beginPath();
      ctx.arc(T / 2, T / 2, T * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a120e';
      ctx.beginPath();
      ctx.arc(T / 2, T / 2 - T * 0.05, T * 0.08, 0, Math.PI * 2);
      ctx.fill();
      return;
    } else if (kind === 'ceiling') {
      ctx.fillStyle = '#6b6b6b';
      ctx.fillRect(0, 0, T, T);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let i = 0; i < 8; i++) ctx.fillRect((i * 7) % T, (i * 11) % T, 2, 2);
      return;
    }
    if (spr) ctx.drawImage(spr, 0, 0, T, T);
    if (kind === 'cracked') {
      ctx.strokeStyle = 'rgba(20,20,20,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(T * 0.3, 2);
      ctx.lineTo(T * 0.5, T * 0.5);
      ctx.lineTo(T * 0.35, T - 2);
      ctx.stroke();
    }
  });
}

function hideLegend() {
  const el = $('legendOverlay');
  if (el) el.classList.remove('active');
  if (mode === 'home') ui.showScreen('home');
  else ui.showScreen('play');
  S.legendClosed = true;
  persist();
}

function goHome() {
  hideExpeditionUi();
  closeSettings();
  if (game && game._rockTimers) {
    game._rockTimers.forEach((t) => clearTimeout(t));
    game._rockTimers = [];
    if (game.rockWarnings) game.rockWarnings = [];
    game.rockWarning = null;
  }
  if (game && game._lavaTimers) {
    game._lavaTimers.forEach((t) => clearTimeout(t));
    game._lavaTimers = [];
  }
  if (renderer) renderer.lavaRow = null;
  const tp = $('tutorialPrompt');
  if (tp) tp.style.display = 'none';
  const ts = $('tutorialSkip');
  if (ts) ts.style.display = 'none';
  const hand = $('hand');
  if (hand) hand.classList.remove('show');
  const joinOverlay = $('joinCodeOverlay');
  if (joinOverlay) joinOverlay.classList.remove('active');
  const mpWaiting = $('mpWaiting');
  if (mpWaiting) mpWaiting.classList.remove('active');
  mpWaitingShown = false;
  mode = 'home';
  game = null;
  const _po = $('pauseOverlay'); if (_po) _po.classList.remove('active');
  if (mpRoomId) cancelMp();
  const rs = $('roomStrip');
  if (rs) { rs.style.display = 'none'; rs.innerHTML = ''; }
  stopLoop();
  // clear any leftover play canvas and sprite lists
  if (renderer) {
    renderer.game = null;
    renderer.gems = [];
    renderer.rockFalls = [];
    renderer.scorePops = [];
    renderer.particles = [];
    renderer.moveAnim = null;
    try {
      const ctx = renderer.ctx;
      ctx.clearRect(0, 0, renderer.canvas.width, renderer.canvas.height);
    } catch {}
  }
  ui.showScreen('home');
  const homeEl = $('home');
  if (homeEl) { try { homeEl.scrollTop = 0; } catch {} }
  const rec = S.record || { bestScore: 0, bestDepth: 0, bestChain: 0 };
  const recEl = $('record');
  if (recEl) {
    if ((rec.bestScore || 0) > 0) {
      recEl.style.display = '';
      recEl.textContent = i18n.t('home.record', {
        best: rec.bestScore || 0,
        depth: rec.bestDepth || 0,
        chain: rec.bestChain || 0,
      });
    } else {
      recEl.style.display = 'none';
      recEl.textContent = '';
    }
  }
  const hudEl = document.querySelector('.hud');
  if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap');
  if (chainEl) chainEl.style.display = 'none';
  const glh = $('goalLine');
  if (glh) glh.style.display = 'none';
  const lrb = $('legendRunBtn');
  if (lrb) lrb.style.display = 'none';
  flushDiscoveryReveals();
  refreshHome();
  // retry pending
  flushPending();
}

function setBtn(id, iconName, text, size = 18) {
  const el = $(id);
  if (!el) return;
  el.innerHTML = (iconName ? ui.icon(iconName, size) : '') + (text ? (iconName ? ' ' : '') + text : '');
}

function applyButtonLabels() {
  setBtn('legendBtn', 'globe', i18n.t('home.legend'));
  setBtn('minerBtn', 'pickaxe', i18n.t('miner.btn'));
  setBtn('practiceBtn', 'pickaxe', i18n.t('home.expedition'));
  setBtn('startExpeditionBtn', 'pickaxe', 'START EXPEDITION');
  setBtn('howtoBtn', 'home', i18n.t('home.howto'));
  setBtn('flagBtn', 'flag', i18n.t('home.myCountry'));
  setBtn('countryBtn', 'globe', i18n.t('home.ranking'));
  setBtn('homeSoundBtn', S.mute ? 'soundOff' : 'sound', i18n.t('home.sound'));
  setBtn('langBtn', 'globe', i18n.langLabel(i18n.getLang()));
  setBtn('howtoBack', 'home', i18n.t('home.home'));
  setBtn('legendClose', 'home', i18n.t('home.close'));
  setBtn('homeBtn', 'home', i18n.t('home.home'));
  setBtn('againBtn', 'retry', i18n.t('home.tryAgain'));
  setBtn('shareBtn', 'share', i18n.t('home.share'));
  setBtn('countriesBtn', 'globe', i18n.t('home.ranking'));
  setBtn('pickerBack', 'home', i18n.t('home.home'));
  setBtn('pickerSkip', 'home', i18n.t('home.skip'));
  setBtn('countryBack', 'home', i18n.t('home.home'));
}

function switchLanguage() {
  S.lang = i18n.nextLang();
  i18n.setLang(S.lang);
  persist();
  i18n.apply(document);
  applyButtonLabels();
  if (mode === 'home') refreshHome();
  else if (mode === 'dead' && game) renderDeadCard();
  try { ui.toast(i18n.langLabel(i18n.getLang())); } catch {}
}

function refreshHomeLegacy() {
  const date = todayUtc();
  const day = S.days[date] || { attempts: [], best: 0, salt: 0, submitted: false };
  const used = day.attempts.length;
  ui.setAttemptDots(used);
  ui.setBest(day.best || 0);
  ui.setStreak(S.streak.n);
  const bestEl = $('homeStatBest');
  if (bestEl) bestEl.textContent = String(day.best || 0);
  const rec = S.record || { bestScore: 0, bestDepth: 0, bestChain: 0 };
  const recScoreEl = $('homeStatRecord');
  if (recScoreEl) recScoreEl.textContent = String(rec.bestScore || 0);
  const depthEl = $('homeStatDepth');
  if (depthEl) depthEl.textContent = String(rec.bestDepth || 0) + 'm';
  const chainEl = $('homeStatChain');
  if (chainEl) chainEl.textContent = 'x' + String(rec.bestChain || 0);
  const oreEl = $('homeOre');
  if (oreEl) oreEl.textContent = 'Coins: ' + String(economy.getCoins(S));
  const streakBadge = $('homeStatStreak');
  if (streakBadge) streakBadge.innerHTML = (S.streak && S.streak.n > 0) ? (ui.icon('streak', 14) + ' ' + S.streak.n) : '';
  const triesCount = $('triesCount');
  if (triesCount) triesCount.textContent = Math.max(0, CONFIG.maxAttempts - used) + '/' + CONFIG.maxAttempts;
  const noTries = $('noTriesMsg');
  if (noTries) noTries.style.display = used >= CONFIG.maxAttempts ? '' : 'none';
  const playBtn = $('playBtn');
  if (playBtn) {
    if (used >= CONFIG.maxAttempts) {
      playBtn.innerHTML = ui.icon('lock', 28) + ' ' + i18n.t('home.done');
      playBtn.disabled = true;
    } else {
      playBtn.innerHTML = ui.icon('play', 28) + ' ' + i18n.t('home.play');
      playBtn.disabled = false;
    }
  }
  const country = S.country;
  const flagEl = $('homeStatFlag');
  if (flagEl) {
    flagEl.innerHTML = '';
    const fi = country ? flagImg(country) : null;
    if (fi) {
      flagEl.appendChild(fi);
      const code = document.createElement('span');
      code.textContent = country;
      code.style.marginLeft = '4px';
      code.style.fontSize = '11px';
      code.style.fontWeight = '700';
      flagEl.appendChild(code);
      flagEl.style.display = '';
    } else {
      flagEl.innerHTML = ui.icon('globe', 18);
      flagEl.style.display = '';
    }
  }
  const rankEl = $('homeStatRank');
  if (rankEl) {
    rankEl.textContent = i18n.t('load.loading');
    rankEl.classList.add('loading');
  }
  // Cards load after the home screen is already usable from saved state.
  const ev = eventForWeek(todayUtc());
  const card = $('eventCard');
  if (card) {
    card.style.display = '';
    card.style.borderColor = ev.mood;
    const ready = card.dataset ? card.dataset.ready : '1';
    if (!ready) {
      card.innerHTML = '';
      const ld = document.createElement('div');
      ld.className = 'cardLoad';
      ld.textContent = i18n.t('load.loading');
      card.appendChild(ld);
    }
  }
  const renderEventCard = () => {
    try {
      if (!card) return;
      card.innerHTML = '';
      const title = document.createElement('div');
      title.className = 'evTitle'; title.textContent = 'This week: ' + ev.name;
      card.appendChild(title);
      const goal = document.createElement('div'); goal.className = 'evGoal';
      const best = (S.eventBestWeek === ev.week) ? (S.eventBestDepth || 0) : 0;
      goal.textContent = 'Goal: ' + ev.goalM + 'm  ·  Best: ' + best + 'm';
      card.appendChild(goal);
      const rule = document.createElement('div'); rule.className = 'evRule'; rule.textContent = ev.rule;
      card.appendChild(rule);
      const bar = document.createElement('div'); bar.className = 'evBar';
      const fill = document.createElement('div'); fill.className = 'evFill';
      fill.style.width = Math.min(100, Math.round((best / Math.max(1, ev.goalM)) * 100)) + '%';
      bar.appendChild(fill); card.appendChild(bar);
      if (S.eventClaimedWeek === ev.week) {
        const done = document.createElement('div'); done.className = 'evDone'; done.textContent = 'Reward claimed';
        card.appendChild(done);
      }
      if (card.dataset) card.dataset.ready = ev.week;
    } catch {}
  };
  const renderHomeRank = () => {
    if (!rankEl) return;
    const offlineNow = net.isOfflineNow();
    if (!country) { rankEl.textContent = '—'; rankEl.classList.remove('loading'); return; }
    const showOffline = () => { rankEl.textContent = i18n.t('load.offline'); rankEl.classList.remove('loading'); };
    if (offlineNow) { showOffline(); return; }
    net.fetchDaily(todayUtc()).then((data) => {
      if (!data) { showOffline(); return; }
      const minPlayers = (data && data.minPlayers) || 5;
      const countries = (data && data.countries) || [];
      const ranked = countries.filter((c) => (c.n || 0) >= minPlayers).slice().sort((a, b) => (b.shrunk || b.avg || 0) - (a.shrunk || a.avg || 0));
      const own = countries.find((c) => c.c === country);
      const idx = ranked.findIndex((c) => c.c === country);
      if (own && idx >= 0) rankEl.textContent = '#' + (idx + 1);
      else if (own && (own.n || 0) >= minPlayers) rankEl.textContent = '#' + (ranked.length + 1);
      else rankEl.textContent = '—';
      rankEl.classList.remove('loading');
    }).catch(showOffline);
  };
  updateCountdown();
  const later = () => {
    renderEventCard();
    renderHomeRank();
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { setTimeout(later, 0); });
  else setTimeout(later, 0);
}

// VEIN 2.0 home renderer. Updates the static home markup in index.html.
function refreshHome() {
  const date = todayUtc();
  const day = S.days[date] || { attempts: [], best: 0, salt: 0, submitted: false };
  const used = (day.attempts || []).length;
  const left = Math.max(0, CONFIG.maxAttempts - used);
  ui.setAttemptDots(used);
  ui.setBest(day.best || 0);
  ui.setStreak((S.streak && S.streak.n) || 0);
  const coins = economy.getCoins(S);
  const crystals = economy.getCrystals(S);
  const lvl = economy.getLevelInfo(S);
  // Top header
  const coinsEl = $('homeCoins');
  if (coinsEl) { const v = coinsEl.querySelector('.v-currency__value'); if (v) v.textContent = String(coins); }
  const cryEl = $('homeCrystals');
  if (cryEl) { const v = cryEl.querySelector('.v-currency__value'); if (v) v.textContent = String(crystals); }
  const badge = $('homeLevelBadge');
  if (badge) badge.textContent = 'Lv ' + lvl.level;
  // Hero progress line
  const hp = $('heroProgress');
  if (hp) {
    const exp = S.expedition;
    if (exp && exp.status === 'active') {
      const lv = exp.activeLevel ? exp.activeLevel.index + 1 : Math.min((exp.levelIndex || 0) + 1, expState.EXPEDITION_LEVELS);
      hp.textContent = exp.activeLevel
        ? `Level ${lv} of ${expState.EXPEDITION_LEVELS} · in progress`
        : `Level ${lv} of ${expState.EXPEDITION_LEVELS} · choose a route`;
    } else if (exp && exp.status === 'complete') {
      hp.textContent = exp.failed ? 'Expedition ended · play again' : 'Expedition complete · play again';
    } else {
      hp.textContent = 'No expedition yet · unlimited digs';
    }
  }
  // Daily activity cards
  const playBtn = $('playBtn');
  const mineStatus = $('dailyMineStatus');
  if (mineStatus) mineStatus.textContent = left > 0 ? `${left} of ${CONFIG.maxAttempts} tries left` : 'No tries left today';
  if (playBtn) playBtn.disabled = left <= 0;
  const ms = syncMissions();
  const done = ms.list.filter((m) => m.completed).length;
  const ready = ms.list.some((m) => m.completed && !m.claimed);
  const msStatus = $('dailyMissionsStatus');
  if (msStatus) msStatus.textContent = `${done}/3 complete${ready ? ' · reward ready' : ''}`;
  const cal = missions.calendarInfo(ms, date);
  const today = cal.days[cal.todayIndex] || cal.days[0];
  const rwStatus = $('dailyRewardStatus');
  if (rwStatus) rwStatus.textContent = today ? `Day ${today.index + 1} · ${today.claimed ? 'Claimed today' : 'Available now'}` : 'Daily reward';
  // Progression
  const lvlText = $('homeLevelText');
  if (lvlText) lvlText.textContent = 'Level ' + lvl.level;
  const xpBar = $('homeXpBar');
  if (xpBar) xpBar.innerHTML = components.progressBar({ value: lvl.progress || 0, showValue: false, label: 'Level progress' });
  const nextEl = $('homeNextReward');
  if (nextEl) {
    const next = lvl.level + 1;
    const rw = economy.levelRewardFor(next);
    nextEl.innerHTML = `Next: <strong>Level ${next}</strong> · <strong>+${rw.coins} coins</strong>${rw.crystals ? ' + 1 crystal' : ''} · ${lvl.xpIntoLevel}/${lvl.xpToNextLevel} XP`;
  }
  const dc = ensureDiscoveries();
  const colStatus = $('homeCollectionStatus');
  if (colStatus) colStatus.textContent = discoveries.foundCount(dc) + ' / ' + discoveries.DISCOVERY_TOTAL + ' found';
  const ach = ensureAchievements();
  const achStatus = $('homeAchievementsStatus');
  if (achStatus) {
    let n = 0;
    for (const def of achievements.ACHIEVEMENTS) if (ach.unlocked && ach.unlocked[def.id]) n += 1;
    achStatus.textContent = n + ' / ' + achievements.ACHIEVEMENT_TOTAL + ' unlocked';
  }
  updateCountdown();
  if (mode === 'home') showBottomNav('home');
}

function renderMissions() {
  const el = $('missions');
  if (!el) return;
  const day = todayUtc();
  const ms = syncMissions();
  const cal = missions.calendarInfo(ms, day);
  el.innerHTML = missionView.missionsHtml({
    day,
    list: ms.list,
    calendar: cal,
    coins: economy.getCoins(S),
    crystals: economy.getCrystals(S),
    pop: missionsPop,
  });
}

function showMissionsPop(text) {
  missionsPop = text;
  if (missionsPopTimer) clearTimeout(missionsPopTimer);
  missionsPopTimer = setTimeout(() => { missionsPop = null; if (mode === 'missions') renderMissions(); }, 1600);
}

function openMissions(scrollToCalendar) {
  mode = 'missions';
  missionsPop = null;
  closeSettings();
  hideExpeditionUi();
  if (game) { stopRunTimers(); stopLoop(); game = null; }
  const hudEl = document.querySelector('.hud'); if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap'); if (chainEl) chainEl.style.display = 'none';
  const lrb = $('legendRunBtn'); if (lrb) lrb.style.display = 'none';
  renderMissions();
  ui.showScreen('missions');
  showBottomNav('missions');
  if (scrollToCalendar) {
    setTimeout(() => {
      const c = document.querySelector('#missions .msCalendar');
      if (c && c.scrollIntoView) c.scrollIntoView({ block: 'start' });
    }, 60);
  }
}

function rewardPopText(rw) {
  const r = rw || {};
  const bits = [];
  if (r.coins) bits.push('+' + r.coins + ' coins');
  if (r.xp) bits.push('+' + r.xp + ' XP');
  if (r.crystals) bits.push('+' + r.crystals + ' crystal');
  return bits.join(' · ') || 'Reward claimed';
}

function claimMissionById(id) {
  const ms = syncMissions();
  const res = missions.claimMission(ms, id, grantMissionReward);
  if (res.ok) {
    // Honest lifetime counter for the Mission Runner achievement.
    achievements.bumpAchievementStat(ensureAchievements(), 'missionsClaimed', 1);
    persist();
    evaluateAchievements();
    showMissionsPop(rewardPopText(res.reward));
    renderMissions();
    try { ui.toast('Reward claimed'); } catch {}
  } else if (res.error === 'already-claimed') {
    renderMissions();
  }
}

function claimTodayCalendar() {
  const day = todayUtc();
  const ms = syncMissions();
  const res = missions.claimCalendarDay(ms, day, grantMissionReward);
  if (res.ok) {
    persist();
    showMissionsPop(rewardPopText(res.reward));
    renderMissions();
    try { ui.toast('Daily reward claimed'); } catch {}
  } else if (res.error === 'already-claimed') {
    renderMissions();
  }
}

function handleMissionsClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('#missionsBack')) { goHome(); return; }
  const m = t.closest('[data-claim-mission]');
  if (m) { claimMissionById(m.getAttribute('data-claim-mission')); return; }
  if (t.closest('[data-claim-day]') || t.closest('#msCalClaimBtn')) { claimTodayCalendar(); }
}

function openSettings() {
  updateSettingsLabels();
  const el = $('settingsModal');
  if (el) el.classList.add('is-open');
}
function closeSettings() {
  const el = $('settingsModal');
  if (el) el.classList.remove('is-open');
}
function updateSettingsLabels() {
  const soundVal = $('settingsSoundVal'); if (soundVal) soundVal.textContent = S.mute ? 'Off' : 'On';
  const vibeVal = $('settingsVibeVal'); if (vibeVal) vibeVal.textContent = (S.vibe !== false) ? 'On' : 'Off';
  const langVal = $('settingsLangVal'); if (langVal) langVal.textContent = i18n.langLabel(i18n.getLang());
}

// VEIN 2.0 Workshop: six upgrades, prices and effects from engine/upgrades.js.
function upgradeLevels() {
  if (!S.upgrades || typeof S.upgrades !== 'object') S.upgrades = upgrades.defaultUpgrades();
  return S.upgrades;
}

function currentExpeditionMods() {
  return upgrades.expeditionMods(upgradeLevels());
}

function renderWorkshop() {
  const el = $('workshop');
  if (!el) return;
  const keep = el.scrollTop;
  el.innerHTML = workshopView.workshopHtml({
    levels: upgradeLevels(),
    coins: economy.getCoins(S),
    crystals: economy.getCrystals(S),
  });
  try { el.scrollTop = keep; } catch {}
}

function openWorkshop() {
  mode = 'workshop';
  upgradeBusy = false;
  closeSettings();
  hideExpeditionUi();
  if (game) { stopRunTimers(); stopLoop(); game = null; }
  const hudEl = document.querySelector('.hud'); if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap'); if (chainEl) chainEl.style.display = 'none';
  const lrb = $('legendRunBtn'); if (lrb) lrb.style.display = 'none';
  renderWorkshop();
  ui.showScreen('workshop');
  showBottomNav('workshop');
}

function showWorkshopFloat(text) {
  const slot = $('wsFloatSlot');
  if (!slot) return;
  slot.innerHTML = `<div class="wsRewardFloat" role="status">${ui.icon('upgrades', 16)}<span>${text}</span></div>`;
  if (wsFloatTimer) clearTimeout(wsFloatTimer);
  wsFloatTimer = setTimeout(() => { const s = $('wsFloatSlot'); if (s) s.innerHTML = ''; }, 1600);
}

function handleWorkshopClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('#workshopBack')) { goHome(); return; }
  const btn = t.closest('[data-buy-upgrade]');
  if (!btn) return;
  if (upgradeBusy || btn.classList.contains('is-loading')) return;
  const id = btn.getAttribute('data-buy-upgrade');
  const expected = Number(btn.getAttribute('data-level'));
  const levels = upgradeLevels();
  const cur = levels[id] || 0;
  if (cur >= upgrades.MAX_UPGRADE_LEVEL) { renderWorkshop(); return; }
  const price = upgrades.priceFor(id, cur);
  if (economy.getCoins(S) < price) {
    // Short toast only: no state changes, no layout change.
    try { ui.toast('Not enough coins'); } catch {}
    return;
  }
  // Brief busy state. The purchase itself is one atomic economy transaction
  // guarded by the level the player saw (expectedLevel), so a second tap cannot
  // buy again and a reload mid-flow never double spends.
  upgradeBusy = true;
  btn.classList.add('is-loading');
  btn.disabled = true;
  const card = btn.closest('[data-upgrade-card]');
  if (card) card.classList.add('is-busy');
  setTimeout(() => {
    try {
      if (mode !== 'workshop') { upgradeBusy = false; return; }
      const res = upgrades.buyUpgrade(levels, id, expected, (cost, txId) => economy.spendCoins(S, cost, 'upgrade', txId));
      upgradeBusy = false;
      if (!res.ok) {
        if (res.error === 'insufficient') { try { ui.toast('Not enough coins'); } catch {} }
        else if (res.error !== 'stale' && res.error !== 'maxed') { try { ui.toast('Purchase failed'); } catch {} }
        renderWorkshop();
        return;
      }
      payLevelsAndNotify();
      persist();
      evaluateAchievements();
      // Re-render in place (scroll kept): the bought card shows its new level
      // and every other card updates its price style for the new balance.
      // Then the confirm float appears over the screen.
      renderWorkshop();
      const name = (upgrades.UPGRADE_META[id] && upgrades.UPGRADE_META[id].name) || id;
      showWorkshopFloat(`${name} · Level ${res.level} / ${upgrades.MAX_UPGRADE_LEVEL}`);
    } catch {
      upgradeBusy = false;
      renderWorkshop();
    }
  }, 260);
}

// VEIN 2.0 Collection screen: a cabinet of finds driven by S.discoveries.
function openCollection() {
  mode = 'collection';
  collectionFilter = 'all';
  collectionSelected = null;
  closeSettings();
  hideExpeditionUi();
  if (game) { stopRunTimers(); stopLoop(); game = null; }
  const hudEl = document.querySelector('.hud'); if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap'); if (chainEl) chainEl.style.display = 'none';
  const lrb = $('legendRunBtn'); if (lrb) lrb.style.display = 'none';
  renderCollection();
  ui.showScreen('collection');
  showBottomNav('collection');
}

function renderCollection() {
  const el = $('collection');
  if (!el) return;
  const keep = el.scrollTop;
  const disc = ensureDiscoveries();
  if (collectionSelected && !discoveries.DISCOVERY_BY_ID[collectionSelected]) collectionSelected = null;
  el.innerHTML = collectionView.collectionHtml({
    found: disc.found,
    filter: collectionFilter,
    selected: collectionSelected,
    coins: economy.getCoins(S),
    crystals: economy.getCrystals(S),
  });
  try { el.scrollTop = keep; } catch {}
}

function handleCollectionClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('#collectionBack')) { goHome(); return; }
  const chip = t.closest('[data-col-filter]');
  if (chip) {
    collectionFilter = chip.getAttribute('data-col-filter') || 'all';
    collectionSelected = null;
    renderCollection();
    const el = $('collection');
    if (el) { try { el.scrollTop = 0; } catch {} }
    return;
  }
  if (t.closest('[data-col-close]') || (t.matches && t.matches('[data-col-backdrop]'))) {
    collectionSelected = null;
    renderCollection();
    return;
  }
  const tile = t.closest('[data-col-tile]');
  if (tile) {
    collectionSelected = tile.getAttribute('data-col-tile');
    renderCollection();
  }
}

// Upgrade (a): pay ore (coins) for each cracked rock in an Expedition.
// The stable transaction id stops a second payment on replay or resume.
// VEIN 2.0 Competition screen: Daily tab (daily mine board + local Chase board)
// and Weekly tab (weekly challenge board, countdown and Play this week).
function localWeeklyInfo(period) {
  const w = S.weekly;
  if (w && w.period === period) {
    return { period, best: Number(w.best) || 0, depth: Number(w.depth) || 0, longest: Number(w.longest) || 0, rank: w.rank || null };
  }
  return { period, best: 0, depth: 0, longest: 0, rank: null };
}

function localDailyBest(date) {
  const day = S.days && S.days[date];
  if (!day) return 0;
  let best = Number(day.best) || 0;
  for (const a of day.attempts || []) best = Math.max(best, Number(a && a.score) || 0);
  return best;
}

function openCompetition() {
  mode = 'competition';
  closeSettings();
  hideExpeditionUi();
  if (game) { stopRunTimers(); stopLoop(); game = null; }
  const hudEl = document.querySelector('.hud'); if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap'); if (chainEl) chainEl.style.display = 'none';
  const lrb = $('legendRunBtn'); if (lrb) lrb.style.display = 'none';
  if (compState.tab !== 'weekly') compState.tab = 'daily';
  if (compState.tab === 'weekly') compState.weekly.status = 'loading';
  else compState.daily.status = 'loading';
  renderCompetition();
  ui.showScreen('competition');
  showBottomNav('competition');
  refreshCompetition();
}

function renderCompetition() {
  const el = $('competition');
  if (!el) return;
  const keep = el.scrollTop;
  const today = todayUtc();
  const localPeriod = weekly.weeklyPeriodKey(Date.now());
  const w = compState.weekly;
  const ready = w.status === 'ready' && w.period;
  const period = ready ? w.period : localPeriod;
  const bounds = weekly.weeklyPeriodBounds(period);
  const end = ready && w.end ? w.end : bounds.end;
  const offset = ready && Number.isFinite(w.offset) ? w.offset : 0;
  const remainingMs = Math.max(0, end - (Date.now() + offset));
  el.innerHTML = competitionView.competitionHtml({
    tab: compState.tab,
    coins: economy.getCoins(S),
    crystals: economy.getCrystals(S),
    country: S.country,
    pid: S.pid,
    winsNote: i18n.t('country.winsNote'),
    daily: { ...compState.daily, localBest: localDailyBest(today) },
    chase: S.chaseRecord || { bestScore: 0, bestDepth: 0 },
    weekly: {
      ...w,
      period,
      seed: ready && w.seed ? w.seed : weekly.weeklySeed(localPeriod),
      remainingMs,
      local: localWeeklyInfo(localPeriod),
    },
  });
  try { el.scrollTop = keep; } catch {}
}

async function refreshCompetition() {
  const seq = ++competitionSeq;
  const tab = compState.tab;
  if (tab === 'daily') {
    compState.daily.status = 'loading';
    renderCompetition();
    const date = todayUtc();
    if (net.isOfflineNow() || !net.hasBackend()) {
      compState.daily = { status: 'offline', date, countries: [], winsByCountry: {}, totalPlayers: 0 };
      if (seq === competitionSeq) renderCompetition();
      return;
    }
    try {
      const data = await net.fetchDaily(date);
      if (seq !== competitionSeq) return;
      if (!data) {
        compState.daily = { status: 'offline', date, countries: [], winsByCountry: {}, totalPlayers: 0 };
        renderCompetition();
        return;
      }
      const countries = (Array.isArray(data.countries) ? data.countries.slice() : [])
        .map((c) => ({ c: c.c, n: Number(c.n) || 0, avg: Number(c.avg) || 0 }))
        .sort((a, b) => (b.avg - a.avg) || (b.n - a.n) || String(a.c).localeCompare(String(b.c)));
      const totalPlayers = Number((data.global && data.global.n) || 0) || countries.reduce((a, c) => a + c.n, 0);
      const mpData = await net.mpRanking().catch(() => null);
      if (seq !== competitionSeq) return;
      const winsByCountry = {};
      if (mpData && Array.isArray(mpData.countries)) {
        for (const c of mpData.countries) winsByCountry[c.c] = c.wins || 0;
      }
      compState.daily = { status: 'ready', date, countries, winsByCountry, totalPlayers };
    } catch (e) {
      if (seq !== competitionSeq) return;
      compState.daily = { status: 'offline', date, countries: [], winsByCountry: {}, totalPlayers: 0 };
    }
    if (seq === competitionSeq) renderCompetition();
  } else {
    compState.weekly.status = 'loading';
    renderCompetition();
    if (net.isOfflineNow() || !net.hasBackend()) {
      compState.weekly = { ...compState.weekly, status: 'offline', entries: [], me: null, total: 0 };
      if (seq === competitionSeq) renderCompetition();
      return;
    }
    try {
      const data = await net.fetchWeekly(S.pid);
      if (seq !== competitionSeq) return;
      if (!data || !data.period) {
        compState.weekly = { ...compState.weekly, status: 'offline', entries: [], me: null, total: 0 };
        renderCompetition();
        return;
      }
      const bounds = weekly.weeklyPeriodBounds(data.period);
      compState.weekly = {
        status: 'ready',
        period: data.period,
        seed: data.seed || weekly.weeklySeed(data.period),
        offset: Number(data.serverTime) - Date.now(),
        end: Number(data.periodEnd) || bounds.end,
        entries: Array.isArray(data.entries) ? data.entries : [],
        me: data.me || null,
        total: Number(data.total) || 0,
      };
    } catch (e) {
      if (seq !== competitionSeq) return;
      compState.weekly = { ...compState.weekly, status: 'offline', entries: [], me: null, total: 0 };
    }
    if (seq === competitionSeq) renderCompetition();
  }
}

function updateCompetitionCountdown() {
  if (mode !== 'competition') return;
  const el = document.querySelector('[data-comp-countdown]');
  if (!el) return;
  const w = compState.weekly;
  const ready = w.status === 'ready' && w.period;
  const period = ready ? w.period : weekly.weeklyPeriodKey(Date.now());
  const end = ready && w.end ? w.end : weekly.weeklyPeriodBounds(period).end;
  const offset = ready && Number.isFinite(w.offset) ? w.offset : 0;
  el.textContent = competitionView.countdownText(Math.max(0, end - (Date.now() + offset)));
}

function handleCompetitionClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('#competitionBack')) { goHome(); return; }
  const tabBtn = t.closest('[data-comp-tab]');
  if (tabBtn) {
    const tab = tabBtn.getAttribute('data-comp-tab') === 'weekly' ? 'weekly' : 'daily';
    if (tab !== compState.tab) {
      compState.tab = tab;
      const el = $('competition');
      if (el) { try { el.scrollTop = 0; } catch {} }
      refreshCompetition();
    }
    return;
  }
  if (t.closest('[data-comp-action="play-weekly"]')) {
    startWeeklyRun();
    return;
  }
  if (t.closest('[data-comp-share]')) {
    const w = (compState && compState.weekly) || {};
    const local = w.local || {};
    const score = (w.me && w.me.best != null) ? (Number(w.me.best) || 0) : (Number(local.best) || 0);
    const depth = (w.me && Number.isFinite(Number(w.me.depth))) ? Number(w.me.depth) : (Number(local.depth) || 0);
    if (score > 0) {
      try { shareCard.shareCardResult({ mode: 'Weekly', depth, score, level: economy.getLevelInfo(S).level, name: S.name || '' }); } catch {}
    }
    return;
  }
}

function grantExpeditionOre(exp, levelIndex, e) {
  if (!exp || !e || !(e.amount > 0)) return;
  const txId = `exp:ore:${exp.id}:${levelIndex}:${e.key}`;
  const res = economy.addCoins(S, e.amount, 'ore', txId);
  if (res && res.ok) {
    try { renderer.notifyFloat('+' + e.amount + ' coin' + (e.amount === 1 ? '' : 's'), e.row, e.col, '#f3c66a', 900); } catch {}
  }
}

function updateCountdown() {
  const date = todayUtc();
  const day = S.days[date] || { attempts: [] };
  const end = Date.parse(date + 'T00:00:00Z') + 86400000;
  const ms = Math.max(0, end - Date.now());
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const t = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  ui.setCountdown(t);
  const timer = $('dailyMineTimer');
  if (timer) {
    const left = Math.max(0, CONFIG.maxAttempts - ((day.attempts || []).length));
    timer.textContent = left > 0 ? '' : 'New mine in ' + t;
  }
}

function resumeRunIfAny() {
  if (!S.run) return false;
  if (S.run.date !== todayUtc() && !S.run.practice) {
    // stale ranked run from another day: discard
    S.run = null;
    persist();
    return false;
  }
  return true;
}

function startRun(practice) {
  ensureAudio();
  hideExpeditionUi();
  hideBottomNav();
  const date = todayUtc();
  if (!practice) {
    const day = S.days[date] || { attempts: [], best: 0, salt: 0 };
    if ((day.attempts || []).length >= CONFIG.maxAttempts) return;
    if (!S.days[date]) {
      S.days[date] = { salt: dailySalt(date), attempts: [], best: 0, submitted: false };
    }
    const salt = S.days[date].salt;
    const seed = dailySeed(date, salt);
    // prev tunnel: best attempt moves
    let prev = null;
    const bestAtt = (S.days[date].attempts || []).reduce((a, b) => (b.score > (a ? a.score : -1) ? b : a), null);
    if (bestAtt) {
      try {
        prev = decodeMoves(bestAtt.moves).map((m, i) => null);
      } catch {}
    }
    // compute prev tunnel positions
    let prevTunnel = null;
    if (bestAtt) {
      try {
        const moves = decodeMoves(bestAtt.moves);
        const st = createState(seed);
        const positions = [{ row: st.row, col: st.col }];
        for (const m of moves) {
          step(st, m);
          positions.push({ row: st.row, col: st.col });
        }
        prevTunnel = positions;
      } catch {}
    }
    game = {
      state: createState(seed),
      practice: false,
      date,
      salt,
      moves: [],
      prevTunnel,
      tutorial: false,
      started: false,
      attemptConsumed: false,
      maxTierThisRun: -1,
      goal: null,
      beatTarget: null,
      beatRun: false,
    };
    const isBeat = !!(S.beatTarget && S.beatTarget.date === date);
    if (isBeat) {
      game.practice = true;
      game.beatRun = true;
      game.beatTarget = S.beatTarget.score;
      S.run.beatTarget = S.beatTarget.score;
    }
    game.goal = goals.pickGoal(seed);
    S.run = { date, salt, practice: game.practice, moves: '', seed, beatTarget: game.beatTarget };
    persist();
  } else {
    // practice: random seed
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const seed = 'vein1|practice|' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    game = {
      state: createState(seed),
      practice: true,
      date: null,
      salt: 0,
      moves: [],
      prevTunnel: null,
      tutorial: false,
      started: false,
      attemptConsumed: false,
      maxTierThisRun: -1,
      goal: null,
      beatTarget: null,
      beatRun: false,
    };
    S.run = { date: 'practice', salt: 0, practice: true, moves: '', seed, beatTarget: null };
    persist();
  }
  latestSummary = null;
  if (game) {
    game.darkTriggerDepth = darkmode.darkTriggerDepth(game.state.seed);
    game.darkNextDepthM = game.darkTriggerDepth;
    game.darkDurationMs = darkmode.darkDurationMs(game.state.seed);
    game.darkTriggered = false;
    game.darkUntil = 0;
    game.lightUntil = 0;
  }
  analytics.track('run_start', { mode: practice ? 'practice' : 'daily' });
  mode = 'play';
  ui.showScreen('play');
  const hudEl2 = document.querySelector('.hud');
  if (hudEl2) hudEl2.style.display = '';
  const chainEl2 = document.querySelector('.chainBarWrap');
  if (chainEl2) chainEl2.style.display = '';
  const gl = $('goalLine');
  if (gl) {
    if (game && game.goal) { ui.setGoalLine(goals.goalLabel(game.goal), (game.goal.progress || 0) / Math.max(1, game.goal.target || 1)); }
    else { ui.setGoalLine('', 0); }
  }
  try { updateBeatTarget(); } catch {}
  const lrb0 = $('legendRunBtn');
  if (lrb0) lrb0.style.display = 'none';
  if (!S.dailyGoal || S.dailyGoal.date !== todayUtc()) S.dailyGoal = { items: 0, date: todayUtc() };
  const tp2 = $('tutorialPrompt');
  if (tp2) tp2.style.display = 'none';
  const ts = $('tutorialSkip');
  if (ts) ts.style.display = 'none';
  renderer.setGame(game);
  renderer.playerVisual.row = game.state.row;
  renderer.playerVisual.col = game.state.col;
  renderer.playerVisual.t = 1;
  ui.setHud({
    score: game.state.score,
    energy: game.state.energy,
    maxEnergy: CONFIG.energyMax,
    flag: S.country || '',
    rank: null,
    chainLen: game.state.chain.len,
    chainColor: game.state.chain.color,
    depth: game.state.depth * CONFIG.metersPerRow,
  });
  const day = practice ? null : S.days[todayUtc()];
  moveQueue = [];
  ui.setAttemptDots(practice ? 0 : (day ? day.attempts.length : 0));
  game.rockWarning = null;
  game.rockWarnings = [];
  game._rockTimers = [];
  startLoop();
  scheduleRockfall(9000);
  try { updateItemStatus(); } catch {}
  // first-run scoring hint (visual)
  if (!S.scoringHintShown) {
    const sh = $('scoreHint');
    if (sh) { sh.style.display = 'flex'; }
  }
}


// VEIN 2.0 weekly run: its own honest mode. Same deterministic generator as the
// daily mine, but with the weekly seed; it uses no daily attempts or daily goal,
// never touches S.record, and feeds one verified score to /api/weekly/submit.
function startWeeklyRun() {
  ensureAudio();
  hideExpeditionUi();
  hideBottomNav();
  const period = weekly.weeklyPeriodKey(Date.now());
  const seed = weekly.weeklySeed(period);
  game = {
    state: createState(seed),
    practice: true,
    weekly: true,
    weeklyPeriod: period,
    weeklyRunId: makeRunId(),
    weeklyStatus: '',
    weeklyResult: null,
    date: null,
    salt: 0,
    moves: [],
    prevTunnel: null,
    tutorial: false,
    started: false,
    attemptConsumed: false,
    maxTierThisRun: -1,
    goal: null,
    beatTarget: null,
    beatRun: false,
  };
  latestSummary = null;
  game.darkTriggerDepth = darkmode.darkTriggerDepth(seed);
  game.darkNextDepthM = game.darkTriggerDepth;
  game.darkDurationMs = darkmode.darkDurationMs(seed);
  game.darkTriggered = false;
  game.darkUntil = 0;
  game.lightUntil = 0;
  analytics.track('run_start', { mode: 'weekly' });
  mode = 'play';
  ui.showScreen('play');
  const hudEl = document.querySelector('.hud'); if (hudEl) hudEl.style.display = '';
  const chainEl = document.querySelector('.chainBarWrap'); if (chainEl) chainEl.style.display = '';
  const gl = $('goalLine'); if (gl) { gl.style.display = 'none'; }
  ui.setGoalLine('', 0);
  const lrb = $('legendRunBtn'); if (lrb) lrb.style.display = 'none';
  const tp = $('tutorialPrompt'); if (tp) tp.style.display = 'none';
  const ts = $('tutorialSkip'); if (ts) ts.style.display = 'none';
  renderer.setGame(game);
  renderer.playerVisual.row = game.state.row;
  renderer.playerVisual.col = game.state.col;
  renderer.playerVisual.t = 1;
  ui.setHud({
    score: game.state.score,
    energy: game.state.energy,
    maxEnergy: CONFIG.energyMax,
    flag: S.country || '',
    rank: null,
    chainLen: game.state.chain.len,
    chainColor: game.state.chain.color,
    depth: game.state.depth * CONFIG.metersPerRow,
  });
  moveQueue = [];
  ui.setAttemptDots(0);
  game.rockWarning = null;
  game.rockWarnings = [];
  game._rockTimers = [];
  startLoop();
  scheduleRockfall(9000);
  try { updateItemStatus(); } catch {}
}

function chaseInterval(rowsDug) {
  const cfg = CONFIG.chase || {};
  return lavaIntervalMs(
    cfg.lavaBaseIntervalMs || 1500,
    rowsDug || 0,
    cfg.speedupEveryRows || 20,
    cfg.speedupFactor || 0.1
  );
}

function startChaseRun() {
  hideBottomNav();
  startRun(true);
  if (!game) return;
  game.chase = true;
  game.practice = true;
  // Chase has no mine goal. Hide the goal bar (daily mine keeps it).
  game.goal = null;
  ui.setGoalLine('', 0);
  // Miner starts on row 4; lava wall on row 0.
  game.state.row = 4;
  game.state.depth = 4;
  if (renderer) { renderer.playerVisual.row = 4; renderer.playerVisual.t = 1; }
  game.lavaRow = 0;
  game.lavaFrozenUntil = 0;
  game._lavaTimers = [];
  game._lastHeartbeat = 0;
  if (renderer) renderer.lavaRow = game.lavaRow;

  const interval = chaseInterval(0);
  const grace = (CONFIG.chase && CONFIG.chase.graceMs) || 3000;
  const t = setTimeout(() => {
    if (!game || game.state.over || !game.chase || game.paused) return;
    scheduleLava(interval);
  }, grace);
  game._lavaTimers.push(t);
  game.lavaNextAt = performance.now() + grace + interval;
}

// ---- VEIN 2.0 Expedition ----
let expNotice = null;

function hideExpeditionUi() {
  try { document.body.classList.remove('expedition'); } catch {}
  const t = $('expTop'); if (t) t.hidden = true;
  const b = $('expBottom'); if (b) b.hidden = true;
}

function showExpeditionUi() {
  try { document.body.classList.add('expedition'); } catch {}
  const t = $('expTop'); if (t) t.hidden = false;
  const b = $('expBottom'); if (b) b.hidden = false;
  const hudEl = document.querySelector('.hud'); if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap'); if (chainEl) chainEl.style.display = 'none';
  const gl = $('goalLine'); if (gl) gl.style.display = 'none';
  const lrb = $('legendRunBtn'); if (lrb) lrb.style.display = 'none';
}

function stopRunTimers() {
  if (game && game._rockTimers) { game._rockTimers.forEach((t) => clearTimeout(t)); game._rockTimers = []; }
  if (game) { game.rockWarnings = []; game.rockWarning = null; }
  if (game && game._lavaTimers) { game._lavaTimers.forEach((t) => clearTimeout(t)); game._lavaTimers = []; }
  moveQueue = [];
}

function newExpeditionSeed() {
  const bytes = new Uint8Array(8);
  try { crypto.getRandomValues(bytes); } catch { for (let i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256); }
  return 'exp-' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function grantExpeditionReward(prefix, reward, reason) {
  const res = economy.grantReward(S, reward, reason, prefix);
  if (res && res.ok) { payLevelsAndNotify(); }
  return res;
}

function startNewExpedition() {
  expNotice = null;
  S.expedition = expState.createExpedition(newExpeditionSeed(), 'exp-' + makeRunId());
  S.run = null;
  persist();
  analytics.track('expedition_start', {});
  openExpeditionMap();
}

function handleExpedition() {
  if (mode !== 'home' && mode !== 'expedition' && mode !== 'expResult') return;
  if (!S.tutorialDone) { startTutorial(true); return; }
  if (!S.expedition) { startNewExpedition(); return; }
  if (S.expedition.status === 'active') {
    if (S.expedition.activeLevel) { startExpeditionLevel(true); return; }
    openExpeditionMap();
    return;
  }
  openExpeditionMap();
}

function openExpeditionMap() {
  hideBottomNav();
  stopRunTimers();
  stopLoop();
  if (renderer) {
    renderer.game = null;
    try { renderer.ctx.clearRect(0, 0, renderer.canvas.width, renderer.canvas.height); } catch {}
  }
  mode = 'expedition';
  game = null;
  hideExpeditionUi();
  const po = $('pauseOverlay'); if (po) po.classList.remove('active');
  const hudEl = document.querySelector('.hud'); if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap'); if (chainEl) chainEl.style.display = 'none';
  ui.setGoalLine('', 0);
  ui.showScreen('expedition');
  renderExpeditionMap();
  flushDiscoveryReveals();
}

function renderExpeditionMap() {
  const exp = S.expedition;
  const el = $('expedition');
  if (!exp || !el) return;
  el.innerHTML = expView.mapHtml(exp, {
    coins: economy.getCoins(S),
    crystals: economy.getCrystals(S),
    notice: expNotice,
    earned: expRewards.earnedRewards(exp),
  });
  try { el.scrollTop = 0; } catch {}
  const bind = (id, fn) => { const b = el.querySelector('#' + id); if (b) b.addEventListener('click', fn); };
  bind('expBackBtn', goHome);
  bind('expHomeBtn', goHome);
  bind('expContinueBtn', () => { expNotice = null; startExpeditionLevel(true); });
  bind('expPlayAgainBtn', startNewExpedition);
  el.querySelectorAll('[data-route]').forEach((b) => b.addEventListener('click', () => openExpeditionConfirm(b.dataset.route)));
}

function openExpeditionConfirm(routeId) {
  const exp = S.expedition;
  const el = $('expedition');
  if (!exp || !el) return;
  const wrap = el.querySelector('#expConfirm');
  if (!wrap) return;
  wrap.innerHTML = expView.confirmHtml(routeId, expRewards.levelReward(exp.levelIndex, routeId));
  wrap.classList.add('is-open');
  const cancel = wrap.querySelector('#expCancelBtn');
  if (cancel) cancel.addEventListener('click', closeExpeditionConfirm);
  wrap.onclick = (e) => { if (e.target === wrap) closeExpeditionConfirm(); };
  const start = wrap.querySelector('#expStartBtn');
  if (start) start.addEventListener('click', () => startExpeditionWithRoute(start.dataset.confirmRoute));
}

function closeExpeditionConfirm() {
  const wrap = document.querySelector('#expConfirm');
  if (wrap) { wrap.classList.remove('is-open'); wrap.innerHTML = ''; }
}

function startExpeditionWithRoute(routeId) {
  const exp = S.expedition;
  if (!exp) return;
  const res = expState.chooseRoute(exp, routeId);
  if (!res.ok) { try { ui.toast('Cannot start this route now'); } catch {} ; return; }
  expNotice = null;
  discoveryEvent({ type: 'exp_route', route: routeId });
  persist();
  closeExpeditionConfirm();
  startExpeditionLevel(false);
}

function startExpeditionLevel(resume) {
  const exp = S.expedition;
  if (!exp || !exp.activeLevel) { openExpeditionMap(); return; }
  const a = exp.activeLevel;
  const lvl = exp.levels[a.index];
  if (!lvl) { openExpeditionMap(); return; }
  ensureAudio();
  hideBottomNav();
  // Expedition is the upgraded mode. Daily Mine, Chase and multiplayer call
  // createState without mods and keep ruleVersion 77 exactly.
  const expMods = currentExpeditionMods();
  const state = createState(a.seed, tileAtForRoute(a.route), expMods);
  game = {
    state,
    lampTiles: state.lampTiles || 0,
    expedition: true,
    expeditionLevel: a.index,
    levelRoute: a.route,
    levelTargetRows: lvl.targetRows,
    practice: true,
    date: null,
    salt: 0,
    moves: [],
    prevTunnel: null,
    tutorial: false,
    started: true,
    attemptConsumed: false,
    maxTierThisRun: -1,
    goal: null,
    beatTarget: null,
    beatRun: false,
    chase: false,
    gems: 0,
    treasures: 0,
    darkTriggerDepth: darkmode.darkTriggerDepth(a.seed),
    darkNextDepthM: darkmode.darkTriggerDepth(a.seed),
    darkDurationMs: upgrades.darkDurationFor(darkmode.darkDurationMs(a.seed), upgradeLevels().lamp),
    darkFactor: expMods.darkFactor,
    darkTriggered: false,
    darkUntil: 0,
    lightUntil: 0,
  };
  const moves = resume ? (decodeMoves(a.moves) || []) : [];
  for (const m of moves) {
    if (state.over) break;
    const ev = step(state, m);
    if (Array.isArray(ev)) for (const e of ev) {
      if (e.type === 'gem') game.gems++;
      if (e.type === 'geode') game.treasures++;
      // Pay any ore from rocks broken before the reload (stable id, no double pay).
      if (e.type === 'ore') grantExpeditionOre(exp, a.index, e);
    }
    game.moves.push(m);
  }
  if (resume) {
    // Counters are saved after every move, so restore them exactly.
    game.gems = a.gems || 0;
    game.treasures = a.treasures || 0;
    state.score = a.score || 0;
  } else {
    expState.recordLevelProgress(exp, { moves: '', score: 0, depth: 0, gems: 0, treasures: 0 });
    persist();
  }
  latestSummary = null;
  mode = 'play';
  ui.showScreen('play');
  showExpeditionUi();
  moveQueue = [];
  renderer.setGame(game);
  renderer.lavaRow = null;
  renderer.playerVisual.row = state.row;
  renderer.playerVisual.col = state.col;
  renderer.playerVisual.t = 1;
  game.rockWarning = null;
  game.rockWarnings = [];
  game._rockTimers = [];
  updateExpeditionHud();
  if (state.depth >= game.levelTargetRows) { finishExpeditionLevel(true); return; }
  if (state.over) { finishExpeditionLevel(false); return; }
  startLoop();
  scheduleRockfall(9000);
  analytics.track('expedition_level_start', { level: a.index, route: a.route, resume: !!resume });
}

function updateExpeditionHud() {
  if (!game || !game.expedition) return;
  const st = game.state;
  const exp = S.expedition;
  const lvl = exp && exp.levels[game.expeditionLevel];
  const depth = $('expDepth'); if (depth) depth.textContent = ((st.depth || 0) * CONFIG.metersPerRow) + ' m';
  const score = $('expScore'); if (score) score.textContent = String(st.score || 0);
  const bar = $('expEnergyBar');
  const maxE = st.energyMax || CONFIG.energyMax || 100;
  if (bar) { bar.style.width = Math.max(0, Math.min(1, (st.energy || 0) / maxE)) * 100 + '%'; bar.classList.toggle('low', (st.energy || 0) <= 5); }
  const en = $('expEnergyNum'); if (en) en.textContent = String(Math.max(0, Math.floor(st.energy || 0)));
  const obj = $('expObjective');
  if (obj) {
    const route = routeDef(game.levelRoute);
    const targetM = (lvl ? lvl.targetRows : game.levelTargetRows) * CONFIG.metersPerRow;
    obj.textContent = 'Level ' + (game.expeditionLevel + 1) + '/' + expState.EXPEDITION_LEVELS + ' · Reach ' + targetM + ' m · ' + route.name + ' · Energy costs 1 per dig';
  }
  const bomb = $('expBombBtn');
  if (bomb) {
    const n = st.bombs || 0;
    if (n > 0) { bomb.hidden = false; bomb.innerHTML = ui.icon('bomb', 18) + '<span class="v-btn__label">' + n + '</span>'; }
    else { bomb.hidden = true; bomb.innerHTML = ''; }
  }
  const items = $('expItems');
  if (items) {
    const bits = [];
    if ((st.shield || 0) > 0) bits.push('Shield ' + st.shield);
    if ((st.doublerCharges || 0) > 0) bits.push('Doubler ' + st.doublerCharges);
    if (st.fastUntil !== undefined && st.fastUntil > st.moves.length) bits.push('Speed ' + Math.floor((st.fastUntil - st.moves.length) / 2));
    if (st.ghostUntil && st.ghostUntil > st.moves.length) bits.push('Ghost ' + Math.ceil((st.ghostUntil - st.moves.length) / 2));
    if (st.magnet && st.magnet > 0) bits.push('Magnet ready');
    items.textContent = bits.length ? bits.join(' · ') : 'No special items yet · swipe or tap the grid, or use the buttons below';
  }
}

function finishExpeditionLevel(success) {
  if (!game || !game.expedition) return;
  const exp = S.expedition;
  if (!exp || !exp.activeLevel) return;
  const idx = exp.activeLevel.index;
  const result = {
    score: game.state.score || 0,
    depthRows: game.state.depth || 0,
    gems: game.gems || 0,
    treasures: game.treasures || 0,
    moves: encodeMoves(game.moves),
  };
  stopRunTimers();
  stopLoop();
  if (renderer) renderer.rockFalls = [];
  hideExpeditionUi();
  // Any finished expedition level counts as a completed run.
  missionEvent('run', 1);
  const lvlRoute = (exp.levels[idx] && exp.levels[idx].route) || 'safe';
  if (success) {
    expState.completeLevel(exp, result);
    discoveryEvent({ type: 'exp_level', success: true, level: idx, route: lvlRoute });
    if (exp.status === 'complete') missionEvent('expedition', 1);
    const res = expRewards.grantLevelReward(exp, idx, grantExpeditionReward);
    expNotice = { index: idx, reward: res.reward || (exp.levels[idx] && exp.levels[idx].reward) };
    if (exp.status === 'complete') {
      discoveryEvent({ type: 'exp_end', complete: true, failed: false });
      expRewards.grantFinalReward(exp, grantExpeditionReward);
      persist();
      showExpeditionResult();
      return;
    }
    persist();
    openExpeditionMap();
    return;
  }
  expState.failLevel(exp, result);
  discoveryEvent({ type: 'exp_level', success: false, level: idx, route: lvlRoute });
  discoveryEvent({ type: 'exp_end', complete: false, failed: true });
  expRewards.grantFinalReward(exp, grantExpeditionReward);
  expNotice = null;
  persist();
  showExpeditionResult();
}

function showExpeditionResult() {
  const exp = S.expedition;
  stopRunTimers();
  stopLoop();
  if (renderer) renderer.game = null;
  hideBottomNav();
  mode = 'expResult';
  game = null;
  hideExpeditionUi();
  const hudEl = document.querySelector('.hud'); if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap'); if (chainEl) chainEl.style.display = 'none';
  ui.setGoalLine('', 0);
  const el = $('expResult');
  if (el && exp) {
    el.innerHTML = expView.resultHtml(exp, expRewards.earnedRewards(exp));
    const again = el.querySelector('#expPlayAgainBtn'); if (again) again.addEventListener('click', startNewExpedition);
    const home = el.querySelector('#expResultHomeBtn'); if (home) home.addEventListener('click', goHome);
  }
  ui.showScreen('expResult');
  flushDiscoveryReveals();
  analytics.track('expedition_end', { failed: !!(exp && exp.failed), levels: exp ? exp.levels.filter((l) => l.completed).length : 0 });
}

function restartExpeditionLevel() {
  const exp = S.expedition;
  if (!exp || !exp.activeLevel) return;
  exp.activeLevel.moves = '';
  exp.activeLevel.score = 0;
  exp.activeLevel.depth = 0;
  exp.activeLevel.gems = 0;
  exp.activeLevel.treasures = 0;
  persist();
  expNotice = null;
  const po = $('pauseOverlay'); if (po) po.classList.remove('active');
  startExpeditionLevel(false);
}

function resumeExpeditionOnBoot() {
  const exp = S.expedition;
  if (!exp || exp.status !== 'active') return false;
  if (exp.activeLevel) { startExpeditionLevel(true); return true; }
  if (mode === 'home') { openExpeditionMap(); return true; }
  return false;
}

function makeRunId() {
  try { if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch {}
  return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function consumeAttemptIfNeeded() {
  if (game.practice || game.tutorial) return;
  if (game.attemptConsumed) return;
  if (game.moves.length === 0) return;
  game.attemptConsumed = true;
  const date = game.date;
  const day = S.days[date];
  if (!day) return;
  if (day.attempts.length >= CONFIG.maxAttempts) return;
  day.attempts.push({ runId: makeRunId(), moves: encodeMoves(game.moves), score: game.state.score, depth: game.state.depth, longest: game.state.longest });
  day.best = Math.max(day.best || 0, game.state.score);
  persist();
  ui.setAttemptDots(day.attempts.length);
}

function showMpWaiting(show) {
  const el = $('mpWaiting');
  if (!el) return;
  if (show) el.classList.add('active');
  else el.classList.remove('active');
  mpWaitingShown = show;
}

function cancelMp() {
  mpJoinCancelled = true;
  try { p2p.sendBye(); } catch {}
  try { p2p.cancel(); } catch {}
  if (game && game._rockTimers) {
    game._rockTimers.forEach((t) => clearTimeout(t));
    game._rockTimers = [];
    if (game.rockWarnings) game.rockWarnings = [];
    game.rockWarning = null;
  }
  if (mpPollTimer) { clearInterval(mpPollTimer); mpPollTimer = null; }
  if (mpSyncTimer) { clearInterval(mpSyncTimer); mpSyncTimer = null; }
  const leavingRoomId = mpRoomId;
  const leavingRole = mpRole;
  try { boardsync.disconnect(); } catch {}
  if (leavingRoomId) {
    try { net.mpLeave({ roomId: leavingRoomId, pid: MP_PID, role: leavingRole }); } catch {}
  }
  mpRoomId = null;
  mpRole = null;
  mpGeneration++;
  const mpStatusEl = $('mpStatus'); if (mpStatusEl) mpStatusEl.style.display = 'none';
  showMpWaiting(false);
  const submitBtn = $('joinCodeSubmit');
  if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Join'; }
  const tryBtn = $('mpTryAgainBtn');
  if (tryBtn) tryBtn.style.display = 'none';
  const joinOverlay = $('joinCodeOverlay');
  if (joinOverlay) joinOverlay.classList.remove('active');
  const rs = $('roomStrip');
  if (rs) { rs.style.display = 'none'; rs.innerHTML = ''; }
}

function finishMpGame() {
  try { game.spectating = false; } catch {}
  try { game.selfDead = false; } catch {}
  mode = 'dead';
  try { stopLoop(); } catch {}
  try { ui.showScreen('dead'); } catch {}
  const hudEl = document.querySelector('.hud'); if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap'); if (chainEl) chainEl.style.display = 'none';
  ui.setGoalLine('', 0);
  const rs = $('roomStrip'); if (rs) rs.style.display = 'none';
  const mpStatusEl = $('mpStatus'); if (mpStatusEl) mpStatusEl.style.display = 'none';
  try { renderDeadCard(); } catch {}
}

function startMpPolling(gen = mpGeneration) {
  if (mpPollTimer) clearInterval(mpPollTimer);
  mpPollTimer = setInterval(async () => {
    if (gen !== mpGeneration) { clearInterval(mpPollTimer); mpPollTimer = null; return; }
    if (!mpRoomId) return;
    try {
      const rid = (game && game.roomId) || mpRoomId;
      if (!rid) return;
      const data = await net.mpRoom(rid, MP_PID);
      if (gen !== mpGeneration) return;
      if (data && data.remoteLeft) {
        try { cancelMp(); } catch {}
        try { ui.toast(i18n.t('mp.otherLeft')); } catch {}
        try { goHome(); } catch {}
        return;
      }
      if (!data || !data.room) return;
      const room = data.room;
      if ((room.status === 'abandoned' || room.status === 'finished') && mpWaitingShown) {
        try { cancelMp(); } catch {}
        try { goHome(); } catch {}
        return;
      }
      const members = (data.members || []).map((m) => {
        let colors = m.colors || null;
        if (!colors && typeof m.items === 'string') { try { const it = JSON.parse(m.items); if (it && it.colors) colors = it.colors; } catch {} }
        return { ...m, colors };
      });
      // update remote players
      if (game && game.multiplayer) {
        game.remotePlayers = members.filter((m) => m.pid !== MP_PID);
        // update renderer remotePlayers
        if (renderer) renderer.remotePlayers = game.remotePlayers;
        if (mode === 'play') updateRoomStrip();
        if (mode === 'dead') renderRoomStandings();
        // both dead -> show result screen
        if ((game.spectating || game.selfDead) && game.remotePlayers.length && game.remotePlayers.every((rp) => !rp.alive)) {
          finishMpGame();
        }
      }
      // handle waiting fallback
      if (room.status === 'waiting' && mpWaitingShown) {
        if (mpRole === 'host' && mpflow.hostWaitTimedOut({ elapsedMs: Date.now() - (room.createdAt || Date.now()) })) {
          try { cancelMp(); } catch {}
          try { ui.toast('No one joined. Try again.'); } catch {}
          try { goHome(); } catch {}
          return;
        }
        const count = members.length;
        const cntEl = $('mpWaitingCount');
        if (cntEl) cntEl.textContent = count + ' player' + (count === 1 ? '' : 's');
        const hasRemote = net.relayEnabled() ? members.some((m) => m.pid !== MP_PID) : (p2p.hasRemote && p2p.hasRemote());
        if (hasRemote) {
          const t = $('mpWaitingText');
          if (t) t.textContent = i18n.t('mp.connected');
        }
      }
      // handle start
      if (room.status === 'playing' && room.startedAt) {
        if (mpWaitingShown) {
          const ms = room.startedAt - Date.now();
          const txt = $('mpWaitingText');
          if (txt) {
            if (ms > 0) txt.textContent = i18n.t('mp.startingIn', { n: Math.ceil(ms / 1000) });
            else txt.textContent = i18n.t('mp.go');
          }
          const role = mpRole || p2p.getRole();
          const hasRemote = net.relayEnabled() ? members.some((m) => m.pid !== MP_PID) : p2p.hasRemote();
          const guestJoined = net.relayEnabled() ? hasRemote : p2p.hasGuestJoined();
          const canStart = mpflow.canStartGame({ role, roomStatus: room.status, hasRemote, guestJoined, msUntilStart: ms });
          if (ms <= 0 && canStart) {
            if (gen !== mpGeneration) return;
            if (!mpRoomId) return;
            showMpWaiting(false);
            if (mpPollTimer) { clearInterval(mpPollTimer); mpPollTimer = null; }
            try { startMpGame(room.seed, mpRoomId); } catch (e) {}
            startMpSync(gen);
          } else {
          }
          if (role === 'host' && ms <= 0 && !guestJoined && Date.now() - room.startedAt > mpflow.HOST_ACK_TIMEOUT_MS) {
            cancelMp();
            try { ui.toast(i18n.t('mp.codeNotFound')); } catch {}
            goHome();
          }
        }
      }
    } catch (e) {}
  }, 2000);
}

function startMpSync(gen = mpGeneration) {
  if (mpSyncTimer) clearInterval(mpSyncTimer);
  mpSyncTimer = setInterval(async () => {
    if (gen !== mpGeneration) { clearInterval(mpSyncTimer); mpSyncTimer = null; return; }
    const rid = (game && game.roomId) || mpRoomId;
    if (!rid || !game || !game.multiplayer) return;
    try {
      const data = await net.mpRoom(rid, MP_PID);
      if (!data) return;
      if (data.remoteLeft) {
        try { cancelMp(); } catch {}
        try { ui.toast(i18n.t('mp.otherLeft')); } catch {}
        try { goHome(); } catch {}
        return;
      }
      if (data.members) {
        const members = (data.members || []).map((m) => {
          let colors = m.colors || null;
          if (!colors && typeof m.items === 'string') { try { const it = JSON.parse(m.items); if (it && it.colors) colors = it.colors; } catch {} }
          return { ...m, colors };
        });
        game.remotePlayers = members.filter((m) => m.pid !== MP_PID);
        if (renderer) renderer.remotePlayers = game.remotePlayers;
        if (mode === 'play') updateRoomStrip();
        if (mode === 'dead') renderRoomStandings();
        if ((game.spectating || game.selfDead) && game.remotePlayers.length && game.remotePlayers.every((rp) => !rp.alive)) {
          finishMpGame();
        }
      }
    } catch (e) {}
  }, 500);
}

function startMpGame(seed, roomId) {
  ensureAudio();
  game = {
    state: createState(seed),
    practice: true,
    date: null,
    salt: 0,
    moves: [],
    prevTunnel: null,
    tutorial: false,
    started: true,
    attemptConsumed: false,
    multiplayer: true,
    roomId,
    remotePlayers: [],
    maxTierThisRun: -1,
    darkTriggerDepth: darkmode.darkTriggerDepth(seed),
    darkNextDepthM: darkmode.darkTriggerDepth(seed),
    darkDurationMs: darkmode.darkDurationMs(seed),
    darkTriggered: false,
    darkUntil: 0,
    lightUntil: 0,
  };
  mode = 'play';
  ui.showScreen('play');
  const hudEl2 = document.querySelector('.hud');
  if (hudEl2) hudEl2.style.display = '';
  const chainEl2 = document.querySelector('.chainBarWrap');
  if (chainEl2) chainEl2.style.display = '';
  const gl = $('goalLine');
  if (gl) {
    if (game && game.goal) { ui.setGoalLine(goals.goalLabel(game.goal), (game.goal.progress || 0) / Math.max(1, game.goal.target || 1)); }
    else { ui.setGoalLine('', 0); }
  }
  try { updateBeatTarget(); } catch {}
  const lrb0 = $('legendRunBtn');
  if (lrb0) lrb0.style.display = 'none';
  renderer.setGame(game);
  renderer.remotePlayers = [];
  const rs = $('roomStrip');
  if (rs) rs.style.display = 'flex';
  const ms0 = $('mpStatus'); if (ms0) ms0.style.display = 'none';
  updateRoomStrip();
  renderer.playerVisual.row = game.state.row;
  renderer.playerVisual.col = game.state.col;
  renderer.playerVisual.t = 1;
  ui.setHud({
    score: game.state.score,
    energy: game.state.energy,
    maxEnergy: CONFIG.energyMax,
    flag: S.country || '',
    rank: null,
    chainLen: game.state.chain.len,
    chainColor: game.state.chain.color,
    depth: game.state.depth * CONFIG.metersPerRow,
  });
  game.rockWarning = null;
  game.rockWarnings = [];
  game._rockTimers = game._rockTimers || [];
  try { const bp = boardsync.connect(roomId, mpRole || 'host', MP_PID); if (bp && bp.catch) bp.catch(() => {}); } catch {}
  startLoop();
  scheduleRockfall(9000);
  try { updateItemStatus(); } catch {}
  // keep polling for remote updates
  startMpPolling(mpGeneration);
}

async function handleMultiplayer() {
  if (mpJoinInFlight) return;
  mpJoinInFlight = true;
  try {
  // Reset any leftover multiplayer state when starting from the dead screen,
  // so the old room id, role, remote players and dead flags cannot leak.
  if (game && game.multiplayer) {
    try { cancelMp(); } catch {}
    try { game.roomId = null; } catch {}
    try { game.remotePlayers = []; } catch {}
    try { game.spectating = false; } catch {}
    try { game.selfDead = false; } catch {}
    try { game.mpDead = false; } catch {}
    try { game.over = true; } catch {}
    game = null;
    if (renderer) { try { renderer.remotePlayers = []; } catch {} }
  }
  // Clear any stale room id even when no game object is present.
  mpRoomId = null;
  mpRole = null;
  mpJoinCancelled = false;
  const gen = ++mpGeneration;
  if (!net.mpEnabled()) return;
  if (!S.tutorialDone) {
    startTutorial();
    return;
  }
  ensureAudio();
  showMpWaiting(true);
  const txt = $('mpWaitingText');
  if (txt) txt.textContent = i18n.t('mp.waiting');
  const cntEl = $('mpWaitingCount');
  if (cntEl) cntEl.textContent = '';
  try {
    const res = await net.mpJoin({ pid: MP_PID, country: S.country, colors: S.colors });
    if (gen !== mpGeneration) return;
    if (!res || !res.ok) { cancelMp(); goHome(); return; }
    mpRoomId = res.roomId;
    mpRole = 'host';
    if (res.code) {
      const txt = $('mpWaitingText');
      if (txt) {
        txt.innerHTML = '';
        const lab = document.createElement('div');
        lab.textContent = i18n.t('mp.shareCode');
        lab.style.fontSize = '14px';
        lab.style.opacity = '0.7';
        txt.appendChild(lab);
        const codeEl = document.createElement('div');
        codeEl.textContent = res.code;
        codeEl.style.fontSize = '48px';
        codeEl.style.letterSpacing = '10px';
        codeEl.style.fontWeight = '800';
        codeEl.style.margin = '8px 0';
        txt.appendChild(codeEl);
        const copyBtn = document.createElement('button');
        copyBtn.className = 'btn';
        copyBtn.textContent = i18n.t('mp.copy');
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(res.code);
            ui.toast(i18n.t('mp.copied'));
          } catch {
            ui.toast(res.code);
          }
        });
        txt.appendChild(copyBtn);
      }
    }
    startMpPolling(gen);
  } catch (e) {
    if (mpRoomId) return;
    const msg = (e && e.message) || '';
    let friendly = 'Cannot connect right now. Try again later.';
    if (/BROKER_FAIL|SERVER|HTTP_5/i.test(msg)) friendly = i18n.t('mp.cannotConnect');
    const txt = $('mpWaitingText');
    if (txt) txt.textContent = friendly;
    const tryBtn = $('mpTryAgainBtn');
    if (tryBtn) tryBtn.style.display = '';
    // keep waiting screen with Cancel; no auto solo start
  }
  } finally {
    mpJoinInFlight = false;
  }
}

async function handleJoinWithCode(codeArg) {
  if (mpJoinInFlight) return;
  mpJoinInFlight = true;
  try {
  mpJoinCancelled = false;
  if (!net.mpEnabled()) return;
  const code = String(codeArg || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!code) {
    const m = $('joinCodeMsg');
    if (m) m.textContent = i18n.t('mp.enterCode');
    return;
  }
  ensureAudio();
  let joined = false;
  const submitBtn = $('joinCodeSubmit');
  if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Joining...'; }
  showMpWaiting(true);
  const txt = $('mpWaitingText');
      if (txt) txt.textContent = i18n.t('mp.connecting');
  const cntEl = $('mpWaitingCount');
  if (cntEl) cntEl.textContent = '';
  let res = null;
  const joinAttempt = async () => {
    if (mpJoinCancelled) throw new Error('JOIN_CANCELLED');
    return net.mpJoin({ pid: MP_PID, country: S.country, code, colors: S.colors });
  };
  const withWatchdog = async () => {
    let timer = null;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('JOIN_TIMEOUT')), mpflow.JOIN_WATCHDOG_MS);
    });
    try {
      return await Promise.race([joinAttempt(), timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
  try {
    res = await withWatchdog();
    if (mpJoinCancelled) return;
    if (!res || !res.ok) throw new Error((res && res.error) || 'JOIN_FAILED');
    joined = true;
    mpRoomId = res.roomId;
    mpRole = 'guest';
    const btn = $('joinCodeSubmit');
    if (btn) { btn.disabled = false; btn.textContent = 'Join'; }
    const overlay = $('joinCodeOverlay');
    if (overlay) overlay.classList.remove('active');
    startMpPolling();
    if (res.status === 'playing' && res.startedAt) {
      const ms = res.startedAt - Date.now();
      if (txt) txt.textContent = ms > 0 ? i18n.t('mp.startingIn', { n: Math.ceil(ms / 1000) }) : i18n.t('mp.go');
    }
  } catch (e) {
    if (mpJoinCancelled) return;
    if (joined || mpRoomId) return;
    cancelMp();
    const btn = $('joinCodeSubmit');
    if (btn) { btn.disabled = false; btn.textContent = 'Join'; }
    const msg = (e && e.message) || 'JOIN_FAILED';
    let friendly = i18n.t('mp.joinFailed');
    if (/NO_ANSWER|NO_ROOM/i.test(msg)) friendly = i18n.t('mp.codeNotFound');
    else if (/ROOM_STARTED|ROOM_FULL|ROOM_CLOSED|ROOM_ABANDONED/i.test(msg)) friendly = 'This code is no longer waiting.';
    else if (/BAD_PID/i.test(msg)) friendly = 'Player id invalid.';
    else if (/BROKER_FAIL|SERVER|HTTP_5/i.test(msg)) friendly = 'Cannot connect right now. Try again later.';
    else if (/NO_CODE/i.test(msg)) friendly = 'Enter a code.';
    else friendly = 'Join failed: ' + msg;
    showMpWaiting(true);
    const txt2 = $('mpWaitingText');
    if (txt2) txt2.textContent = friendly;
        const tryBtn = $('mpTryAgainBtn');
    if (tryBtn) tryBtn.style.display = '';
  }
  } finally {
    mpJoinInFlight = false;
  }
}




function showZoneBanner(name) {
  ui.toast('New zone: ' + name);
}
function firstTimeHint(id, key, row, col) {
  try {
    const storageKey = 'vein.seen.' + id;
    if (localStorage.getItem(storageKey)) return;
    localStorage.setItem(storageKey, '1');
    try { renderer.notifyFloat(i18n.t(key), row, col, '#bfe7ff', 2500); } catch {}
  } catch {}
}

function updateItemStatus() {
  const el = $('itemStatus');
  if (!el || !game || !game.state) return;
  const st = game.state;
  const parts = [];
  if ((st.shield || 0) > 0) parts.push(ui.icon('shield', 14) + st.shield);
  const now = (typeof performance !== 'undefined') ? performance.now() : 0;
  if (game && game.magnetUntil && now < game.magnetUntil) parts.push(ui.icon('magnet', 14) + Math.ceil((game.magnetUntil - now) / 1000) + 's');
  if ((st.doublerCharges || 0) > 0) parts.push('×2:' + st.doublerCharges);
  if (game && game.state && game.state.fastUntil !== undefined && game.state.fastUntil > game.state.moves.length) { const taps = Math.floor((game.state.fastUntil - game.state.moves.length) / 2); parts.push(ui.icon('speed', 14) + taps); }
  if ((st.bombs || 0) > 0) parts.push(ui.icon('bomb', 14) + st.bombs);
  if (game && game.state && game.state.ghostUntil && game.state.ghostUntil > game.state.moves.length) parts.push(ui.icon('ghost', 14) + Math.ceil((game.state.ghostUntil - game.state.moves.length) / 2));
  el.innerHTML = parts.join(' ');
}

function updateBombButton() {
  const btn = $('bombBtn');
  if (!btn || !game || !game.state) { if (btn) btn.style.display = 'none'; return; }
  const n = game.state.bombs || 0;
  if (n > 0) { btn.style.display = ''; btn.innerHTML = ui.icon('bomb', 18) + ' ' + n; }
  else btn.style.display = 'none';
}

function useBombNow() {
  if (!game || !game.state) return;
  const wasGhost = !!(game.state.ghostUntil && game.state.ghostUntil > game.state.moves.length);
  const boardBefore = (game && game.multiplayer) ? boardSnapshot() : null;
  const ev = useBomb(game.state);
  let noTarget = false;
  for (const e of ev) {
    if (e.type === 'bombNoTarget') { noTarget = true; try { renderer.notifyFloat('NEED ROCK', game.state.row, game.state.col, '#bfe7ff', 900); } catch {} }
    if (e.type === 'bombClear') { if (!game.tutorial) missionEvent('rocks', e.count || 0); if (!game.tutorial) discoveryEvent({ type: 'bomb_clear', count: e.count || 0 }); try { ui.toast(i18n.t('toast.bombCleared', { n: e.count })); } catch {} ; try { renderer.notifyBlast(game.state.row, game.state.col); } catch {} ; try { renderer.notifyFloat('BOOM', game.state.row, game.state.col, '#ff8a3a', 900); } catch {} }
  }
  if (noTarget) {
    try { renderer.notifyFloat('NEED ROCK', game.state.row, game.state.col, '#bfe7ff', 1200); } catch {}
  }
  try { ui.setHud({ score: game.state.score, energy: game.state.energy, maxEnergy: CONFIG.energyMax, flag: S.country || '', rank: null, chainLen: game.state.chain.len, chainColor: game.state.chain.color, depth: game.state.depth * CONFIG.metersPerRow }); } catch {}
  if (boardBefore) {
    const boardAfter = boardSnapshot();
    emitBoardDiff(boardBefore, boardAfter);
    boardsync.emit({ type: 'bomb', r: game.state.row, c: game.state.col });
  }
  updateItemStatus();
  try { updateBeatTarget(); } catch {}
  updateBombButton();
  updateExpeditionHud();
}

function boardSnapshot() {
  if (!game || !game.state) return null;
  const st = game.state;
  return {
    mined: Array.from(st.mined || []),
    rockHits: Array.from((st.rockHits || new Map()).entries()),
    cracks: JSON.stringify(st.cracks || []),
    settled: Array.from(st.settledRocks || []),
    darkTriggered: !!(game.darkTriggered),
    darkUntil: game.darkUntil || 0,
    lightUntil: game.lightUntil || 0,
  };
}

function emitBoardDiff(before, after) {
  if (!game || !game.multiplayer || !before || !after) return;
  const bs = new Set(before.mined);
  for (const k of after.mined) {
    if (!bs.has(k)) boardsync.emit({ type: 'mine', r: Math.floor(k / (CONFIG.cols || 7)), c: k % (CONFIG.cols || 7) });
  }
  const brh = new Map(before.rockHits);
  const arh = new Map(after.rockHits);
  for (const [k, hits] of arh) {
    if (brh.get(k) !== hits) boardsync.emit({ type: 'rockHit', r: Math.floor(k / (CONFIG.cols || 7)), c: k % (CONFIG.cols || 7), hits });
  }
  const bc = JSON.parse(before.cracks || '[]');
  const ac = JSON.parse(after.cracks || '[]');
  for (const cr of ac) {
    if (!bc.some((b) => b.row === cr.row && b.col === cr.col && b.move === cr.move && b.k === cr.k)) {
      boardsync.emit({ type: 'crack', r: cr.row, c: cr.col, move: cr.move, k: cr.k });
    }
  }
  for (const cr of bc) {
    if (!ac.some((a) => a.row === cr.row && a.col === cr.col && a.move === cr.move && a.k === cr.k)) {
      boardsync.emit({ type: 'crackRemove', r: cr.row, c: cr.col });
    }
  }
  const bset = new Set(before.settled);
  for (const k of after.settled) {
    if (!bset.has(k)) {
      const row = Math.floor(k / (CONFIG.cols || 7));
      const col = k % (CONFIG.cols || 7);
      boardsync.emit({ type: 'rockFall', fromRow: row, toRow: row + 1, col });
    }
  }
  if (!before.darkUntil && after.darkUntil) boardsync.emit({ type: 'darkStart', duration: Math.max(0, (after.darkUntil || 0) - performance.now()) });
  if (before.darkUntil && !after.darkUntil) boardsync.emit({ type: 'darkEnd' });
  if (after.lightUntil > before.lightUntil) boardsync.emit({ type: 'light', duration: Math.max(0, (after.lightUntil || 0) - performance.now()) });
}

function applyRemoteBoardOp(op) {
  if (!game || !game.state || !op) return;
  const st = game.state;
  const COLS = CONFIG.cols || 7;
  if (op.type === 'look') {
    if (game.remotePlayers) {
      for (const rp of game.remotePlayers) {
        if (!rp || (op.pid && rp.pid && rp.pid !== op.pid)) continue;
        rp.colors = op.colors;
      }
    }
    if (renderer && renderer.remotePlayers) {
      for (const rp of renderer.remotePlayers) {
        if (!rp || (op.pid && rp.pid && rp.pid !== op.pid)) continue;
        rp.colors = op.colors;
      }
    }
    return;
  }
  if (op.type === 'mine') {
    const key = op.r * COLS + op.c;
    if (!st.mined) st.mined = new Set();
    const tile = (st.mined && st.mined.has(key)) ? T.EMPTY : st.tileAt(st.seed, op.r, op.c);
    st.mined.add(key);
    if (st.rockHits) st.rockHits.delete(key);
    if (Array.isArray(st.cracks)) st.cracks = st.cracks.filter((c) => (c.row * COLS + c.col) !== key);
    if (st.settledRocks) st.settledRocks.delete(key);
    try {
      if (T.isGem ? false : false) {}
    } catch {}
    try {
      if (tile === T.GEM0 || tile === T.GEM1) audio.soundGem(tile - T.GEM0, 0);
      else if (tile === T.BATTERY) audio.soundBattery();
      else if (tile === T.ROCK || tile === T.HARDROCK || tile === T.ROCKFALL) audio.soundRock();
      else audio.soundDirt();
    } catch {}
    try {
      if (tile === T.GEM0 || tile === T.GEM1) renderer.notifyGem(op.r, op.c, tile - T.GEM0, 0);
      renderer.notifyScorePop(0, op.r, op.c);
    } catch {}
  } else if (op.type === 'rockHit') {
    const key = op.r * COLS + op.c;
    if (!st.rockHits) st.rockHits = new Map();
    if (!(st.mined && st.mined.has(key))) {
      st.rockHits.set(key, op.hits);
      try { audio.soundRock(); } catch {}
    }
  } else if (op.type === 'crack') {
    if (!Array.isArray(st.cracks)) st.cracks = [];
    if (!st.cracks.some((c) => c.row === op.r && c.col === op.c)) {
      st.cracks.push({ row: op.r, col: op.c, move: op.move, k: op.k });
    }
  } else if (op.type === 'crackRemove') {
    if (Array.isArray(st.cracks)) st.cracks = st.cracks.filter((c) => !(c.row === op.r && c.col === op.c));
  } else if (op.type === 'rockFall') {
    const key = op.fromRow * COLS + op.col;
    if (!st.settledRocks) st.settledRocks = new Set();
    st.settledRocks.add(key);
    if (st.rockHits) st.rockHits.delete(key);
    if (Array.isArray(st.cracks)) st.cracks = st.cracks.filter((c) => (c.row * COLS + c.col) !== key);
    try { renderer.notifyRockFall(op.fromRow, op.toRow, op.col); } catch {}
    try { renderer.notifyShake(); } catch {}
    try { audio.soundRockfall(); } catch {}
  } else if (op.type === 'bomb') {
    try { renderer.notifyBlast(op.r, op.c); } catch {}
    try { renderer.notifyFloat('BOOM', op.r, op.c, '#ff8a3a', 900); } catch {}
    try { audio.soundRockfall(); } catch {}
  } else if (op.type === 'darkStart') {
    game.darkTriggered = true;
    game.darkUntil = performance.now() + (op.duration || 0);
    try { renderer.notifyShake(); } catch {}
  } else if (op.type === 'darkEnd') {
    game.darkUntil = 0;
  } else if (op.type === 'light') {
    game.lightUntil = Math.max(game.lightUntil || 0, performance.now() + (op.duration || 0));
  }
}

boardsync.onOp((op) => { try { applyRemoteBoardOp(op); } catch {} });

function updateBeatTarget() {
  const el = $('beatTarget');
  if (!el) return;
  if (game && game.beatTarget != null) {
    el.style.display = '';
    el.textContent = 'Target: ' + game.beatTarget;
  } else {
    el.style.display = 'none';
    el.textContent = '';
  }
}

function applyMove(dir, auto = false) {
  if (!game || mode !== 'play') return;
  if (game.spectating || game.selfDead || game.mpDead) return;
  // hide first-run scoring hint on first move
  const sh0 = $('scoreHint');
  if (sh0 && sh0.style.display === 'flex') {
    sh0.style.display = 'none';
    S.scoringHintShown = true;
    persist();
  }
  // clear any stale cave-in flag when no rock is pending
  if (!game.state.pendingCaveIns || game.state.pendingCaveIns.length === 0) {
    game.state.caveIn = false;
  }
  // tutorial: ignore input while the visual tutorial plays
  if (game.tutorial) return;
  // end at once if no legal move remains
  if (!hasLegalMove(game.state)) {
    game.state.caveIn = false;
    if (!game.state.over) {
      if (game.state.chain.len > 0) {
        closeChain(game.state, []);
      }
      game.state.over = true;
      game.state.caveIn = false;
    }
    if (game.expedition) { finishExpeditionLevel(false); return; }
    onRunEnd();
    return;
  }
  if (game.state.over) return;
  const ghostBeforeMove = !!(game.state.ghostUntil && game.state.ghostUntil > game.state.moves.length);
  const before = { row: game.state.row, col: game.state.col };
  const boardBefore = (game && game.multiplayer) ? boardSnapshot() : null;
  const ev = step(game.state, dir);
  if (!ev || ev.length === 0) return;
  // Chase follow rule: a downward move drags the lava down by the same rows
  // and restarts the lava timer, so digging never lets the wall fall behind.
  if (game.chase && !game.state.over && game.state.row > before.row) {
    game.lavaRow = lavaFollow(game.lavaRow, before.row, game.state.row);
    if (renderer) renderer.lavaRow = game.lavaRow;
    scheduleLava(chaseInterval(game.state.depth));
  }
  // notify renderer move (one pop per tile dug; speed digs two)
  let _pr = before.row, _pc = before.col;
  for (const _e of ev) {
    if (_e.type === 'move' && (_pr !== _e.row || _pc !== _e.col)) {
      try { renderer.notifyMove(_pr, _pc, _e.row, _e.col); } catch {}
      _pr = _e.row; _pc = _e.col;
    }
  }
  // audio/haptics based on events
  let shook = false;
  const vibes = [];
  for (const e of ev) {
    if (game.expedition) {
      if (e.type === 'gem') game.gems = (game.gems || 0) + 1;
      if (e.type === 'geode') game.treasures = (game.treasures || 0) + 1;
    }
    // Daily missions progress from real engine events.
    if (!game.tutorial) {
      if (e.type === 'gem') missionEvent('gems', 1);
      if (e.type === 'geode') missionEvent('treasure', 1);
      if (e.type === 'rockHit' && e.hits >= (e.hp || 1)) missionEvent('rocks', 1);
      if (e.type === 'bombClear') missionEvent('rocks', e.count || 0);
      // VEIN 2.0 Collection: real engine events unlock discoveries.
      const _stepDepthM = (game.state.depth || 0) * CONFIG.metersPerRow;
      if (e.type === 'gem') discoveryEvent({ type: 'gem', color: e.color, len: e.len, pts: e.pts });
      else if (e.type === 'geode') discoveryEvent({ type: 'geode', depthM: _stepDepthM, expedition: !!game.expedition });
      else if (e.type === 'rockHit' && e.hits >= (e.hp || 1)) {
        let _rr = game.state.row;
        if (dir === 2) _rr++;
        discoveryEvent({ type: 'rock_break', hard: !!e.hard, depthRow: Math.max(game.state.depth || 0, _rr) });
      }
      else if (e.type === 'bombClear') discoveryEvent({ type: 'bomb_clear', count: e.count || 0 });
      else if (e.type === 'shieldBlock') discoveryEvent({ type: 'shield_block' });
      else if (e.type === 'doubled') discoveryEvent({ type: 'doubled' });
      else if (e.type === 'shield' || e.type === 'battery' || e.type === 'candle' || e.type === 'speedPick' || e.type === 'ghost' || e.type === 'bomb') discoveryEvent({ type: 'item', item: e.type });
      else if (e.type === 'rockfall') discoveryEvent({ type: 'rockfall_hit', survived: (game.state.energy || 0) > 0 && !game.state.over });
    }
    if (e.type === 'move') vibes.push(haptics.digPattern());
    if (e.type === 'move' && e.tile === 1) { try { audio.soundDirt(); } catch {} }
    if (e.type === 'move' && (e.tile === 2 || e.tile === 7)) { try { audio.soundRock(); } catch {} }
    if (e.type === 'move' && (e.tile === 5 || e.tile === 6)) {
      try { audio.soundGem(e.tile - 5, game.state.chain.len); } catch {}
      try { renderer.notifyGem(e.row, e.col, e.tile - 5, game.state.chain.len); } catch {}
    }
    if (e.type === 'gem') {
      // pts live on the gem event, not the move event
      // find the miner's current tile for the popup position
      try { renderer.notifyScorePop(e.pts, game.state.row, game.state.col); } catch {}
      if (e.len === 5) {
        try { renderer.notifyFloat('x2', game.state.row, game.state.col, '#ffde5c', 1200); } catch {}
        try { renderer.notifyShake(); } catch {}
        vibes.push(haptics.chainPattern());
        try { audio.soundChainMilestone(5); } catch {}
        if (game.chase) { game.lavaRow = pushLavaBackClamped(game.lavaRow, game.state.row, (CONFIG.chase && CONFIG.chase.pushBackRows) || 2, (CONFIG.chase && CONFIG.chase.maxGap) || 6); if (renderer) renderer.lavaRow = game.lavaRow; }
      }
      if (e.len === 10) {
        try { renderer.notifyFloat('x3', game.state.row, game.state.col, '#ffde5c', 1400); } catch {}
        try { renderer.notifyShake(); } catch {}
        try { renderer.notifyShake(); } catch {}
        vibes.push(haptics.chainPattern());
        vibes.push(haptics.chainPattern());
        try { audio.soundChainMilestone(10); } catch {}
        if (game.chase) { game.lavaFrozenUntil = freezeUntil(performance.now(), (CONFIG.chase && CONFIG.chase.freezeMs) || 3000); }
      }
    }
    if (e.type === 'move' && e.tile === 4) { try { audio.soundBattery(); } catch {} ; vibes.push(haptics.itemPickupPattern(true)); }
    if (e.type === 'move' && e.tile === 3) {
      try { audio.soundRockfall(); } catch {}
      try { renderer.notifyRockDrop(game.state.row, game.state.col); } catch {}
      try { renderer.notifyShake(); } catch {}
      vibes.push(haptics.rockfallHitPattern());
      try { ui.toast('Falling rock! -5 energy, chain lost'); } catch {}
      try { renderer.notifyFloat('-5\u26a1', game.state.row, game.state.col, '#ff8a3a', 900); } catch {}
      try { renderer.notifyFloat('CHAIN BROKEN', game.state.row, game.state.col - 0.001, '#ffcc66', 900); } catch {}
    }
    if (e.type === 'caveIn') {
      try { audio.soundRunEnd(); } catch {}
      try { renderer.notifyShake(); } catch {}
    }
    if (e.type === 'rockFall') {
      try { audio.soundRumble(); } catch {}
      try { renderer.notifyRockFall(e.fromRow, e.toRow, e.col); } catch {}
      if (!shook) { try { renderer.notifyShake(); } catch {} ; shook = true; }
    }
    if (e.type === 'chainBreak') {
      try { audio.soundChainBreak(); } catch {}
      try { renderer.notifyShake(); } catch {}
      try { renderer.notifyFloat('CHAIN BROKEN', game.state.row, game.state.col, '#ffcc66', 900); } catch {}
      if (game.state.chains.length >= 2) vibes.push(haptics.chainPattern());
      try { ui.toast('Chain broken'); } catch {}
    }
    if (e.type === 'zone') {
      const zb = $('zoneBanner');
      if (zb) {
        zb.textContent = e.name;
        zb.style.opacity = '1';
        zb.style.display = 'block';
        clearTimeout(zoneBannerTimer);
        zoneBannerTimer = setTimeout(() => { if (zb) { zb.style.opacity = '0'; } }, 2000);
        setTimeout(() => { if (zb && zb.style.opacity === '0') zb.style.display = 'none'; }, 2600);
      }
    }
    if (e.type === 'shield') { try { ui.toast(i18n.t('toast.shield')); } catch {} ; try { audio.soundPickup(); } catch {} ; vibes.push(haptics.itemPickupPattern(false)); firstTimeHint('shield', 'hint.shield', game.state.row, game.state.col); }
    if (e.type === 'magnet') { try { ui.toast(i18n.t('toast.magnet')); } catch {} ; try { audio.soundPickup(); } catch {} ; vibes.push(haptics.itemPickupPattern(false)); firstTimeHint('magnet', 'hint.magnet', game.state.row, game.state.col); try { game.magnetUntil = performance.now() + 8000; game.magnetPulls = game.magnetPulls || []; game.nextMagnetPullAt = performance.now() + 400; } catch {} }
    if (e.type === 'magnetPull') { try { renderer.notifyScorePop(e.pts, e.row, e.col); } catch {} ; try { const t = game.state.tileAt(game.state.seed, e.row, e.col); const color = (t === T.GEM1) ? 1 : 0; renderer.notifyGem(e.row, e.col, color, game.state.chain.len); } catch {} ; vibes.push(haptics.magnetTickPattern()); }
    if (e.type === 'magnetPulled') { try { ui.toast(i18n.t('toast.magnetPulled', { n: e.pts })); } catch {} ; try { renderer.notifyFloat('PULL +' + e.pts, game.state.row, game.state.col, '#bfe7ff', 900); } catch {} }
    if (e.type === 'doubler') { try { ui.toast(i18n.t('toast.doubler')); } catch {} ; try { audio.soundPickup(); } catch {} ; vibes.push(haptics.itemPickupPattern(false)); firstTimeHint('doubler', 'hint.doubler', game.state.row, game.state.col); }
    if (e.type === 'doubled') { try { renderer.notifyFloat('x2', game.state.row, game.state.col, '#bfe7ff', 700); } catch {} }
    if (e.type === 'bomb') { try { ui.toast(i18n.t('toast.bomb')); } catch {} ; try { audio.soundPickup(); } catch {} ; vibes.push(haptics.itemPickupPattern(false)); try { renderer.notifyFloat('BOMB', game.state.row, game.state.col, '#ff8a3a', 900); } catch {} ; firstTimeHint('bomb', 'hint.bomb', game.state.row, game.state.col); }
    if (e.type === 'ghost') { try { ui.toast(i18n.t('toast.ghost')); } catch {} ; try { audio.soundPickup(); } catch {} ; try { haptics.vibrate([12]); } catch {} ; vibes.push([12]); try { renderer.notifyFloat('GHOST', game.state.row, game.state.col, '#bfe7ff', 900); } catch {} ; firstTimeHint('ghost', 'hint.ghost', game.state.row, game.state.col); }
    if (e.type === 'bombClear') { try { ui.toast(i18n.t('toast.bombCleared', { n: e.count })); } catch {} ; try { renderer.notifyFloat('CLEARED ' + e.count, game.state.row, game.state.col, '#bfe7ff', 900); } catch {} }
    if (e.type === 'speedPick') { try { ui.toast(i18n.t('toast.speedPick')); } catch {} ; try { audio.soundPickup(); } catch {} ; vibes.push(haptics.itemPickupPattern(false)); try { renderer.notifyFloat('SPEED', game.state.row, game.state.col, '#bfe7ff', 900); } catch {} ; firstTimeHint('speedPick', 'hint.speedPick', game.state.row, game.state.col); }
    if (e.type === 'candle') { try { const _now = performance.now(); const _base = darkmode.candleLightMs(); const _extra = (game.lightUntil && _now < game.lightUntil) ? 2000 : 0; game.lightUntil = _now + _base + _extra; } catch {} ; try { renderer.notifyFloat('+LIGHT', game.state.row, game.state.col, '#fff7c2', 900); } catch {} ; try { audio.soundPickup(); } catch {} ; }
    if (e.type === 'shield' || e.type === 'magnet' || e.type === 'doubler' || e.type === 'bomb' || e.type === 'speedPick') {
      if (!S.dailyGoal) S.dailyGoal = { items: 0, date: todayUtc() };
      if ((S.dailyGoal.items || 0) < 1) S.dailyGoal.items = (S.dailyGoal.items || 0) + 1;
      persist();
    }
    if (e.type === 'shieldBlock') { try { ui.toast(i18n.t('toast.shieldBlocked')); } catch {} ; try { renderer.notifyShieldPop(game.state.row, game.state.col); } catch {} ; try { renderer.notifyFloat('SHIELD', game.state.row, game.state.col, '#bfe7ff', 900); } catch {} }
    if (e.type === 'blocked') {
      try { renderer.notifyShake(); } catch {}
    }
    if (e.type === 'ore' && game.expedition) {
      const _exp = S.expedition;
      if (_exp) grantExpeditionOre(_exp, game.expeditionLevel, e);
    }
    if (e.type === 'rockHit') {
      try { audio.soundCrack(e.hits); } catch {}
      if (e.hits >= e.hp) { try { audio.soundRumble(); } catch {} }
      try { renderer.notifyShake(); } catch {}
      vibes.push(haptics.rockHitPattern(e.hits, e.hp));
      // Show damage feedback at the rock tile (in front of miner)
      let rr = game.state.row, cc = game.state.col;
      if (dir === 0) cc--; else if (dir === 1) cc++; else rr++;
      try { renderer.notifyHit(rr, cc, e.hits >= (e.hp || 1)); } catch {}
      try { renderer.notifyFloat('-2\u26a1', rr, cc, '#ffcf6a', 700); } catch {}
      if (e.hp) try { renderer.notifyFloat(e.hits + '/' + e.hp, rr, cc, '#ffffff', 700); } catch {}
    }
    if (e.type === 'geode') { firstTimeHint('geode', 'hint.geode', game.state.row, game.state.col);
      try { audio.soundGem(0, 1); } catch {}
      vibes.push(haptics.itemPickupPattern(true));
      try { renderer.notifyFloat('+50 pts GEODE', game.state.row, game.state.col, '#gold', 900); } catch {}
      try { ui.toast('Geode treasure found!'); } catch {}
    }
    if (e.type === 'battery') { try { audio.soundBattery(); } catch {} ; firstTimeHint('battery', 'hint.battery', game.state.row, game.state.col); }
    if (e.type === 'milestone') {
      try { audio.soundGem(0, 5); } catch {}
      try { renderer.notifyMilestone(); } catch {}
      try { ui.toast((e.depth * CONFIG.metersPerRow) + 'm! +' + e.bonus); } catch {}
      vibes.push(haptics.chainPattern());
    }
  }
  if (vibes.length) {
    try { haptic(haptics.mergePatterns(vibes)); } catch {}
  }
  if (ev.some((e) => e.type === 'blocked')) {
    // shake small
  }
  if (!game.tutorial) {
    missionEvent('depth', (game.state.depth || 0) * CONFIG.metersPerRow);
    missionEvent('score', game.state.score || 0);
    discoveryEvent({ type: 'depth', depthM: (game.state.depth || 0) * CONFIG.metersPerRow });
  }
  const ghostAfterMove = !!(game.state.ghostUntil && game.state.ghostUntil > game.state.moves.length);
  if (ghostBeforeMove && !ghostAfterMove) { try { haptics.vibrate([12]); } catch {} }
  // run goal progress (daily and practice only; Chase has no goal)
  if (game.goal && !game.chase) {
    const done = goals.updateGoalProgress(game.goal, game, ev);
    if (done && !game.goal.awarded) {
      game.goal.awarded = true;
      economy.addCoins(S, game.goal.ore || goals.GOAL_REWARD, 'goal');
      discoveryEvent({ type: 'goal_done' });
      persist();
      try { ui.toast('Goal complete! +' + (game.goal.ore || goals.GOAL_REWARD) + ' coins'); } catch {}
      try { renderer.notifyFloat('+' + (game.goal.ore || goals.GOAL_REWARD) + ' coins', game.state.row, game.state.col, '#f3c66a', 1200); } catch {}
    }
    ui.setGoalLine(goals.goalLabel(game.goal), (game.goal.progress || 0) / Math.max(1, game.goal.target || 1));
  }
  // update hud
  ui.setHud({
    score: game.state.score,
    energy: game.state.energy,
    maxEnergy: CONFIG.energyMax,
    flag: S.country || '',
    rank: null,
    chainLen: game.state.chain.len,
    chainColor: game.state.chain.color,
    depth: game.state.depth * CONFIG.metersPerRow,
  });
  if (!game.tutorial) {
    const tp0 = $('tutorialPrompt');
    if (tp0) tp0.style.display = 'none';
  }
  const itemStatus = $('itemStatus');
  if (itemStatus && game) {
    const st = game.state;
    const bits = [];
    if ((st.shield || 0) > 0) bits.push('Shield ' + st.shield);
    const now2 = (typeof performance !== 'undefined') ? performance.now() : 0;
    if (game && game.magnetUntil && now2 < game.magnetUntil) bits.push('Magnet ' + Math.ceil((game.magnetUntil - now2) / 1000) + 's');
    if ((st.doublerCharges || 0) > 0) bits.push('Doubler ' + st.doublerCharges);
    if (game && game.state && game.state.fastUntil !== undefined && game.state.fastUntil > game.state.moves.length) { const taps = Math.floor((game.state.fastUntil - game.state.moves.length) / 2); bits.push('Speed ' + taps); }
    if ((st.bombs || 0) > 0) bits.push('Bomb ' + st.bombs);
    if (game && game.state && game.state.ghostUntil && game.state.ghostUntil > game.state.moves.length) bits.push('Ghost ' + Math.ceil((game.state.ghostUntil - game.state.moves.length) / 2));
    itemStatus.textContent = bits.join(' · ');
  }
  try { updateBeatTarget(); } catch {}
  updateBombButton();
  // Dark mode: repeated blackouts. Host triggers in multiplayer; guests receive them.
  try {
    if (game && !(game.multiplayer && mpRole !== 'host')) {
      const depthM = game.state.depth * CONFIG.metersPerRow;
      const now = performance.now();
      // End a finished blackout before considering a new one (no stacking).
      if (game.darkUntil && now >= game.darkUntil) {
        game.darkUntil = 0;
        const next = darkmode.rollNextDark(game.state.seed, depthM, game.moves.length);
        game.darkNextDepthM = (next == null) ? Infinity : next;
      }
      if (!game.darkUntil && depthM >= (game.darkNextDepthM == null ? (game.darkTriggerDepth || 0) : game.darkNextDepthM)) {
        const _baseDur = darkmode.darkDurationMs(game.state.seed, depthM, game.moves.length);
        const dur = game.expedition ? upgrades.darkDurationFor(_baseDur, upgradeLevels().lamp) : _baseDur;
        game.darkUntil = now + dur;
        if (!game.tutorial && !game.multiplayer) discoveryEvent({ type: 'blackout', depthM });
        try { renderer.notifyShake(); } catch {}
      }
    }
  } catch {}
  // Tier check: reaching a new depth tier is a win moment.
  try {
    if (game && game.state && !game.state.over && !game.weekly) {
      const before = game.maxTierThisRun;
      const awarded = awardTiers(game, S, CONFIG);
      for (const i of awarded) {
        const tiers = CONFIG.tiers || [];
        try { ui.toast('Tier reached: ' + tiers[i].name + ' (' + tiers[i].m + 'm)'); } catch {}
        try { audio.soundGem(0, 5); } catch {}
        try { renderer.notifyFloat('TIER ' + (i + 1), game.state.row, game.state.col, '#ffde5c', 1200); } catch {}
      }
      if (awarded.length) persist();
      void before;
    }
  } catch {}
  if (boardBefore) {
    const boardAfter = boardSnapshot();
    emitBoardDiff(boardBefore, boardAfter);
  }
  // record move
  game.moves.push(dir);
  if (game.multiplayer && mpRoomId) {
    net.mpUpdate({ roomId: (game && game.roomId) || mpRoomId, pid: MP_PID, score: game.state.score, depth: game.state.depth * CONFIG.metersPerRow, chain: game.state.chain.len, energy: game.state.energy, alive: !game.state.over, row: game.state.row, col: game.state.col, ghost: !!(game.state.ghostUntil && game.state.ghostUntil > game.state.moves.length), items: JSON.stringify({ bombs: game.state.bombs || 0, shield: game.state.shield || 0, doubler: game.state.doublerCharges || 0, colors: S.colors }) }).catch(() => {});
    updateRoomStrip();
  }
  if (game.tutorial) {
    game.tutorialStep = (game.tutorialStep || 0) + 1;
    if (game.tutorialStep >= (game.tutorialSeq || []).length) {
      S.tutorialDone = true;
      persist();
      analytics.track('tutorial_complete');
      // Go straight into the real run: a new player must not be dumped home after 3 taps.
      setTimeout(() => {
        try { ui.toast('Tutorial done. Now beat your country.'); } catch {}
        startRun(false);
      }, 500);
      return;
    }
    game.tutorialExpected = game.tutorialSeq[game.tutorialStep];
    updateTutorialHand();
    updateTutorialPrompt();
  }
  // consume attempt on first move
  if (game.moves.length === 1) consumeAttemptIfNeeded();
  else {
    // update stored attempt
    if (!game.practice && !game.tutorial && game.attemptConsumed) {
      const date = game.date;
      const day = S.days[date];
      if (day && day.attempts.length > 0) {
        const last = day.attempts[day.attempts.length - 1];
        last.moves = encodeMoves(game.moves);
        last.score = game.state.score;
        last.depth = game.state.depth;
        last.longest = game.state.longest;
        day.best = Math.max(day.best || 0, game.state.score);
        persist();
      }
    }
  }
  if (!game.expedition && !game.weekly) {
    S.run = {
      date: game.practice ? 'practice' : game.date,
      salt: game.practice ? 0 : game.salt,
      practice: game.practice,
      moves: encodeMoves(game.moves),
      seed: game.state.seed,
      magnetPulls: Array.isArray(game.magnetPulls) ? game.magnetPulls : [],
    };
    persist();
  } else if (game.expedition) {
    const exp = S.expedition;
    if (exp && exp.activeLevel) {
      expState.recordLevelProgress(exp, {
        moves: encodeMoves(game.moves),
        score: game.state.score,
        depth: game.state.depth,
        gems: game.gems || 0,
        treasures: game.treasures || 0,
      });
      persist();
    }
    updateExpeditionHud();
    // Level complete when the miner reaches the level target depth.
    if (!game.state.over && game.state.depth >= game.levelTargetRows) {
      if (game.state.chain.len > 0) closeChain(game.state, []);
      finishExpeditionLevel(true);
      return;
    }
  }
  // check end: energy depleted OR no legal move remains
  if (!game.state.over && !hasLegalMove(game.state)) {
    if (game.state.chain.len > 0) closeChain(game.state, []);
    game.state.over = true;
  }
  if (game.state.over && !ev.some((e) => e.type === 'caveIn')) {
    game.state.caveIn = false;
  }
  if (game.state.over) {
    if (game.expedition) finishExpeditionLevel(false);
    else onRunEnd();
  }
}

function scheduleRockfall(delay) {
  if (!game || game.state.over) return;
  const t = setTimeout(() => {
    if (!game || game.state.over) return;
    const threat = rockfallThreat(game.state.depth);
    const occupied = (game.rockWarnings || []).map((w) => w.col);
    const cols = pickRockfallCols(game.state, threat.count, occupied);
    if (!cols || cols.length === 0) {
      const nextThreat = rockfallThreat(game.state.depth);
      scheduleRockfall(nextThreat.interval);
      return;
    }
    const now0 = Date.now();
    game.rockWarnings = cols.map((c) => ({ col: c, until: now0 + 900 }));
    try { haptic(haptics.rockfallWarningPattern()); } catch {}
    // visible rock fall for each warned column: rows are world rows, so use the
    // camera offset, otherwise the fall is drawn above the screen deep down.
    const T = renderer.T || 40;
    const camRow = (renderer.camY || 0) / T;
    const fromRow = Math.floor(camRow) - 2;
    const toRow = Math.ceil((renderer.cssH || 400) / T) + fromRow + 3;
    for (const c of cols) {
      try { renderer.notifyRockFall(fromRow, toRow, c, 900); } catch {}
    }
    try { audio.soundRockfall(); } catch {}
    const t2 = setTimeout(() => {
      if (!game || game.state.over) { if (game) { game.rockWarnings = []; } return; }
      game.rockWarnings = [];
      if (game._cancelNextRockfall) {
        game._cancelNextRockfall = false;
        try { ui.toast('Bomb shattered the falling rock'); } catch {}
        const nextThreat = rockfallThreat(game.state.depth);
        scheduleRockfall(nextThreat.interval);
        return;
      }
      let hit = false;
      const minerCol = game.state.col;
      for (const c of cols) {
        if (minerCol === c) {
          hit = true;
          break;
        }
      }
      if (hit && (game.state.shield || 0) > 0) {
        // A shield absorbs the falling rock: no energy loss, chain kept.
        game.state.shield--;
        try { audio.soundRockfall(); } catch {}
        try { renderer.notifyShake(); } catch {}
        haptic(40);
        try { ui.toast(i18n.t('toast.shieldBlocked')); } catch {}
        try { renderer.notifyShieldPop(game.state.row, game.state.col); } catch {}
        try { renderer.notifyFloat('SHIELD', game.state.row, game.state.col, '#bfe7ff', 900); } catch {}
        if (!game.tutorial) discoveryEvent({ type: 'shield_block' });
        updateItemStatus();
      } else if (hit) {
        game.state.energy = Math.max(0, game.state.energy - (CONFIG.cost.rockfall || 5));
        if (game.state.chain && game.state.chain.len > 0) closeChain(game.state, []);
        if (!game.tutorial) discoveryEvent({ type: 'rockfall_hit', survived: (game.state.energy || 0) > 0 });
        try { audio.soundRockfall(); } catch {}
        try { renderer.notifyShake(); } catch {}
        haptic(40);
        try { ui.toast('Falling rock! -5 energy, chain lost'); } catch {}
        try { renderer.notifyFloat('-5 energy', game.state.row, game.state.col, '#ff6b5b', 900); } catch {}
        ui.setHud({
          score: game.state.score,
          energy: game.state.energy,
          maxEnergy: CONFIG.energyMax,
          flag: S.country || '',
          rank: null,
          chainLen: game.state.chain.len,
          chainColor: game.state.chain.color,
          depth: game.state.depth * CONFIG.metersPerRow,
        });
        if (game.state.energy <= 0) {
          game.state.over = true;
          onRunEnd();
          return;
        }
      } else {
        try { ui.toast('Rock missed'); } catch {}
      }
      const nextThreat = rockfallThreat(game.state.depth);
      scheduleRockfall(nextThreat.interval);
    }, 900);
    if (!game._rockTimers) game._rockTimers = [];
    game._rockTimers.push(t2);
  }, delay || 9000);
  if (!game._rockTimers) game._rockTimers = [];
  game._rockTimers.push(t);
}

function scheduleLava(delay) {
  if (!game || game.state.over || !game.chase || game.paused) return;
  // Clear any previous pending timer so only one chain runs.
  if (game._lavaTimers) {
    game._lavaTimers.forEach((t) => clearTimeout(t));
    game._lavaTimers = [];
  }
  const t = setTimeout(() => {
    if (!game || game.state.over || !game.chase || game.paused) return;
    if (isFrozen(game.lavaFrozenUntil, performance.now())) {
      scheduleLava(game.lavaFrozenUntil - performance.now());
      return;
    }
    game.lavaRow = lavaStepDown(game.lavaRow, 1);
    if (renderer) renderer.lavaRow = game.lavaRow;
    if (chaseEnded(game.state, game.lavaRow)) {
      onRunEnd();
      return;
    }
    scheduleLava(chaseInterval(game.state.depth));
  }, delay || 1500);
  if (!game._lavaTimers) game._lavaTimers = [];
  game._lavaTimers.push(t);
  game.lavaNextAt = performance.now() + (delay || 1500);
}

function onRunEnd() {
  if (game && game.expedition) { finishExpeditionLevel(false); return; }
  try { haptic(haptics.runEndPattern()); } catch {}
  if (game && game.goal && !game.goal.awarded) {
    const done = goals.updateGoalProgress(game.goal, game, []);
    if (done) {
      game.goal.awarded = true;
      economy.addCoins(S, game.goal.ore || goals.GOAL_REWARD, 'goal');
      discoveryEvent({ type: 'goal_done' });
      persist();
      try { ui.toast('Goal complete! +' + (game.goal.ore || goals.GOAL_REWARD) + ' coins'); } catch {}
    }
  }
  if (renderer) renderer.rockFalls = [];
  if (game && game._rockTimers) {
    game._rockTimers.forEach((t) => clearTimeout(t));
    game._rockTimers = [];
    if (game.rockWarnings) game.rockWarnings = [];
    game.rockWarning = null;
  }
  if (game && game._lavaTimers) {
    game._lavaTimers.forEach((t) => clearTimeout(t));
    game._lavaTimers = [];
  }
  const mpRid = (game && game.roomId) || mpRoomId;
  if (game && game.multiplayer && mpRid) {
    try { game.state.over = true; } catch {}
    game.mpDead = true;
    game.spectating = true;
    game.selfDead = true;
    net.mpUpdate({ roomId: mpRid, pid: MP_PID, score: game.state.score, depth: game.state.depth * CONFIG.metersPerRow, chain: game.state.longest || 0, energy: game.state.energy, alive: false, row: game.state.row, col: game.state.col, items: JSON.stringify({ bombs: game.state.bombs || 0, shield: game.state.shield || 0, doubler: game.state.doublerCharges || 0, colors: S.colors }) }).catch(() => {});
    // Spectate: do not end the screen; watch the other player.
    ui.setGoalLine('You are out. Waiting for the other player...', 0);
    const ms = $('mpStatus');
    if (ms) { ms.textContent = 'You are out. Waiting for the other player...'; ms.style.display = ''; }
    try { ui.toast('You are out. Waiting for the other player...', 4000); } catch {}
    analytics.track('run_end', { mode: 'mp_spectate', score: Number(game.state.score) || 0, depth: (Number(game.state.depth) || 0) * CONFIG.metersPerRow, moves: Array.isArray(game.moves) ? game.moves.length : 0 });
    return;
  }
  const tp = $('tutorialPrompt');
  if (tp) tp.style.display = 'none';
  const ts = $('tutorialSkip');
  if (ts) ts.style.display = 'none';
  audio.soundRunEnd();
  haptic(60);
  hideBottomNav();
  missionEvent('run', 1);
  mode = 'dead';
  // A finished run must not be resumed from storage on reload.
  // A weekly run keeps the saved daily run untouched.
  if (!game.weekly) {
    S.run = null;
    persist();
  }
  // Clear any pending cave-in and stop the falling-rock pose once the run is over.
  if (game && game.state) {
    game.state.pendingCaveIns = [];
    game.state.caveIn = game.state.caveIn; // keep reason for dead card text
  }
  if (game && game._rockTimers) {
    game._rockTimers.forEach((t) => clearTimeout(t));
    game._rockTimers = [];
    if (game.rockWarnings) game.rockWarnings = [];
    game.rockWarning = null;
  }
  if (game && game._lavaTimers) {
    game._lavaTimers.forEach((t) => clearTimeout(t));
    game._lavaTimers = [];
  }
  if (renderer) {
    renderer.moveAnim = null;
    if (game && game.state) {
      renderer.playerVisual.row = game.state.row;
      renderer.playerVisual.col = game.state.col;
      renderer.playerVisual.t = 1;
    }
  }
  // save final attempt state already saved in applyMove
  // update streak for ranked
  if (!game.practice && !game.tutorial) {
    updateStreak(game.date);
  }
  analytics.track('run_end', {
    mode: game.tutorial ? 'tutorial' : game.multiplayer ? 'mp' : game.practice ? 'practice' : 'daily',
    score: Number(game.state.score) || 0,
    depth: (Number(game.state.depth) || 0) * CONFIG.metersPerRow,
    moves: Array.isArray(game.moves) ? game.moves.length : 0,
  });
  // submit score if ranked
  if (!game.practice && !game.tutorial) {
    submitBestIfNeeded();
  }
  // update player record
  if (!S.record) S.record = { bestScore: 0, bestDepth: 0, bestChain: 0, vsWins: 0, vsLosses: 0 };
  if (!game.chase && !game.beatRun && !game.weekly) {
    S.record.bestScore = Math.max(S.record.bestScore || 0, game.state.score || 0);
    S.record.bestDepth = Math.max(S.record.bestDepth || 0, (game.state.depth || 0) * CONFIG.metersPerRow);
    S.record.bestChain = Math.max(S.record.bestChain || 0, game.state.longest || 0);
  }
  if (game.chase) {
    if (!S.chaseRecord) S.chaseRecord = { bestScore: 0, bestDepth: 0, bestChain: 0 };
    const prevBest = S.chaseRecord.bestScore || 0;
    game.chaseNewBest = (game.state.score || 0) > prevBest;
    S.chaseRecord.bestScore = Math.max(prevBest, game.state.score || 0);
    S.chaseRecord.bestDepth = Math.max(S.chaseRecord.bestDepth || 0, (game.state.depth || 0) * CONFIG.metersPerRow);
    S.chaseRecord.bestChain = Math.max(S.chaseRecord.bestChain || 0, game.state.longest || 0);
  }
  if (game.weekly) {
    // Weekly local best for this period, then one verified submission.
    if (!S.weekly || S.weekly.period !== game.weeklyPeriod) {
      S.weekly = { period: game.weeklyPeriod, best: 0, depth: 0, longest: 0, rank: null };
    }
    S.weekly.best = Math.max(Number(S.weekly.best) || 0, Number(game.state.score) || 0);
    S.weekly.depth = Math.max(Number(S.weekly.depth) || 0, (Number(game.state.depth) || 0) * CONFIG.metersPerRow);
    S.weekly.longest = Math.max(Number(S.weekly.longest) || 0, Number(game.state.longest) || 0);
    persist();
    submitWeeklyRun(game);
  }
  if (game && game.beatRun) {
    S.beatTarget = null;
    if (S.run) S.run.beatTarget = null;
  }
  // Weekly event progress
  try {
    const ev = eventForWeek(game.practice ? todayUtc() : (game.date || todayUtc()));
    if (ev && !game.practice && !game.tutorial) {
      const meters = (game.state.depth || 0) * CONFIG.metersPerRow;
      if (S.eventBestWeek !== ev.week) { S.eventBestWeek = ev.week; S.eventBestDepth = 0; }
      if (meters > (S.eventBestDepth || 0)) S.eventBestDepth = meters;
      if ((S.eventBestDepth || 0) >= (ev.goalM || 300) && S.eventClaimedWeek !== ev.week) {
        S.eventClaimedWeek = ev.week;
        if (!S.badges) S.badges = [];
        if (!S.badges.includes('event-' + ev.week)) S.badges.push('event-' + ev.week);
        try { ui.toast('Event goal reached! Reward unlocked'); } catch {}
      }
    }
  } catch {}
  if (!game.multiplayer) {
    discoveryEvent({
      type: 'run_end',
      mode: game.chase ? 'chase' : game.weekly ? 'weekly' : game.practice ? 'practice' : 'daily',
      score: Number(game.state.score) || 0,
      depthM: (Number(game.state.depth) || 0) * CONFIG.metersPerRow,
      energy: Math.max(0, Math.floor(Number(game.state.energy) || 0)),
    });
  }
  payLevelsAndNotify();
  persist();
  evaluateAchievements();
  const showDead = () => {
    stopLoop();
    ui.showScreen('dead');
    const replay = $('replay');
    if (replay) replay.classList.remove('active');
    const hudEl = document.querySelector('.hud');
    if (hudEl) hudEl.style.display = 'none';
    const chainEl = document.querySelector('.chainBarWrap');
    if (chainEl) chainEl.style.display = 'none';
    ui.setGoalLine('', 0);
    const lrbd = $('legendRunBtn');
    if (lrbd) lrbd.style.display = 'none';
    const toastEl = $('toast');
    if (toastEl) { toastEl.classList.remove('show'); toastEl.textContent = ''; }
    const zb = $('zoneBanner');
    if (zb) { zb.style.opacity = '0'; zb.style.display = 'none'; zb.textContent = ''; }
    const scoreEl = $('score'); if (scoreEl) scoreEl.textContent = '';
    const energyEl = $('energyNum'); if (energyEl) energyEl.textContent = '';
    const flagEl = $('flag'); if (flagEl) flagEl.innerHTML = '';
    const rankEl = $('rank'); if (rankEl) rankEl.textContent = '';
    renderDeadCard();
    flushDiscoveryReveals();
  };
  if (game.state.caveIn) {
    // Wait only for the remaining fall time plus a short impact pause, never a second full fall.
    const fall = game._caveInFall;
    const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    let remaining = 0;
    if (fall && Number.isFinite(fall.start) && Number.isFinite(fall.dur)) {
      remaining = Math.max(0, fall.start + fall.dur - now);
    }
    setTimeout(showDead, remaining + 350);
  } else {
    showDead();
  }
}

function replayRun() {
  if (!game) return;
  const moves = [...game.moves];
  const seed = game.state.seed;
  const st = createState(seed);
  const replayGame = {
    state: st,
    practice: true,
    date: null,
    salt: 0,
    moves: [],
    prevTunnel: null,
    tutorial: false,
    started: true,
    attemptConsumed: false,
  };
  mode = 'play';
  ui.showScreen('play');
  const hudEl = document.querySelector('.hud');
  if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap');
  if (chainEl) chainEl.style.display = 'none';
  renderer.setGame(replayGame);
  renderer.rockFalls = [];
  renderer.playerVisual.row = st.row;
  renderer.playerVisual.col = st.col;
  renderer.playerVisual.t = 1;
  startLoop();
  let i = 0;
  let caveIn = false;
  const iv = setInterval(() => {
    if (i >= moves.length || st.over) {
      clearInterval(iv);
      const delay = caveIn ? Math.max(650, (st.row + 2) * 90) + 350 : 400;
      setTimeout(() => {
        stopLoop();
        mode = 'dead';
        ui.showScreen('dead');
        const toastEl = $('toast');
        if (toastEl) { toastEl.classList.remove('show'); toastEl.textContent = ''; }
        const zb2 = $('zoneBanner');
        if (zb2) { zb2.style.opacity = '0'; zb2.style.display = 'none'; zb2.textContent = ''; }
        ui.setGoalLine('', 0);
        const scoreEl2 = $('score'); if (scoreEl2) scoreEl2.textContent = '';
        const energyEl2 = $('energyNum'); if (energyEl2) energyEl2.textContent = '';
        const flagEl2 = $('flag'); if (flagEl2) flagEl2.innerHTML = '';
        const rankEl2 = $('rank'); if (rankEl2) rankEl2.textContent = '';
        renderDeadCard();
      }, delay);
      return;
    }
    const before = { row: st.row, col: st.col };
    const ev = step(st, moves[i]);
    const after = { row: st.row, col: st.col };
    if (before.row !== after.row || before.col !== after.col) renderer.notifyMove(before.row, before.col, after.row, after.col);
    if (Array.isArray(ev)) {
      for (const e of ev) {
        if (e.type === 'rockFall') renderer.notifyRockFall(e.fromRow, e.toRow, e.col);
        if (e.type === 'caveIn') { caveIn = true; renderer.notifyShake(); }
      }
    }
    if (st.caveIn) caveIn = true;
    i++;
  }, 180);
}

function updateRoomStrip() {
  const el = $('roomStrip');
  if (!el) return;
  if (!game || !game.multiplayer) { el.style.display = 'none'; el.innerHTML = ''; return; }
  el.style.display = 'flex';
  el.innerHTML = '';
  const selfEntry = { pid: MP_PID, country: S.country, score: game.state.score, alive: !game.state.over, colors: S.colors };
  const list = [selfEntry].concat(game.remotePlayers || []);
  // exactly two scores, one per player
  for (const m of list.slice(0, 2)) {
    const chip = document.createElement('span');
    chip.className = 'roomChip';
    chip.style.fontSize = '10px';
    chip.style.padding = '1px 4px';
    const dot = document.createElement('span');
    dot.style.display = 'inline-block';
    dot.style.width = '8px';
    dot.style.height = '8px';
    dot.style.borderRadius = '50%';
    dot.style.marginRight = '3px';
    dot.style.verticalAlign = 'middle';
    const col = (m.colors && m.colors.suit) ? m.colors.suit : '#4a74b8';
    dot.style.background = col;
    chip.appendChild(dot);
    const fi = flagImg(m.country);
    if (fi) { fi.width = 10; fi.height = 7; chip.appendChild(fi); }
    const t = document.createElement('span');
    t.textContent = String(m.score || 0);
    chip.appendChild(t);
    if (m.pid === MP_PID) chip.style.outline = '1px solid var(--gold)';
    el.appendChild(chip);
  }
}

function renderRoomStandings() {
  const dr = $('deadRank');
  if (!dr || !game || !game.multiplayer) return;
  dr.innerHTML = '';
  const selfScore = game.state.score || 0;
  const selfDepth = game.state.depth * CONFIG.metersPerRow;
  const remotes = (game.remotePlayers || []).slice();
  const friend = remotes[0] || null;
  // Winner line above the scores.
  let winnerText = 'Nobody won';
  if (friend) {
    const fScore = friend.score || 0;
    if (selfScore > fScore) winnerText = 'You won';
    else if (fScore > selfScore) winnerText = 'Your friend won';
    else winnerText = 'Nobody won';
  }
  const winEl = document.createElement('div');
  winEl.style.width = '100%';
  winEl.style.textAlign = 'center';
  winEl.style.fontWeight = '700';
  winEl.style.marginBottom = '6px';
  winEl.textContent = winnerText;
  dr.appendChild(winEl);

  const pTitle = document.createElement('div');
  pTitle.style.fontWeight = '700';
  pTitle.style.width = '100%';
  pTitle.style.marginTop = '2px';
  pTitle.textContent = 'Players';
  dr.appendChild(pTitle);

  const makeRow = (label, country, score, depth, alive) => {
    const row = document.createElement('div');
    row.style.display = 'flex';
    row.style.alignItems = 'center';
    row.style.gap = '6px';
    row.style.width = '100%';
    row.style.justifyContent = 'center';
    const fi = flagImg(country);
    if (fi) row.appendChild(fi);
    const name = document.createElement('span');
    name.textContent = label;
    row.appendChild(name);
    const sc = document.createElement('span');
    sc.textContent = (score || 0) + ' pts';
    row.appendChild(sc);
    const dep = document.createElement('span');
    dep.textContent = (depth || 0) + 'm';
    row.appendChild(dep);
    if (alive === false) {
      const mark = document.createElement('span');
      mark.textContent = 'out of energy';
      mark.style.opacity = '0.7';
      row.appendChild(mark);
    }
    return row;
  };

  const youRow = makeRow('You', S.country, selfScore, selfDepth, false);
  youRow.style.fontWeight = '700';
  dr.appendChild(youRow);

  for (const m of remotes) {
    const row = makeRow('Your friend', m.country, m.score, m.depth, m.alive);
    dr.appendChild(row);
  }

  // Update versus record once, comparing the two scores.
  if (friend && !game._vsRecorded) {
    game._vsRecorded = true;
    if (!S.record) S.record = { bestScore: 0, bestDepth: 0, bestChain: 0, vsWins: 0, vsLosses: 0 };
    if (selfScore > (friend.score || 0)) S.record.vsWins = (S.record.vsWins || 0) + 1;
    else if ((friend.score || 0) > selfScore) S.record.vsLosses = (S.record.vsLosses || 0) + 1;
    persist();
    evaluateAchievements();
  }
}

function renderDeadCard() {
  const msg = $('deadMsg');
  let reason = '';
  if (game.state.lavaDeath) reason = 'Lava reached you';
  else if (game.state.caveIn) reason = i18n.t('dead.reasonCeiling');
  else if (game.state.energy <= 0) reason = i18n.t('dead.reasonEnergy');
  else reason = i18n.t('dead.reasonNoMove');
  if (msg) msg.textContent = reason;
  const sc = $('deadScore');
  if (sc) {
    const targetScore = Math.max(0, Math.round(Number(game.state.score) || 0));
    if (deadCountRaf) { try { cancelAnimationFrame(deadCountRaf); } catch {} deadCountRaf = 0; }
    const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduced || targetScore === 0) {
      sc.textContent = String(targetScore);
    } else {
      const started = performance.now();
      const dur = 520;
      const tick = (now) => {
        const p = Math.min(1, Math.max(0, (now - started) / dur));
        const eased = 1 - Math.pow(1 - p, 3);
        sc.textContent = String(Math.round(targetScore * eased));
        if (p < 1) deadCountRaf = requestAnimationFrame(tick);
        else { sc.textContent = String(targetScore); deadCountRaf = 0; }
      };
      sc.textContent = '0';
      deadCountRaf = requestAnimationFrame(tick);
    }
  }
  const dep = $('deadDepth');
  if (dep) dep.textContent = i18n.t('dead.depth', { depth: game.state.depth * CONFIG.metersPerRow });
  const tierEl = $('deadTier');
  if (tierEl) {
    if (game.chase || game.weekly) { tierEl.style.display = 'none'; tierEl.textContent = ''; }
    else {
      const ti = (game && Number.isFinite(game.maxTierThisRun)) ? game.maxTierThisRun : ((S.bestTier || 0) - 1);
      const tiers = CONFIG.tiers || [];
      const name = (ti >= 0 && tiers[ti]) ? tiers[ti].name : '';
      tierEl.textContent = name ? ('Tier: ' + name) : '';
      tierEl.style.display = name ? '' : 'none';
    }
  }
  const rewardsEl = $('deadRewards');
  const goalEl = $('deadGoal');
  const oreEl = $('deadOre');
  if (goalEl) {
    if (!game.chase && game.goal && (game.goal.done || (game.goal.progress || 0) >= (game.goal.target || 1))) {
      goalEl.textContent = goals.goalLabel(game.goal);
      goalEl.style.display = '';
    } else {
      goalEl.textContent = '';
      goalEl.style.display = 'none';
    }
  }
  if (oreEl) {
    if (!game.chase && game.goal && game.goal.awarded) {
      oreEl.textContent = '+' + (game.goal.ore || goals.GOAL_REWARD) + ' coins';
      oreEl.style.display = '';
    } else {
      oreEl.textContent = '';
      oreEl.style.display = 'none';
    }
  }
  if (rewardsEl) {
    const hasReward = !game.chase && !game.weekly && ((tierEl && tierEl.style.display !== 'none' && tierEl.textContent) || (goalEl && goalEl.style.display !== 'none') || (oreEl && oreEl.style.display !== 'none'));
    rewardsEl.style.display = hasReward ? 'flex' : 'none';
  }
  const deadRoot = $('dead');
  if (deadRoot) deadRoot.classList.toggle('chaseEnd', !!game.chase);
  const beatEl = $('deadBeat');
  if (beatEl) {
    if (game.weekly) { beatEl.textContent = 'Weekly challenge · one best score per week'; beatEl.style.display = ''; }
    else if (game.chase) { beatEl.style.display = 'none'; beatEl.textContent = ''; }
    else {
      const ti = (game && Number.isFinite(game.maxTierThisRun)) ? game.maxTierThisRun : ((S.bestTier || 0) - 1);
      const tiers = CONFIG.tiers || [];
      const next = tiers[ti + 1];
      beatEl.textContent = next ? ('Beat it: reach ' + next.m + 'm') : 'You reached the bottom. Beat your score.';
      beatEl.style.display = '';
    }
  }
  const lng = $('deadLongest');
  if (lng) lng.textContent = i18n.t('dead.longest', { n: game.state.longest || 0 });
  const bd = $('deadBreakdown');
  if (bd) {
    if (game.weekly) {
      const w = S.weekly && S.weekly.period === game.weeklyPeriod ? S.weekly : { best: 0 };
      let line = 'Weekly best: ' + (w.best || 0);
      if ((w.best || 0) > 0 && (game.state.score || 0) >= (w.best || 0)) line += ' · New best!';
      bd.textContent = line;
    } else if (game.chase) {
      const cr = S.chaseRecord || { bestScore: 0 };
      const best = cr.bestScore || 0;
      let line = 'Chase best: ' + best;
      if (game.chaseNewBest) line += ' · New best!';
      else {
        const missed = Math.max(0, best - (game.state.score || 0));
        if (missed > 0) line += ' · So close: ' + missed + ' pts to beat your best';
      }
      bd.textContent = line;
    } else {
      const chains = game.state.chains || [];
      const nChains = chains.length;
      const nGems = chains.reduce((a, c) => a + (c.len || 0), 0);
      bd.textContent = i18n.tn('dead.gems', nGems) + ' · ' + i18n.tn('dead.chains', nChains);
      const bestScore = (S.record && S.record.bestScore) || 0;
      const missed = Math.max(0, bestScore - (game.state.score || 0));
      if (missed > 0) bd.textContent += ' · So close: ' + missed + ' pts to beat your best';
    }
  }
  const triesEl = $('deadTries');
  if (triesEl) {
    if (game.chase) {
      triesEl.style.display = 'none';
      triesEl.textContent = '';
    } else if (game.weekly) {
      triesEl.style.display = 'none';
      triesEl.textContent = '';
    } else if (game.tutorial) {
      triesEl.textContent = '';
    } else if (game.multiplayer) {
      triesEl.textContent = '';
    } else if (game.practice) {
      triesEl.textContent = i18n.t('dead.practice');
    } else {
      const date = game.date;
      const day = date ? S.days[date] : null;
      const used = day ? day.attempts.length : 0;
      const left = Math.max(0, CONFIG.maxAttempts - used);
      triesEl.textContent = left > 0 ? i18n.tn('dead.triesLeft', left) : i18n.t('dead.noTries');
    }
  }
  const dr = $('deadRank');
  if (dr && game && (game.chase || game.weekly)) {
    dr.style.display = 'none';
    dr.innerHTML = '';
  } else if (dr && game && game.multiplayer) {
    renderRoomStandings();
  } else if (dr) {
    if (game.practice || game.tutorial) {
      // Practice runs are never submitted, so there is no ranking line to show.
      dr.style.display = 'none';
      dr.innerHTML = '';
    } else {
      const summary = latestSummary && latestSummary.date === game.date ? latestSummary : null;
      const queued = !summary && Array.isArray(S.pending) && S.pending.some((p) => p && p.date === game.date);
      if (summary) {
        renderDeadSummary(summary);
      } else if (queued) {
        // Offline ranked run: the score is queued and will be sent when online.
        renderDeadSummary(null);
      } else {
        dr.style.display = 'none';
        dr.innerHTML = '';
      }
    }
  }
  const strip = $('deadChainStrip');
  if (strip) {
    const colors = ['#E4572E', '#2E86DE', '#F5C518', '#2ECC71'];
    const shape = (ci, color) => {
      if (ci === 0) return `<svg width="14" height="14" viewBox="0 0 12 12" style="display:inline-block"><polygon points="6,1 11,11 1,11" fill="${color}" stroke="#fff" stroke-width="1"/></svg>`;
      if (ci === 1) return `<svg width="14" height="14" viewBox="0 0 12 12" style="display:inline-block"><circle cx="6" cy="6" r="5" fill="${color}" stroke="#fff" stroke-width="1"/></svg>`;
      if (ci === 2) return `<svg width="14" height="14" viewBox="0 0 12 12" style="display:inline-block"><rect x="1" y="1" width="10" height="10" fill="${color}" stroke="#fff" stroke-width="1"/></svg>`;
      return `<svg width="14" height="14" viewBox="0 0 12 12" style="display:inline-block"><polygon points="6,1 11,6 6,11 1,6" fill="${color}" stroke="#fff" stroke-width="1"/></svg>`;
    };
    let html = '';
    let n = 0;
    for (const ch of game.state.chains || []) {
      if ((ch.len || 0) < 3) continue;
      const ci = ch.color >= 0 ? ch.color : 0;
      const color = colors[ci];
      const k = Math.min(ch.len, 8);
      for (let i = 0; i < k && n < 48; i++) {
        html += shape(ci, color);
        n++;
      }
    }
    strip.innerHTML = html;
  }
  const againBtn = $('againBtn');
  if (againBtn) {
    const date = game.date;
    const day = date ? S.days[date] : null;
    const used = day ? day.attempts.length : 0;
    againBtn.style.display = (game.multiplayer ? 'none' : ((game.practice || used < CONFIG.maxAttempts) ? '' : 'none'));
  }
  const shareBtn = $('shareBtn');
  if (shareBtn) shareBtn.style.display = game.practice ? 'none' : '';
  const beatRunBtn = $('beatRunBtn');
  if (beatRunBtn) beatRunBtn.style.display = (game.chase || game.practice) ? 'none' : '';
  const cardBtn = $('cardBtn');
  if (cardBtn) cardBtn.style.display = (game.chase || game.weekly) ? 'none' : '';
  const countriesBtn = $('countriesBtn');
  if (countriesBtn) countriesBtn.style.display = (game.chase || game.weekly) ? 'none' : '';
  const mpAgain = $('mpAgainBtn');
  if (mpAgain) mpAgain.style.display = (game.chase || !game.multiplayer) ? 'none' : '';
  const deadBeatTarget = $('deadBeatTarget');
  if (deadBeatTarget) {
    if (game.beatTarget != null) {
      const beat = game.beatTarget;
      const score = game.state.score || 0;
      deadBeatTarget.style.display = '';
      deadBeatTarget.textContent = score > beat ? ('You beat ' + beat) : (beat + ' to beat');
    } else {
      deadBeatTarget.style.display = 'none';
      deadBeatTarget.textContent = '';
    }
  }
  renderDeadWeekly();
}

function renderDeadWeekly() {
  const el = $('deadWeekly');
  if (!el) return;
  if (!game || !game.weekly) { el.style.display = 'none'; el.textContent = ''; return; }
  el.style.display = '';
  el.textContent = game.weeklyStatus || 'Submitting weekly run...';
}

async function submitWeeklyRun(g) {
  if (!g || !g.weekly) return;
  const payload = {
    pid: S.pid,
    country: S.country,
    runId: g.weeklyRunId,
    moves: encodeMoves(g.moves || []),
    pulls: Array.isArray(g.magnetPulls) ? g.magnetPulls : [],
    ruleVersion: CONFIG.ruleVersion,
  };
  g.weeklyStatus = 'Submitting weekly run...';
  if (mode === 'dead' && game === g) renderDeadWeekly();
  try {
    const res = await net.submitWeekly(payload);
    if (res && res.ok) {
      const period = res.period || g.weeklyPeriod;
      if (!S.weekly || S.weekly.period !== period) S.weekly = { period, best: 0, depth: 0, longest: 0, rank: null };
      S.weekly.best = Math.max(Number(S.weekly.best) || 0, Number(res.best) || 0);
      S.weekly.depth = Math.max(Number(S.weekly.depth) || 0, Number(res.bestDepth != null ? res.bestDepth : res.depth) || 0);
      S.weekly.longest = Math.max(Number(S.weekly.longest) || 0, Number(res.bestLongest != null ? res.bestLongest : res.longest) || 0);
      if (Number.isInteger(res.rank) && res.rank > 0) S.weekly.rank = res.rank;
      // Rewards paid through the economy layer with stable per-period tx ids.
      const rw = weeklyRewards.claimWeeklyRewards(S, period, res.rank);
      // Each verified weekly submit counts once for the Weekly Regular achievement.
      achievements.bumpAchievementStat(ensureAchievements(), 'weeklyPlays', 1);
      payLevelsAndNotify();
      persist();
      evaluateAchievements();
      g.weeklyResult = res;
      const bits = ['Verified: ' + (Number(res.score) || 0)];
      if (res.improved === false && (Number(res.best) || 0) > 0) bits.push('best ' + res.best);
      if (res.rank) bits.push('rank ' + res.rank);
      if (rw.claimed) bits.push('weekly rewards claimed');
      g.weeklyStatus = bits.join(' · ');
      analytics.track('weekly_submit_ok', { score: Number(res.score) || 0, duplicate: !!res.duplicate });
    } else {
      g.weeklyStatus = "Submitted? No — can't reach the board now. Your run is saved on this device.";
    }
  } catch (e) {
    g.weeklyStatus = "Can't reach the board now. Your run is saved on this device.";
  }
  if (mode === 'dead' && game === g) renderDeadWeekly();
}

function updateStreak(date) {
  const last = S.streak.last;
  if (last === date) return;
  const diff = last ? daysBetween(last, date) : null;
  if (diff === 1) S.streak.n = (S.streak.n || 0) + 1;
  else if (diff === null || diff > 1) S.streak.n = 1;
  S.streak.last = date;
  try { achievements.bumpAchievementStat(ensureAchievements(), 'bestStreak', S.streak.n || 0); evaluateAchievements(); } catch {}
  persist();
  ui.setStreak(S.streak.n);
}

function isStaleError(e) {
  const code = e && e.data && e.data.error;
  return !!(e && e.status === 409 && (code === 'UPDATE_REQUIRED' || code === 'STALE_SALT'));
}

async function submitBestIfNeeded() {
  const date = game.date;
  const day = S.days[date];
  if (!day || day.attempts.length === 0) return;
  const last = day.attempts[day.attempts.length - 1];
  if (!last.runId) { last.runId = makeRunId(); persist(); }
  const payload = {
    date,
    pid: S.pid,
    salt: day.salt,
    country: S.country,
    runId: last.runId,
    moves: last.moves,
    pulls: (game && Array.isArray(game.magnetPulls)) ? game.magnetPulls : [],
    ruleVersion: CONFIG.ruleVersion,
  };
  try {
    const res = await net.submitScore(payload);
    if (res && res.ok) {
      day.submitted = true;
      persist();
      latestSummary = { ...res, date };
      analytics.track('score_submit_ok', { score: Number(res.score) || 0, duplicate: !!res.duplicate });
      if (mode === 'dead' && game && game.date === date) renderDeadSummary(latestSummary);
    } else if (res && res.offline) {
      addPending(S.pending, payload);
      persist();
      showSavedOffline(date);
    }
  } catch (e) {
    const code = (e && e.data && e.data.error) || String((e && e.status) || 'network');
    analytics.track('score_submit_fail', { code });
    if (isStaleError(e)) {
      triggerUpdateRequired(code === 'UPDATE_REQUIRED');
      return;
    }
    if (code === 'NO_ATTEMPTS') return;
    if (!(e && e.status && e.status >= 400 && e.status < 500 && e.status !== 429)) {
      addPending(S.pending, payload);
      persist();
      showSavedOffline(date);
    }
  }
}

// Ranked run saved to the offline queue: show the offline line on the result card.
function showSavedOffline(date) {
  if (mode !== 'dead' || !game || game.date !== date || game.chase || game.multiplayer) return;
  renderDeadSummary(null);
}

async function flushPending() {
  if (!net.hasBackend()) return;
  const { remaining, stale } = await flushPendingQueue({
    pending: S.pending,
    ruleVersion: CONFIG.ruleVersion,
    submit: (payload) => net.submitScore(payload),
    onSubmitted: (p, res) => {
      const day = S.days[p.date];
      if (day) day.submitted = true;
      analytics.track('score_submit_ok', { score: Number(res.score) || 0, duplicate: !!res.duplicate, pending: true });
    },
    isStaleError,
  });
  S.pending = remaining;
  persist();
  // Old-rule runs can no longer be verified; a refresh is safer than a silent drop.
  if (stale) triggerUpdateRequired(false);
}

function updateTutorialPrompt() {
  const el = $('tutorialPrompt');
  if (!el || !game || !game.tutorial) return;
  const idx = Math.min(TUTORIAL_PROMPTS.length - 1, game.tutorialStep || 0);
  el.textContent = i18n.t(TUTORIAL_PROMPTS[idx]);
  // keep the prompt in the message band above the HUD, never over tiles
  el.style.bottom = 'auto';
  el.style.top = (window.innerHeight - 168) + 'px';
  el.style.display = 'block';
}

function updateTutorialHand() {
  const hand = $('hand');
  if (!hand || !game || !renderer) return;
  const dir = game.tutorialExpected;
  const st = game.state;
  let tr = st.row, tc = st.col;
  if (dir === 0) tc--;
  else if (dir === 1) tc++;
  else if (dir === 2) tr++;
  const rect = renderer.canvas.getBoundingClientRect();
  const T = renderer.T;
  const x = rect.left + tc * T + T / 2;
  const y = rect.top + (tr * T + T / 2) - renderer.camY;
  hand.style.left = x + 'px';
  hand.style.top = y + 'px';
  hand.classList.add('show');
}

function startTutorial(practice) {
  hideBottomNav();
  practice = !!practice;
  ensureAudio();
  analytics.track('tutorial_start');
  latestSummary = null;
  let date = null, salt = 0, seed;
  if (practice) {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    seed = 'vein1|practice|' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    date = todayUtc();
    if (!S.days[date]) S.days[date] = { salt: dailySalt(date), attempts: [], best: 0, submitted: false };
    salt = S.days[date].salt;
    seed = dailySeed(date, salt);
  }
  game = {
    state: createState(seed),
    practice,
    date,
    salt,
    moves: [],
    prevTunnel: null,
    tutorial: true,
    started: false,
    attemptConsumed: false,
    tutorialStep: 0,
    tutorialTimer: 0,
    maxTierThisRun: -1,
    darkTriggerDepth: darkmode.darkTriggerDepth(seed),
    darkNextDepthM: darkmode.darkTriggerDepth(seed),
    darkDurationMs: darkmode.darkDurationMs(seed),
    darkTriggered: false,
    darkUntil: 0,
    lightUntil: 0,
  };
  mode = 'play';
  ui.showScreen('play');
  const hudEl2 = document.querySelector('.hud');
  if (hudEl2) hudEl2.style.display = '';
  const chainEl2 = document.querySelector('.chainBarWrap');
  if (chainEl2) chainEl2.style.display = '';
  if (game && game.goal) { ui.setGoalLine(goals.goalLabel(game.goal), (game.goal.progress || 0) / Math.max(1, game.goal.target || 1)); }
  else { ui.setGoalLine('', 0); }
  const lrb2 = $('legendRunBtn');
  if (lrb2) lrb2.style.display = 'none';
  renderer.setGame(game);
  renderer.playerVisual.row = game.state.row;
  renderer.playerVisual.col = game.state.col;
  renderer.playerVisual.t = 1;
  ui.setHud({
    score: game.state.score,
    energy: game.state.energy,
    maxEnergy: CONFIG.energyMax,
    flag: '',
    rank: null,
    chainLen: game.state.chain.len,
    chainColor: game.state.chain.color,
    depth: game.state.depth * CONFIG.metersPerRow,
  });
  moveQueue = [];
  game.tutorialStep = 0;
  game.tutorialSeq = [];
  game.tutorialExpected = -1;
  game.tutorialStart = performance.now();
  game.tutorialDuration = 6000;
  startLoop();
  if (!S.scoringHintShown) {
    const sh = $('scoreHint');
    if (sh) sh.style.display = 'flex';
  }
  const tsk = $('tutorialSkip');
  if (tsk) tsk.style.display = '';
}

function openCountry() {
  mode = 'country';
  ui.showScreen('country');
  const hudEl = document.querySelector('.hud');
  if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap');
  if (chainEl) chainEl.style.display = 'none';
  loadCountry();
}

function rankHasScore(c) {
  return !!c && (Number(c.n) || 0) > 0 && (Number(c.avg) || 0) > 0;
}

function renderRankSkeleton(list) {
  if (!list) return;
  list.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'rankState rankLoading';
  const line = document.createElement('div');
  line.textContent = i18n.t('load.loading');
  box.appendChild(line);
  list.appendChild(box);
}

function renderRankState(list, message, opts) {
  if (!list) return;
  list.innerHTML = '';
  const box = document.createElement('div');
  const offline = !!(opts && opts.offline);
  box.className = 'rankState' + (offline ? ' offline' : '');
  const line = document.createElement('div');
  line.textContent = message;
  box.appendChild(line);
  if (!offline) {
    const retry = document.createElement('button');
    retry.className = 'btn';
    retry.textContent = i18n.t('home.tryAgain');
    retry.addEventListener('click', () => { loadCountry(); });
    box.appendChild(retry);
  }
  list.appendChild(box);
}

function buildRankRow(c, pos, winsByCountry, opts) {
  const row = document.createElement('div');
  row.className = 'countryRow' + (c.c === S.country ? ' me' : '') + ((opts && opts.pinned) ? ' pinned' : '');
  const posEl = document.createElement('span');
  posEl.className = 'rankPos';
  posEl.textContent = pos == null ? '—' : String(pos);
  row.appendChild(posEl);
  const flagSpan = document.createElement('span');
  flagSpan.className = 'countryFlag';
  const fi = flagImg(c.c);
  if (fi) flagSpan.appendChild(fi);
  row.appendChild(flagSpan);
  const name = document.createElement('span');
  name.className = 'countryName';
  name.textContent = c.c;
  row.appendChild(name);
  const wins = document.createElement('span');
  wins.className = 'countryWins';
  wins.textContent = String((winsByCountry && winsByCountry[c.c]) || 0);
  row.appendChild(wins);
  const avg = document.createElement('span');
  avg.className = 'countryAvg';
  avg.textContent = rankHasScore(c) ? String(Math.round(c.avg)) : '—';
  row.appendChild(avg);
  return row;
}

async function loadCountry() {
  const list = $('countryList');
  const date = todayUtc();
  const rankingTitleEl = $('rankingTitle');
  if (rankingTitleEl) rankingTitleEl.textContent = i18n.t('home.ranking');
  const rankingDateEl = $('rankingDate');
  if (rankingDateEl) rankingDateEl.textContent = date;
  const explainEl = $('rankingExplain');
  if (explainEl) explainEl.textContent = i18n.t('country.winsNote');
  renderRankSkeleton(list);
  if (net.isOfflineNow()) {
    renderRankState(list, i18n.t('load.offlineRanking'), { offline: true });
    return;
  }
  try {
    const data = await net.fetchDaily(date);
    if (!data) {
      if (net.isOfflineNow() || !net.hasBackend()) renderRankState(list, i18n.t('load.offlineRanking'), { offline: true });
      else renderRankState(list, 'Could not load ranking.');
      return;
    }
    const countriesAll = Array.isArray(data.countries) ? data.countries.slice() : [];
    const totalPlayers = Number((data.global && data.global.n) || 0) || countriesAll.reduce((a, c) => a + (Number(c.n) || 0), 0);
    if (rankingDateEl) rankingDateEl.textContent = date + ' · ' + totalPlayers + ' players';
    const hasData = countriesAll.length > 0 || totalPlayers > 0;
    if (!hasData) {
      renderRankState(list, 'No one has played today yet.');
      return;
    }
    const scored = countriesAll.filter(rankHasScore).sort((a, b) => (Number(b.avg) || 0) - (Number(a.avg) || 0));
    const unscored = countriesAll.filter((c) => !rankHasScore(c)).sort((a, b) => String(a.c).localeCompare(String(b.c)));
    const sorted = scored.concat(unscored);
    const mpData = await net.mpRanking().catch(() => null);
    const winsByCountry = {};
    if (mpData && Array.isArray(mpData.countries)) {
      for (const c of mpData.countries) winsByCountry[c.c] = c.wins || 0;
    }
    if (list) list.innerHTML = '';
    const header = document.createElement('div');
    header.className = 'countryRow rankingHeader';
    header.innerHTML = '<span></span><span></span><span class="countryName">Country</span><span class="countryWins">' + i18n.t('country.winsNote').split('=')[0].split(':')[0].trim() + '</span><span class="countryAvg">Score</span>';
    if (list) list.appendChild(header);
    const ownIndex = sorted.findIndex((c) => c.c === S.country);
    const pinOwn = !!(S.country && ownIndex >= 10);
    if (pinOwn) {
      const own = sorted[ownIndex];
      list.appendChild(buildRankRow(own, ownIndex + 1, winsByCountry, { pinned: true }));
    }
    for (let i = 0; i < sorted.length; i++) {
      if (pinOwn && i === ownIndex) continue;
      list.appendChild(buildRankRow(sorted[i], i + 1, winsByCountry));
    }
    if (S.country && ownIndex < 0) {
      const ownRow = buildRankRow({ c: S.country, n: 0, avg: 0 }, null, winsByCountry, { pinned: true });
      list.insertBefore(ownRow, header.nextSibling);
    }
    if (list) list.scrollTop = 0;
  } catch (e) {
    const httpErr = e && /^(HTTP_|RATE_)/.test(String(e.message || ''));
    if (net.isOfflineNow() || !net.hasBackend() || !httpErr) renderRankState(list, i18n.t('load.offlineRanking'), { offline: true });
    else renderRankState(list, 'Could not load ranking.');
  }
}
function openPicker() {
  mode = 'picker';
  ui.showScreen('picker');
  const hudEl = document.querySelector('.hud');
  if (hudEl) hudEl.style.display = 'none';
  const chainEl = document.querySelector('.chainBarWrap');
  if (chainEl) chainEl.style.display = 'none';
  const grid = $('pickerGrid');
  if (!grid) return;
  grid.innerHTML = '';
  // import countries lazily
  import('../engine/countries.js').then((m) => {
    for (const c of m.COUNTRIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'flagBtn';
      btn.setAttribute('aria-label', c.name || c.code);
      btn.style.display = 'flex';
      btn.style.flexDirection = 'column';
      btn.style.alignItems = 'center';
      btn.style.justifyContent = 'center';
      btn.style.gap = '2px';
      btn.style.width = '44px';
      btn.style.height = '44px';
      btn.style.padding = '2px';
      btn.style.boxSizing = 'border-box';
      btn.style.overflow = 'hidden';
      if (S.country === c.code) { btn.style.borderColor = '#f5c518'; btn.style.boxShadow = '0 0 0 2px #f5c518'; }
      const fi = flagImg(c.code);
      if (fi) { fi.width = 28; fi.height = 18; fi.style.maxWidth = '100%'; fi.style.height = 'auto'; btn.appendChild(fi); }
      else btn.textContent = c.code;
      const lbl = document.createElement('span');
      lbl.style.fontSize = '12px';
      lbl.style.color = '#f6efe5';
      lbl.style.fontWeight = '700';
      lbl.textContent = c.code;
      btn.appendChild(lbl);
      btn.addEventListener('click', () => {
        S.country = c.code;
        persist();
        goHome();
      });
      grid.appendChild(btn);
    }
  });
}

const HELMET_COLORS = ['#ffe06a','#ff6b6b','#6bcfff','#7cff6b','#c084fc','#ff9f43','#ffffff','#2d2d2d'];
const SUIT_COLORS = ['#4a74b8','#2e86de','#e4572e','#27ae60','#8e44ad','#d35400','#1a1a1a','#f5f5f5'];
const SKIN_COLORS = ['#f2d6b3','#d4a574','#8d5524','#3b2211'];

function openMinerPicker() {
  const overlay = $('minerPickerOverlay');
  if (!overlay) return;
  overlay.style.display = 'flex';
  const defaults = { skin:'#f2d6b3', suit:'#4a74b8', suitDark:'#24457a', helmet:'#ffe06a', helmetDark:'#e0a800', lamp:'#fff9d6', lampCore:'#ffde5c', hatStyle:'hardhat', pickaxe:'iron', pickaxeStyle:'classic', backpack:false, backpackColor:'#3a2e24' };
  const draft = JSON.parse(JSON.stringify(S.colors || defaults));
  if (!draft.hatStyle) draft.hatStyle = 'hardhat';
  if (!draft.pickaxe) draft.pickaxe = 'iron';
  if (!draft.pickaxeStyle) draft.pickaxeStyle = 'classic';
  if (draft.backpack === undefined) draft.backpack = false;
  if (!draft.backpackColor) draft.backpackColor = '#3a2e24';
  // stage canvas
  const stage = $('minerStage');
  if (stage) stage.innerHTML = '';
  const scvs = document.createElement('canvas');
  scvs.setAttribute('aria-hidden', 'true');
  scvs.width = 280; scvs.height = 180;
  scvs.style.display = 'block'; scvs.style.width = '100%'; scvs.style.height = '180px'; scvs.style.maxHeight = '180px'; scvs.style.margin = '0 auto';
  if (stage) stage.appendChild(scvs);
  const sr = new Renderer(scvs);
  sr.resize = function() {};
  sr.T = 105; sr.cssW = 280; sr.cssH = 180; sr.camY = 0;
  sr.dpr = 1;
  scvs.width = 280; scvs.height = 180;
  scvs.style.width = '100%'; scvs.style.height = '180px';
  sr.ctx.setTransform(1, 0, 0, 1, 0, 0);
  let stageAnim = null;
  function refreshStage() {
    const ctx = scvs.getContext('2d');
    ctx.clearRect(0,0,280,180);
    const g = ctx.createRadialGradient(140, 84, 8, 140, 96, 150);
    g.addColorStop(0, 'rgba(255,220,120,0.26)'); g.addColorStop(0.45, 'rgba(160,100,30,0.10)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = '#1a120e'; ctx.fillRect(0,0,280,180);
    ctx.fillStyle = g; ctx.fillRect(0,0,280,180);
    sr.minerColors = draft;
    sr.drawMiner(0.6, 1.45, draft, performance.now(), { isOpponent:false, opacity:1, digging:false, speedActive:false });
  }
  refreshStage();
  stageAnim = setInterval(refreshStage, 60);
  scvs.addEventListener('click', () => { try { audio.soundPickup && audio.soundPickup(); } catch {} });

  const container = $('minerSwatches');
  container.innerHTML = '';
  container.style.paddingBottom = '4px';
  const mkLabel = (txt) => { const d = document.createElement('div'); d.className = 'mgroupTitle'; d.textContent = txt; return d; };
  const mkRow = (items, selectedFn, onSelect, renderBtn) => {
    const row = document.createElement('div');
    row.className = 'mrow';
    const prev = container.lastElementChild;
    const groupLabel = (prev && prev.classList && prev.classList.contains('mgroupTitle')) ? prev.textContent : '';
    for (const it of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mopt';
      renderBtn(b, it);
      const rawName = it && (it.t || it.name || it.v);
      const name = rawName == null ? '' : String(rawName);
      const full = (/^#/.test(name) && groupLabel) ? (groupLabel + ' ' + name) : name;
      b.setAttribute('aria-label', (full || 'Option') + (selectedFn(it) ? ', selected' : ''));
      b.setAttribute('aria-pressed', selectedFn(it) ? 'true' : 'false');
      if (selectedFn(it)) {
        b.classList.add('selected');
        const tick = document.createElement('span');
        tick.className = 'mcheck';
        tick.textContent = '✓';
        b.appendChild(tick);
      }
      b.addEventListener('click', () => { onSelect(it); refreshStage(); rebuild(); });
      row.appendChild(b);
    }
    return row;
  };
  const MINER_SKINS = [
    { id:'default', name:'Default', tier:0, colors:{ skin:'#f2d6b3', suit:'#4a74b8', suitDark:'#24457a', helmet:'#ffe06a', helmetDark:'#e0a800', lamp:'#fff9d6', lampCore:'#ffde5c', hatStyle:'hardhat', pickaxe:'iron', pickaxeStyle:'classic', backpack:false, backpackColor:'#3a2e24' } },
    { id:'ruby', name:'Ruby', tier:1, colors:{ skin:'#f2d6b3', suit:'#e4572e', suitDark:'#a8321a', helmet:'#ff6b6b', helmetDark:'#c0392b', lamp:'#fff9d6', lampCore:'#ffde5c', hatStyle:'hardhat', pickaxe:'iron', pickaxeStyle:'classic', backpack:true, backpackColor:'#a8321a' } },
    { id:'sapphire', name:'Sapphire', tier:2, colors:{ skin:'#d4a574', suit:'#2e86de', suitDark:'#1b5fa0', helmet:'#6bcfff', helmetDark:'#2980b9', lamp:'#bfe7ff', lampCore:'#00e5ff', hatStyle:'cap', pickaxe:'crystal', pickaxeStyle:'pointed', backpack:true, backpackColor:'#1b5fa0' } },
    { id:'emerald', name:'Emerald', tier:3, colors:{ skin:'#8d5524', suit:'#27ae60', suitDark:'#1e8449', helmet:'#7cff6b', helmetDark:'#27ae60', lamp:'#d6ffe0', lampCore:'#39ff14', hatStyle:'beanie', pickaxe:'emerald', pickaxeStyle:'wide', backpack:true, backpackColor:'#1e8449' } },
    { id:'gold', name:'Gold', tier:4, colors:{ skin:'#f2d6b3', suit:'#f5c518', suitDark:'#d9a800', helmet:'#ffe06a', helmetDark:'#e0a800', lamp:'#fff9d6', lampCore:'#ffde5c', hatStyle:'fullhat', pickaxe:'gold', pickaxeStyle:'axe', backpack:true, backpackColor:'#d9a800' } },
  ];
  const ORE_OUTFITS = [
    { id:'ore_ember', name:'Ember', price:10, colors:{ skin:'#f2d6b3', suit:'#e4572e', suitDark:'#a8321a', helmet:'#ff6b6b', helmetDark:'#c0392b', lamp:'#ffe0c8', lampCore:'#ff8c00', hatStyle:'bandana', pickaxe:'copper', pickaxeStyle:'axe', backpack:true, backpackColor:'#a8321a' } },
    { id:'ore_frost', name:'Frost', price:10, colors:{ skin:'#d4a574', suit:'#6bcfff', suitDark:'#2980b9', helmet:'#bfe7ff', helmetDark:'#00e5ff', lamp:'#ffffff', lampCore:'#bfe7ff', hatStyle:'cap', pickaxe:'crystal', pickaxeStyle:'pointed', backpack:true, backpackColor:'#2980b9' } },
    { id:'ore_forest', name:'Forest', price:15, colors:{ skin:'#8d5524', suit:'#27ae60', suitDark:'#1e8449', helmet:'#7cff6b', helmetDark:'#27ae60', lamp:'#d6ffe0', lampCore:'#39ff14', hatStyle:'beanie', pickaxe:'emerald', pickaxeStyle:'wide', backpack:true, backpackColor:'#1e8449' } },
    { id:'ore_shadow', name:'Shadow', price:15, colors:{ skin:'#3b2211', suit:'#1a1a1a', suitDark:'#000000', helmet:'#c084fc', helmetDark:'#8e44ad', lamp:'#d6d6ff', lampCore:'#9b59b6', hatStyle:'fullhat', pickaxe:'void', pickaxeStyle:'classic', backpack:true, backpackColor:'#000000' } },
  ];
  const ORE_PICKAXES = [
    { id:'ore_pick_neon', name:'Neon', price:8, pickaxe:'neon', pickaxeStyle:'pointed' },
    { id:'ore_pick_void', name:'Void', price:8, pickaxe:'void', pickaxeStyle:'axe' },
    { id:'ore_pick_sunset', name:'Sunset', price:10, pickaxe:'sunset', pickaxeStyle:'wide' },
  ];
  let rebuild = () => {
    container.innerHTML = '';
    const H = (v, svgInner) => ({ v, t: v, _svg: svgInner });
    // Miner skins (locked until tier reached)
    container.appendChild(mkLabel('Miner skins'));
    const skinGrid = document.createElement('div');
    skinGrid.className = 'mrow';
    const sameLook = (cols) => ['skin','suit','suitDark','helmet','helmetDark','lamp','lampCore','hatStyle','pickaxe','pickaxeStyle','backpack','backpackColor'].every((k) => String(draft[k] == null ? '' : draft[k]) === String(cols[k] == null ? '' : cols[k]));
    for (const sk of MINER_SKINS) {
      const locked = (sk.tier || 0) > (S.bestTier || 0);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mopt' + (locked ? ' locked' : '');
      b.setAttribute('aria-label', sk.name + (locked ? ', locked' : '') + ((!locked && sameLook(sk.colors)) ? ', selected' : ''));
      const selected = !locked && sameLook(sk.colors);
      b.setAttribute('aria-pressed', selected ? 'true' : 'false');
      if (selected) b.classList.add('selected');
      const sw = document.createElement('span'); sw.style.width = '22px'; sw.style.height = '22px'; sw.style.borderRadius = '50%'; sw.style.background = sk.colors.helmet || '#f5c518'; sw.style.display = 'inline-block';
      b.appendChild(sw);
      const lbl = document.createElement('span'); lbl.className = 'mname'; lbl.textContent = sk.name; b.appendChild(lbl);
      if (locked) {
        const lock = document.createElement('span'); lock.className = 'mlock'; lock.innerHTML = ui.icon('lock', 10);
        b.appendChild(lock);
      } else if (selected) {
        const tick = document.createElement('span'); tick.className = 'mcheck'; tick.textContent = '✓';
        b.appendChild(tick);
      }
      b.addEventListener('click', () => {
        if (locked) {
          const tiers = CONFIG.tiers || [];
          const tm = (sk.tier > 0 && tiers[sk.tier - 1]) ? tiers[sk.tier - 1].m : 0;
          try { ui.toast('Reach ' + tm + 'm to unlock'); } catch {}
          return;
        }
        Object.assign(draft, JSON.parse(JSON.stringify(sk.colors)));
        refreshStage(); rebuild();
      });
      skinGrid.appendChild(b);
    }
    container.appendChild(skinGrid);
    // Hat style (6+)
    container.appendChild(mkLabel('Hat style'));
    const hatStyles = [
      { v:'hardhat', t:'Hard hat' },
      { v:'beanie', t:'Beanie' },
      { v:'cap', t:'Cap' },
      { v:'bandana', t:'Bandana' },
      { v:'fullhat', t:'Helmet' },
      { v:'visor', t:'Visor' },
    ];
    container.appendChild(mkRow(hatStyles, (it)=>draft.hatStyle===it.v, (it)=>{ draft.hatStyle=it.v; }, (b,it)=>{ const col=draft.helmet||'#ffe06a'; const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.setAttribute('width','30'); svg.setAttribute('height','24'); svg.setAttribute('viewBox','0 0 30 24'); let inner=''; if(it.v==='hardhat'){ inner='<path d="M3 14 Q15 1 27 14 Z" fill="'+col+'"/><rect x="2" y="14" width="26" height="4" rx="2" fill="'+col+'" opacity=".85"/>'; } else if(it.v==='beanie'){ inner='<path d="M5 16 Q15 3 25 16 Z" fill="'+col+'"/><rect x="5" y="14" width="20" height="4" rx="2" fill="'+col+'" opacity=".7"/>'; } else if(it.v==='cap'){ inner='<path d="M6 16 Q15 5 24 16 Z" fill="'+col+'"/><rect x="2" y="16" width="26" height="3" rx="2" fill="'+col+'" opacity=".9"/>'; } else if(it.v==='bandana'){ inner='<path d="M4 15 L15 5 L26 15 Z" fill="'+col+'" opacity=".95"/><rect x="22" y="12" width="5" height="7" rx="2" fill="'+col+'" opacity=".85"/><path d="M24 19 L21 23" stroke="'+col+'" stroke-width="2" stroke-linecap="round" fill="none"/><path d="M26 19 L29 23" stroke="'+col+'" stroke-width="2" stroke-linecap="round" fill="none"/>'; } else if(it.v==='fullhat'){ inner='<path d="M4 18 Q15 2 26 18 Z" fill="'+col+'"/><rect x="3" y="17" width="24" height="5" rx="2" fill="'+col+'" opacity=".8"/><circle cx="15" cy="9" r="2" fill="#fff" opacity=".8"/>'; } else { inner='<path d="M6 16 Q15 6 24 16 Z" fill="'+col+'" opacity=".9"/><rect x="4" y="15" width="22" height="3" rx="2" fill="'+col+'" opacity=".9"/><rect x="6" y="9" width="18" height="2" rx="1" fill="#fff" opacity=".6"/>'; } svg.innerHTML=inner; b.appendChild(svg); const lbl=document.createElement('span'); lbl.textContent=it.t; b.appendChild(lbl); } ));
    // Hat colour
    container.appendChild(mkLabel('Hat colour'));
    const hatCols = ['#ffe06a','#ff6b6b','#6bcfff','#7cff6b','#c084fc','#ff9f43','#ffffff','#2d2d2d'];
    container.appendChild(mkRow(hatCols.map(c=>({v:c})), (it)=>draft.helmet===it.v, (it)=>{ draft.helmet=it.v; draft.helmetDark=it.v; }, (b,it)=>{ const sw=document.createElement('span'); sw.style.width='22px'; sw.style.height='22px'; sw.style.borderRadius='4px'; sw.style.background=it.v; sw.style.display='inline-block'; b.appendChild(sw); } ));
    // Jacket colour
    container.appendChild(mkLabel('Jacket colour'));
    const jacketCols = ['#4a74b8','#2e86de','#e4572e','#27ae60','#8e44ad','#d35400','#1a1a1a','#f5f5f5'];
    const suitDarkMap = {'#4a74b8':'#24457a','#2e86de':'#1b5fa0','#e4572e':'#a8321a','#27ae60':'#1e8449','#8e44ad':'#6c3483','#d35400':'#9c3d00','#1a1a1a':'#000000','#f5f5f5':'#cfcfcf'};
    container.appendChild(mkRow(jacketCols.map(c=>({v:c})), (it)=>draft.suit===it.v, (it)=>{ draft.suit=it.v; draft.suitDark=suitDarkMap[it.v]||it.v; }, (b,it)=>{ const sw=document.createElement('span'); sw.style.width='22px'; sw.style.height='22px'; sw.style.borderRadius='4px'; sw.style.background=it.v; sw.style.display='inline-block'; b.appendChild(sw); } ));
    // Trouser colour
    container.appendChild(mkLabel('Trouser colour'));
    const trouserCols = ['#24457a','#1b5fa0','#a8321a','#1e8449','#6c3483','#9c3d00','#000000','#cfcfcf'];
    container.appendChild(mkRow(trouserCols.map(c=>({v:c})), (it)=>draft.suitDark===it.v, (it)=>{ draft.suitDark=it.v; }, (b,it)=>{ const sw=document.createElement('span'); sw.style.width='22px'; sw.style.height='22px'; sw.style.borderRadius='4px'; sw.style.background=it.v; sw.style.display='inline-block'; b.appendChild(sw); } ));
    // Skin tone
    container.appendChild(mkLabel('Skin tone'));
    const skinCols = ['#f2d6b3','#d4a574','#b8865a','#8d5524','#5a3820','#3b2211'];
    container.appendChild(mkRow(skinCols.map(c=>({v:c})), (it)=>draft.skin===it.v, (it)=>{ draft.skin=it.v; }, (b,it)=>{ const sw=document.createElement('span'); sw.style.width='22px'; sw.style.height='22px'; sw.style.borderRadius='50%'; sw.style.background=it.v; sw.style.display='inline-block'; b.appendChild(sw); } ));
    // Pickaxe shape
    container.appendChild(mkLabel('Pickaxe shape'));
    const pickShapes = [
      { v:'classic', t:'Classic' },
      { v:'wide', t:'Wide' },
      { v:'pointed', t:'Pointed' },
      { v:'axe', t:'Axe' },
    ];
    container.appendChild(mkRow(pickShapes, (it)=>draft.pickaxeStyle===it.v, (it)=>{ draft.pickaxeStyle=it.v; }, (b,it)=>{ const col=(draft.pickaxe==='gold'?'#ffd700':draft.pickaxe==='crystal'?'#bfe7ff':draft.pickaxe==='copper'?'#d4845a':draft.pickaxe==='emerald'?'#5fd38d':'#d8d8d8'); const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.setAttribute('width','26'); svg.setAttribute('height','22'); svg.setAttribute('viewBox','0 0 26 22'); let inner=''; if(it.v==='classic'){ inner='<path d="M13 18 L13 6" stroke="'+col+'" stroke-width="3" stroke-linecap="round"/><path d="M9 6 L17 6 L19 9 L13 11 L7 9 Z" fill="'+col+'"/>'; } else if(it.v==='wide'){ inner='<path d="M13 18 L13 6" stroke="'+col+'" stroke-width="3" stroke-linecap="round"/><path d="M7 6 L19 6 L21 9 L13 12 L5 9 Z" fill="'+col+'"/>'; } else if(it.v==='pointed'){ inner='<path d="M13 18 L13 6" stroke="'+col+'" stroke-width="3" stroke-linecap="round"/><path d="M10 6 L16 6 L18 8 L13 12 L8 8 Z" fill="'+col+'"/>'; } else { inner='<path d="M13 18 L13 6" stroke="'+col+'" stroke-width="3" stroke-linecap="round"/><path d="M10 4 L20 4 L20 10 L10 10 Z" fill="'+col+'"/>'; } svg.innerHTML=inner; b.appendChild(svg); const lbl=document.createElement('span'); lbl.textContent=it.t; b.appendChild(lbl); } ));
    // Pickaxe colour
    container.appendChild(mkLabel('Pickaxe colour'));
    const pickCols = [
      { v:'iron', t:'Iron', col:'#d8d8d8' },
      { v:'gold', t:'Gold', col:'#ffd700' },
      { v:'crystal', t:'Crystal', col:'#bfe7ff' },
      { v:'copper', t:'Copper', col:'#d4845a' },
      { v:'emerald', t:'Emerald', col:'#5fd38d' },
    ];
    container.appendChild(mkRow(pickCols, (it)=>draft.pickaxe===it.v, (it)=>{ draft.pickaxe=it.v; }, (b,it)=>{ const sw=document.createElement('span'); sw.style.width='22px'; sw.style.height='22px'; sw.style.borderRadius='4px'; sw.style.background=it.col; sw.style.display='inline-block'; b.appendChild(sw); const lbl=document.createElement('span'); lbl.textContent=it.t; b.appendChild(lbl); } ));
    // Visor / lamp glow
    container.appendChild(mkLabel('Visor glow'));
    const glows = [
      { v:'warm', t:'Warm', lamp:'#fff9d6', core:'#ffde5c' },
      { v:'white', t:'White', lamp:'#ffffff', core:'#e8f4ff' },
      { v:'cyan', t:'Cyan', lamp:'#bfe7ff', core:'#00e5ff' },
      { v:'pink', t:'Pink', lamp:'#ffd6f0', core:'#ff4fd8' },
      { v:'green', t:'Green', lamp:'#d6ffe0', core:'#39ff14' },
      { v:'orange', t:'Orange', lamp:'#ffe0c8', core:'#ff8c00' },
    ];
    container.appendChild(mkRow(glows, (it)=>draft.lampCore===it.core, (it)=>{ draft.lamp=it.lamp; draft.lampCore=it.core; }, (b,it)=>{ const sw=document.createElement('span'); sw.style.width='22px'; sw.style.height='22px'; sw.style.borderRadius='50%'; sw.style.background=it.core; sw.style.display='inline-block'; sw.style.boxShadow='0 0 8px '+it.core; b.appendChild(sw); const lbl=document.createElement('span'); lbl.textContent=it.t; b.appendChild(lbl); } ));
    // Backpack
    container.appendChild(mkLabel('Backpack'));
    const backs = [
      { v:false, t:'None' },
      { v:true, t:'Pack', col:'#3a2e24' },
    ];
    container.appendChild(mkRow(backs, (it)=>draft.backpack===it.v, (it)=>{ draft.backpack=it.v; if(it.v) draft.backpackColor=draft.backpackColor||'#3a2e24'; }, (b,it)=>{ if(it.v){ const sw=document.createElement('span'); sw.style.width='22px'; sw.style.height='22px'; sw.style.borderRadius='4px'; sw.style.background='#3a2e24'; sw.style.display='inline-block'; b.appendChild(sw);} else { const sp=document.createElement('span'); sp.textContent='—'; sp.style.fontSize='18px'; b.appendChild(sp);} const lbl=document.createElement('span'); lbl.textContent=it.t; b.appendChild(lbl); } ));
    // Backpack colour
    if (draft.backpack) {
      container.appendChild(mkLabel('Backpack colour'));
      const backCols = ['#3a2e24','#4a74b8','#e4572e','#27ae60','#8e44ad'];
      container.appendChild(mkRow(backCols.map(c=>({v:c})), (it)=>draft.backpackColor===it.v, (it)=>{ draft.backpackColor=it.v; }, (b,it)=>{ const sw=document.createElement('span'); sw.style.width='22px'; sw.style.height='22px'; sw.style.borderRadius='4px'; sw.style.background=it.v; sw.style.display='inline-block'; b.appendChild(sw); } ));
    }
    // Ore items
    container.appendChild(mkLabel('Ore items (costs coins)'));
    const oreLabel = $('minerOre');
    if (oreLabel) oreLabel.textContent = 'Coins: ' + economy.getCoins(S);
    const oreGrid = document.createElement('div');
    oreGrid.className = 'mrow';
    for (const sk of ORE_OUTFITS) {
      const owned = (S.unlocks || []).includes(sk.id);
      const price = Math.max(0, Number(sk.price) || 0);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mopt' + (!owned ? ' locked' : '');
      const selected = sameLook(sk.colors || {});
      if (selected) b.classList.add('selected');
      const sw = document.createElement('span'); sw.style.width = '22px'; sw.style.height = '22px'; sw.style.borderRadius = '50%'; sw.style.background = sk.colors.helmet || '#f5c518'; sw.style.display = 'inline-block';
      b.appendChild(sw);
      const lbl = document.createElement('span'); lbl.className = 'mname'; lbl.textContent = sk.name; b.appendChild(lbl);
      if (!owned) {
        if (price > 0) { const pr = document.createElement('span'); pr.className = 'mprice'; pr.textContent = price + ' coins'; b.appendChild(pr); }
        const lock = document.createElement('span'); lock.className = 'mlock'; lock.innerHTML = ui.icon('lock', 10);
        b.appendChild(lock);
      } else if (selected) {
        const tick = document.createElement('span'); tick.className = 'mcheck'; tick.textContent = '✓';
        b.appendChild(tick);
      }
      b.addEventListener('click', () => {
        if (!(S.unlocks || []).includes(sk.id)) {
          if (economy.getCoins(S) < price) { try { ui.toast('Need ' + price + ' coins'); } catch {} ; return; }
          economy.spendCoins(S, price, 'outfit');
          if (!S.unlocks) S.unlocks = [];
          S.unlocks.push(sk.id);
          persist();
        }
        Object.assign(draft, JSON.parse(JSON.stringify(sk.colors)));
        refreshStage(); rebuild();
      });
      oreGrid.appendChild(b);
    }
    for (const pk of ORE_PICKAXES) {
      const owned = (S.unlocks || []).includes(pk.id);
      const price = Math.max(0, Number(pk.price) || 0);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mopt' + (!owned ? ' locked' : '');
      const selected = draft.pickaxe === pk.pickaxe && draft.pickaxeStyle === pk.pickaxeStyle;
      if (selected) b.classList.add('selected');
      const sw = document.createElement('span'); sw.style.width = '22px'; sw.style.height = '22px'; sw.style.borderRadius = '4px'; sw.style.background = pk.pickaxe === 'neon' ? '#39ff14' : pk.pickaxe === 'void' ? '#9b59b6' : '#ff8c00'; sw.style.display = 'inline-block';
      b.appendChild(sw);
      const lbl = document.createElement('span'); lbl.className = 'mname'; lbl.textContent = pk.name; b.appendChild(lbl);
      if (!owned) {
        if (price > 0) { const pr = document.createElement('span'); pr.className = 'mprice'; pr.textContent = price + ' coins'; b.appendChild(pr); }
        const lock = document.createElement('span'); lock.className = 'mlock'; lock.innerHTML = ui.icon('lock', 10);
        b.appendChild(lock);
      } else if (selected) {
        const tick = document.createElement('span'); tick.className = 'mcheck'; tick.textContent = '✓';
        b.appendChild(tick);
      }
      b.addEventListener('click', () => {
        if (!(S.unlocks || []).includes(pk.id)) {
          if (economy.getCoins(S) < price) { try { ui.toast('Need ' + price + ' coins'); } catch {} ; return; }
          economy.spendCoins(S, price, 'outfit');
          if (!S.unlocks) S.unlocks = [];
          S.unlocks.push(pk.id);
          persist();
        }
        draft.pickaxe = pk.pickaxe;
        draft.pickaxeStyle = pk.pickaxeStyle;
        refreshStage(); rebuild();
      });
      oreGrid.appendChild(b);
    }
    container.appendChild(oreGrid);
    // presets
    container.appendChild(mkLabel('Presets'));
    const presetRow = document.createElement('div');
    presetRow.style.display = 'flex'; presetRow.style.gap = '6px'; presetRow.style.flexWrap = 'nowrap'; presetRow.style.overflowX = 'auto'; presetRow.style.padding = '2px 2px 6px';
    const presets = [
      { name: 'Default', colors: { skin:'#f2d6b3', suit:'#4a74b8', suitDark:'#24457a', helmet:'#ffe06a', helmetDark:'#e0a800', lamp:'#fff9d6', lampCore:'#ffde5c', hatStyle:'hardhat', pickaxe:'iron', pickaxeStyle:'classic', backpack:false, backpackColor:'#3a2e24' } },
      { name: 'Red', colors: { skin:'#f2d6b3', suit:'#e4572e', suitDark:'#a8321a', helmet:'#ff6b6b', helmetDark:'#c0392b', lamp:'#fff9d6', lampCore:'#ffde5c', hatStyle:'hardhat', pickaxe:'iron', pickaxeStyle:'classic', backpack:true, backpackColor:'#a8321a' } },
    ];
    for (const prs of presets) {
      const b = document.createElement('button'); b.className = 'btn'; b.textContent = prs.name; b.style.fontSize = '12px'; b.style.padding = '6px 10px'; b.style.minHeight = '44px';
      b.addEventListener('click', () => { Object.assign(draft, prs.colors); refreshStage(); rebuild(); });
      presetRow.appendChild(b);
    }
    container.appendChild(presetRow);
    // Looks: cosmetic items (kit style, grouped by kind)
    container.appendChild(mkLabel('Looks'));
    const kindOrder = ['suit','helmet','lamp','pickaxe','backpack'];
    for (const kind of kindOrder) {
      container.appendChild(mkLabel(kind.charAt(0).toUpperCase() + kind.slice(1) + 's'));
      const grid = document.createElement('div');
      grid.className = 'mrow';
      grid.style.flexWrap = 'wrap';
      for (const it of cosmetics.COSMETICS.filter((c) => c.kind === kind)) {
        const unlocked = cosmetics.unlockMet(S, it);
        const owned = cosmetics.isOwned(S, it);
        const equipped = !!(S.cosmetics && S.cosmetics.equipped && S.cosmetics.equipped[kind] === it.id);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mopt' + (!unlocked ? ' locked' : '');
        if (equipped) b.classList.add('selected');
        const sw = document.createElement('span'); sw.style.width = '22px'; sw.style.height = '22px'; sw.style.borderRadius = '50%'; sw.style.display = 'inline-block';
        const col = (it.colors && (it.colors.helmet || it.colors.suit || it.colors.lampCore || it.colors.backpackColor)) || '#f5c518';
        sw.style.background = col;
        b.appendChild(sw);
        const lbl = document.createElement('span'); lbl.className = 'mname'; lbl.textContent = it.name; b.appendChild(lbl);
        const priceTxt = it.price > 0 ? (it.price + ' ' + (it.currency === 'crystals' ? 'crystals' : 'coins')) : 'free';
        if (!unlocked) {
          const rule = document.createElement('span'); rule.className = 'mprice'; rule.textContent = it.unlockRule; b.appendChild(rule);
        } else if (!owned) {
          const pr = document.createElement('span'); pr.className = 'mprice'; pr.textContent = priceTxt; b.appendChild(pr);
        } else if (equipped) {
          const tick = document.createElement('span'); tick.className = 'mcheck'; tick.textContent = '✓'; b.appendChild(tick);
        }
        b.addEventListener('click', () => {
          if (!unlocked) { try { ui.toast(it.unlockRule); } catch {} ; return; }
          if (!owned) {
            const r = cosmetics.buyCosmetic(S, it.id);
            if (!r.ok) { try { ui.toast('Need ' + priceTxt); } catch {} ; return; }
            persist();
          }
          cosmetics.equipCosmetic(S, it.id);
          persist();
          try { ui.toast('Equipped ' + it.name + ' (replaces custom colours)'); } catch {}
          refreshStage(); rebuild();
        });
        grid.appendChild(b);
      }
      container.appendChild(grid);
    }
  };
  rebuild();
  refreshStage();

  const title = $('minerPickerTitle');
  if (title) title.textContent = i18n.t('miner.title');
  const cancelBtn = $('minerPickerCancel');
  if (cancelBtn) { cancelBtn.textContent = i18n.t('miner.cancel'); cancelBtn.onclick = () => { if (stageAnim) clearInterval(stageAnim); overlay.style.display = 'none'; }; }
  const saveBtn = $('minerPickerSave');
  if (saveBtn) { saveBtn.textContent = i18n.t('miner.save'); saveBtn.onclick = () => {
    S.colors = draft;
    persist();
    if (renderer) renderer.minerColors = S.colors;
    if (game && game.multiplayer && mpRoomId) {
      try { net.mpUpdate({ roomId: (game && game.roomId) || mpRoomId, pid: MP_PID, score: game.state.score, depth: game.state.depth * CONFIG.metersPerRow, chain: game.state.chain.len, energy: game.state.energy, alive: !game.state.over, row: game.state.row, col: game.state.col, items: JSON.stringify({ bombs: game.state.bombs || 0, shield: game.state.shield || 0, doubler: game.state.doublerCharges || 0, colors: S.colors }) }).catch(() => {}); } catch {}
      try { boardsync.emit({ type: 'look', pid: MP_PID, colors: S.colors }); } catch {}
    }
    if (stageAnim) clearInterval(stageAnim);
    overlay.style.display = 'none';
    try { refreshHome(); } catch {}
  }; }
}

function handlePlay() {
  if (mode !== 'home') return;
  if (!S.tutorialDone) {
    startTutorial(false);
    return;
  }
  if (S.run && !S.run.practice && resumeSavedRun()) return;
  startRun(false);
}

function handlePractice() {
  if (!S.tutorialDone) {
    startTutorial(true);
    return;
  }
  if (S.run && S.run.practice && resumeSavedRun()) return;
  startRun(true);
}

function handleChase() {
  if (mode !== 'home') return;
  if (!S.tutorialDone) {
    startTutorial(true);
    return;
  }
  startChaseRun();
}

function handleAgain() {
  if (game && game.weekly) {
    startWeeklyRun();
    return;
  }
  if (game && game.chase) {
    startChaseRun();
    return;
  }
  if (game && game.practice) {
    startRun(true);
    return;
  }
  startRun(false);
}

function handleSaveCard() {
  if (!game) return;
  const score = game.state.score || 0;
  const depth = (game.state.depth || 0) * CONFIG.metersPerRow;
  const ti = (game && Number.isFinite(game.maxTierThisRun)) ? game.maxTierThisRun : ((S.bestTier || 0) - 1);
  const tiers = CONFIG.tiers || [];
  const tierName = (ti >= 0 && tiers[ti]) ? tiers[ti].name : 'None';
  const next = tiers[ti + 1];
  const beat = next ? ('Beat it: reach ' + next.m + 'm') : 'You reached the bottom.';
  const flag = S.country || '';
  const w = 720, h = 960;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  // background
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#1a120e'); g.addColorStop(1, '#0b0806');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // accent bar
  ctx.fillStyle = '#f5c518'; ctx.fillRect(0, 0, w, 8);
  // title
  ctx.fillStyle = '#f6efe5'; ctx.font = 'bold 72px system-ui,sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('VEIN', w / 2, 140);
  ctx.font = '600 28px system-ui,sans-serif'; ctx.fillStyle = '#b9a68f';
  ctx.fillText('The Daily Mine', w / 2, 180);
  // score
  ctx.fillStyle = '#ffe07a'; ctx.font = 'bold 120px system-ui,sans-serif';
  ctx.fillText(String(score), w / 2, 360);
  ctx.font = '600 24px system-ui,sans-serif'; ctx.fillStyle = '#b9a68f';
  ctx.fillText('SCORE', w / 2, 400);
  // depth + tier
  ctx.fillStyle = '#f6efe5'; ctx.font = 'bold 48px system-ui,sans-serif';
  ctx.fillText(depth + ' m', w / 2, 500);
  ctx.font = '600 24px system-ui,sans-serif'; ctx.fillStyle = '#b9a68f';
  ctx.fillText('DEPTH', w / 2, 535);
  ctx.fillStyle = '#f6efe5'; ctx.font = 'bold 40px system-ui,sans-serif';
  ctx.fillText('Tier: ' + tierName, w / 2, 620);
  // beat it
  ctx.fillStyle = '#f5c518'; ctx.font = 'bold 32px system-ui,sans-serif';
  ctx.fillText(beat, w / 2, 720);
  // flag
  if (flag) {
    ctx.font = '600 28px system-ui,sans-serif'; ctx.fillStyle = '#b9a68f';
    ctx.fillText(flag, w / 2, 820);
  }
  // footer
  ctx.font = '500 20px system-ui,sans-serif'; ctx.fillStyle = '#6a5645';
  ctx.fillText('vein.chloeprince40.workers.dev', w / 2, 920);
  const url = c.toDataURL('image/png');
  // try share
  try {
    if (navigator.share && navigator.canShare) {
      c.toBlob(async (blob) => {
        try {
          const file = new File([blob], 'vein-result.png', { type: 'image/png' });
          if (navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'VEIN result' });
          else downloadUrl(url);
        } catch { downloadUrl(url); }
      });
      return;
    }
  } catch {}
  downloadUrl(url);
}

function downloadUrl(url) {
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vein-result.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function handleShareCard() {
  if (!game) return;
  const score = game.state.score || 0;
  const depth = (game.state.depth || 0) * CONFIG.metersPerRow;
  const level = economy.getLevelInfo(S).level;
  const mode = game.weekly ? 'Weekly' : (game.chase ? 'Chase' : 'Run');
  const name = S.name || '';
  try { shareCard.shareCardResult({ mode, depth, score, level, name }); } catch {}
  analytics.track('share_card');
}

function handleBeatRun() {
  if (!game || game.practice || game.chase) return;
  const score = game.state.score || 0;
  const date = game.date || todayUtc();
  const link = beatrun.buildBeatLink({ origin: location.origin, score, date });
  analytics.track('beat_run_share');
  try {
    if (navigator.share) { navigator.share({ url: link, text: 'Beat my run: ' + score }); return; }
  } catch {}
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(link); ui.toast('Link copied'); return; }
  } catch {}
  try { ui.toast(link); } catch {}
}

function handleShare() {
  if (!game || game.practice) return;
  analytics.track('share_click');
  const date = game.date;
  const day = S.days[date];
  const best = day
    ? day.attempts.reduce((a, b) => (b.score > a.score ? b : a), day.attempts[0])
    : null;
  const moves = best ? best.moves : encodeMoves(game.moves);
  let st;
  try {
    st = simulate(dailySeed(date, game.salt), moves);
  } catch {
    st = game.state;
  }
  const text = share.buildShareText({
    dayNumber: dayNumber(date),
    flag: S.country ? flagFor(S.country) : '',
    score: best ? best.score : game.state.score,
    meters: (best ? best.depth : game.state.depth) || 0,
    chains: st.chains || game.state.chains,
    longest: best ? best.longest : game.state.longest,
    origin: location.origin,
    chainLabel: i18n.t('share.chain'),
  });
  share.shareText(text).then((r) => {
    analytics.track('share_result', { result: r });
    if (r === 'copied') ui.toast(i18n.t('share.copied'));
    else if (r === 'shared') ui.toast(i18n.t('share.shared'));
    else if (r === 'failed') ui.toast(i18n.t('share.failed'));
  });
}

function resumeSavedRun() {
  if (!resumeRunIfAny() || !S.run) return false;
  // reconstruct game
  const practice = !!S.run.practice;
  const date = practice ? null : S.run.date;
  const salt = practice ? 0 : S.run.salt || (S.days[S.run.date] ? S.days[S.run.date].salt : dailySalt(S.run.date));
  const seed = (S.run && S.run.seed) ? S.run.seed : (practice ? 'vein1|practice|0' : dailySeed(date, salt));
  if (practice && !(S.run && S.run.seed)) {
    S.run = null;
    persist();
    return false;
  } else {
    game = {
      state: createState(seed),
      practice: practice,
      date: practice ? null : date,
      salt: practice ? 0 : salt,
      moves: [],
      prevTunnel: null,
      tutorial: false,
      started: true,
      attemptConsumed: false,
      maxTierThisRun: -1,
      goal: null,
      beatTarget: null,
      beatRun: false,
      darkTriggerDepth: darkmode.darkTriggerDepth(seed),
      darkNextDepthM: darkmode.darkTriggerDepth(seed),
      darkDurationMs: darkmode.darkDurationMs(seed),
      darkTriggered: false,
      darkUntil: 0,
      lightUntil: 0,
    };
    // replay moves
    try {
      const moves = decodeMoves(S.run.moves);
      const pulls = Array.isArray(S.run.magnetPulls) ? S.run.magnetPulls.slice().sort((a,b)=>(a.i||0)-(b.i||0)) : [];
      let pi = 0;
      for (let mi = 0; mi < moves.length; mi++) {
        if (game.state.over) break;
        while (pi < pulls.length && (pulls[pi].i || 0) <= mi) { magnetPull(game.state, pulls[pi].r, pulls[pi].c); pi++; }
        step(game.state, moves[mi]);
        game.moves.push(moves[mi]);
      }
      while (pi < pulls.length) { magnetPull(game.state, pulls[pi].r, pulls[pi].c); pi++; }
      game.magnetPulls = pulls;
    } catch {}
    game.attemptConsumed = game.moves.length > 0;
    game.beatTarget = (S.run && Number.isFinite(S.run.beatTarget)) ? S.run.beatTarget : null;
    game.beatRun = game.beatTarget != null;
    if (game.beatRun) game.practice = true;
    if (game.chase) game.goal = null;
    else if (game.beatRun || !practice) game.goal = goals.pickGoal(seed);
    else game.goal = null;
    if (!game.state.over && !(game.darkUntil > 0) && (game.state.depth * CONFIG.metersPerRow) >= (game.darkNextDepthM == null ? (game.darkTriggerDepth || 0) : game.darkNextDepthM)) {
      game.darkUntil = performance.now() + darkmode.darkDurationMs(game.state.seed, game.state.depth * CONFIG.metersPerRow, game.moves.length);
    }
    mode = 'play';
    ui.showScreen('play');
    const hudElR = document.querySelector('.hud');
    if (hudElR) hudElR.style.display = '';
    const chainElR = document.querySelector('.chainBarWrap');
    if (chainElR) chainElR.style.display = '';
    const lrbR = $('legendRunBtn');
    if (lrbR) lrbR.style.display = 'none';
    renderer.setGame(game);
    renderer.playerVisual.row = game.state.row;
    renderer.playerVisual.col = game.state.col;
    renderer.playerVisual.t = 1;
    ui.setHud({
      score: game.state.score,
      energy: game.state.energy,
      maxEnergy: CONFIG.energyMax,
      flag: S.country || '',
      rank: null,
      chainLen: game.state.chain.len,
      chainColor: game.state.chain.color,
      depth: game.state.depth * CONFIG.metersPerRow,
    });
    if (!S.dailyGoal || S.dailyGoal.date !== todayUtc()) S.dailyGoal = { items: 0, date: todayUtc() };
    if (game && game.goal) { ui.setGoalLine(goals.goalLabel(game.goal), (game.goal.progress || 0) / Math.max(1, game.goal.target || 1)); }
    else { ui.setGoalLine('', 0); }
    const day = S.days[date];
    ui.setAttemptDots(day ? day.attempts.length : 0);
    if (game.state.over) {
      onRunEnd();
    } else {
      startLoop();
    }
  }
  return true;
}

function boot() {
  let qpLang = null;
  try {
    const qp = new URLSearchParams(location.search);
    qpLang = qp.get('lang');
    // Local kit preview (development only): /?kit=1 shows every VEIN 2.0 component.
    if (qp.get('kit') === '1') {
      const kp = document.getElementById('kitPreview');
      if (kp) {
        kp.hidden = false;
        kp.innerHTML = components.previewShowcase();
      }
    }
  } catch {}
  i18n.init(S.lang || qpLang || i18n.detectLang());
  S.lang = i18n.getLang();
  i18n.apply(document);
  analytics.init(S.pid);
  profileSync.init(S.pid);
  analytics.track('app_open', { lang: i18n.getLang() });
  setupMpVisibility(false);

  // Service worker setup is deferred until the config handshake knows the
  // network is reachable, so an offline open never tries to fetch sw.js.
  let swSetupDone = false;
  const setupSw = () => {
    if (swSetupDone || !('serviceWorker' in navigator) || !net.hasBackend()) return;
    swSetupDone = true;
    try {
      // Hotfix: the service worker made reloads fail in production, so remove it.
      // Offline queueing and saved runs still work without it.
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
      if (globalThis.caches && caches.keys) caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
      return;
      const sw = navigator.serviceWorker;
      sw.register('/sw.js', { updateViaCache: 'none' }).then((reg) => {
        const check = () => {
          if (document.visibilityState !== 'visible' || !net.hasBackend() || net.isOfflineNow()) return;
          try { reg.update().catch(() => {}); } catch {}
        };
        try { if (net.hasBackend() && !net.isOfflineNow()) reg.update().catch(() => {}); } catch {}
        document.addEventListener('visibilitychange', check);
        window.addEventListener('online', check);
      }).catch(() => {});
    } catch {}
  };
  // Config / rule-version handshake: never let a stale cached client lose a run silently.
  (async () => {
    const tryConfig = async () => {
      const cfg = await net.fetchConfig();
      if (!cfg) return false;
      if (Number(cfg.ruleVersion) !== CONFIG.ruleVersion) {
        triggerUpdateRequired(true);
        return true;
      }
      setupMpVisibility(net.mpEnabled());
      return true;
    };
    if (await tryConfig()) {
      setupSw();
    } else {
      setTimeout(async () => { if (await tryConfig()) setupSw(); }, 3000);
    }
    // Restore profile from server (higher values win).
    (async () => {
      try {
        const res = await net.fetchProfile(S.pid);
        if (res && res.profile) {
          S = store.mergeProfile(S, res);
          store.save(S);
        }
      } catch {}
    })();
  })();
  // country auto-detect: prefer server IP country, fallback to locale, then picker
  if (!S.country) {
    (async () => {
      let detected = null;
      if (!net.isOfflineNow()) {
        try {
          const res = await fetch('/api/country', { cache: 'no-store' });
          if (res.ok) {
            const d = await res.json();
            if (d && d.country && /^[A-Z]{2}$/.test(d.country)) detected = d.country;
          }
        } catch {}
      }
      if (!detected) {
        try {
          const loc = Intl.DateTimeFormat().resolvedOptions().locale || '';
          const region = loc.split('-').pop();
          if (region && region.length === 2) {
            const m = await import('../engine/countries.js');
            if (m.COUNTRY_CODES.has(region.toUpperCase())) detected = region.toUpperCase();
          }
        } catch {}
      }
      if (detected) {
        S.country = detected;
        persist();
        refreshHome();
      } else if (!S.country) {
        // ask on first launch
        setTimeout(openPicker, 200);
      }
    })();
  }

  try { document.querySelectorAll('canvas').forEach((c) => c.setAttribute('aria-hidden', 'true')); } catch {}
  const canvas = $('canvas');
  renderer = new Renderer(canvas);
  try { renderer.minerColors = S.colors; } catch {}

  initInput(canvas, {
    left: () => { moveQueue.push(0); },
    right: () => { moveQueue.push(1); },
    down: () => { moveQueue.push(2); },
  });
  // first pointerdown: audio
  const unlock = () => {
    ensureAudio();
    const c = audio.getCtx();
    if (c && c.state !== 'running') { try { c.resume(); } catch {} }
    window.removeEventListener('pointerdown', unlock);
  };
  // keep audio alive on every tap while playing
  canvas.addEventListener('pointerdown', () => {
    if (mode !== 'play') return;
    try { ensureAudio(); const c = audio.getCtx(); if (c && c.state !== 'running' && c.state !== 'closed') c.resume(); } catch {}
  }, { passive: true });
  window.addEventListener('pointerdown', unlock, { once: true });

  const handleVisibilityChange = () => {
    try {
      if (document.hidden) {
        pauseGame();
        audio.suspendAudio();
      } else {
        audio.resumeAudio();
        if (game && game.paused) {
          const po = $('pauseOverlay');
          if (po) po.classList.add('active');
        }
      }
    } catch {}
  };
  try { document.addEventListener('visibilitychange', handleVisibilityChange); } catch {}
  try { window.addEventListener('pagehide', () => { try { p2p.sendBye(); } catch {}; try { if (mpRoomId) net.mpLeave({ roomId: mpRoomId, pid: MP_PID, role: mpRole }); } catch {}; pauseGame(); audio.suspendAudio(); }); } catch {}
  try {
    window.addEventListener('blur', () => {
      if (mode === 'play' && game && !(game.state && game.state.over)) {
        pauseGame();
      }
    });
  } catch {}

  // wire buttons
  const playBtn = $('playBtn');
  if (playBtn) playBtn.addEventListener('click', handlePlay);
  const chaseBtn = $('chaseBtn');
  if (chaseBtn) chaseBtn.addEventListener('click', handleChase);
  const mpBtn = $('mpBtn');
  if (mpBtn) { mpBtn.addEventListener('click', handleMultiplayer); }
  const mpJoinCodeBtn = $('mpJoinCodeBtn');
  if (mpJoinCodeBtn) {
    mpJoinCodeBtn.addEventListener('click', () => {
      const overlay = $('joinCodeOverlay');
      if (overlay) {
        overlay.classList.add('active');
        const input = $('joinCodeInput');
        if (input) { input.value = ''; setTimeout(() => input.focus(), 50); }
        const m = $('joinCodeMsg');
        if (m) m.textContent = '';
        const submitBtn = $('joinCodeSubmit');
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = i18n.t('mp.join'); }
      }
    });
  }
  const joinCodeSubmit = $('joinCodeSubmit');
  if (joinCodeSubmit) {
    joinCodeSubmit.addEventListener('click', () => {
      const input = $('joinCodeInput');
      handleJoinWithCode(input ? input.value : '');
    });
  }
  const joinCodeInput = $('joinCodeInput');
  if (joinCodeInput) {
    joinCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const input = $('joinCodeInput');
        handleJoinWithCode(input ? input.value : '');
      }
    });
  }
  const joinCodeCancel = $('joinCodeCancel');
  if (joinCodeCancel) {
    joinCodeCancel.addEventListener('click', () => {
      const overlay = $('joinCodeOverlay');
      if (overlay) overlay.classList.remove('active');
      goHome();
    });
  }
  const joinCodeOverlay = $('joinCodeOverlay');
  if (joinCodeOverlay) {
    joinCodeOverlay.addEventListener('click', (e) => {
      if (e.target === joinCodeOverlay) {
        joinCodeOverlay.classList.remove('active');
        goHome();
      }
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (mode === 'collection' && collectionSelected) {
        e.preventDefault();
        collectionSelected = null;
        renderCollection();
        return;
      }
      const overlay = $('joinCodeOverlay');
      if (overlay && overlay.classList.contains('active')) {
        e.preventDefault();
        overlay.classList.remove('active');
        goHome();
        return;
      }
      if (mpWaitingShown) {
        e.preventDefault();
        cancelMp();
        goHome();
      }
    }
  });
  const mpCancelBtn = $('mpCancelBtn');
  if (mpCancelBtn) { mpCancelBtn.addEventListener('click', () => { cancelMp(); goHome(); }); }
  const mpTryAgainBtn = $('mpTryAgainBtn');
  if (mpTryAgainBtn) { mpTryAgainBtn.addEventListener('click', () => { cancelMp(); const overlay = $('joinCodeOverlay'); if (overlay) overlay.classList.add('active'); }); }
  const mpAgainBtn = $('mpAgainBtn');
  if (mpAgainBtn) { mpAgainBtn.addEventListener('click', handleMultiplayer); }
  try { setupMpVisibility(net.mpEnabled()); } catch {}
  try {
    p2p.onRemoteLeave(() => {
      try { cancelMp(); } catch {}
      try { ui.toast('Other player left'); } catch {}
      try { goHome(); } catch {}
    });
  } catch {}
  const resumeBtn = $('resumeBtn');
  if (resumeBtn) {
    resumeBtn.addEventListener('click', () => { resumeGame(); });
  }
  const pauseHomeBtn = $('pauseHomeBtn');
  if (pauseHomeBtn) {
    pauseHomeBtn.addEventListener('click', () => { homeFromPause(); });
  }
  const pauseBtn = $('pauseBtn');
  if (pauseBtn) {
    pauseBtn.innerHTML = ui.icon('pause', 16);
    pauseBtn.addEventListener('click', () => { try { pauseGame(); } catch {} });
  }
  const expPauseBtn = $('expPauseBtn'); if (expPauseBtn) expPauseBtn.innerHTML = ui.icon('pause', 22);
  const expLeft = $('expLeft'); if (expLeft) expLeft.innerHTML = ui.icon('arrowLeft', 22);
  const expDown = $('expDown'); if (expDown) expDown.innerHTML = ui.icon('arrowDown', 22);
  const expRight = $('expRight'); if (expRight) expRight.innerHTML = ui.icon('arrowRight', 22);
  const soundBtn = $('soundBtn');
  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      S.mute = !S.mute;
      audio.setMuted(S.mute);
      try { audio.resumeAudio(); } catch {}
      soundBtn.innerHTML = S.mute ? ui.icon('soundOff', 16) : ui.icon('sound', 16);
      applyButtonLabels();
      persist();
    });
    soundBtn.innerHTML = S.mute ? ui.icon('soundOff', 16) : ui.icon('sound', 16);
  }
  const bombBtn = $('bombBtn');
  if (bombBtn) {
    bombBtn.addEventListener('click', () => { useBombNow(); });
  }
  const vibeBtn = $('vibeBtn');
  if (vibeBtn) {
    vibeBtn.addEventListener('click', () => {
      S.vibe = !(S.vibe !== false);
      vibeBtn.innerHTML = (S.vibe !== false) ? ui.icon('vibe', 16) : ui.icon('vibeOff', 16);
      applyButtonLabels();
      persist();
    });
    vibeBtn.innerHTML = (S.vibe !== false) ? ui.icon('vibe', 16) : ui.icon('vibeOff', 16);
  }
  audio.setMuted(S.mute);

  const bindClick = (id, fn) => {
    const el = $(id);
    if (el) el.addEventListener('click', fn);
  };
  bindClick('practiceBtn', handleExpedition);
  bindClick('startExpeditionBtn', handleExpedition);
  bindClick('missionsCardBtn', () => openMissions(false));
  bindClick('dailyRewardCardBtn', () => openMissions(true));
  // Settings opened from the home header icon
  const settingsBtn = $('settingsBtn');
  if (settingsBtn) {
    settingsBtn.innerHTML = ui.icon('settings', 22);
    settingsBtn.addEventListener('click', openSettings);
  }
  bindClick('settingsCloseBtn', closeSettings);
  const settingsModal = $('settingsModal');
  if (settingsModal) settingsModal.addEventListener('click', (e) => { if (e.target === settingsModal) closeSettings(); });
  bindClick('settingsSoundBtn', () => {
    S.mute = !S.mute; audio.setMuted(S.mute);
    const sb = $('soundBtn'); if (sb) sb.innerHTML = S.mute ? ui.icon('soundOff', 16) : ui.icon('sound', 16);
    applyButtonLabels(); updateSettingsLabels(); persist();
  });
  bindClick('settingsVibeBtn', () => {
    S.vibe = !(S.vibe !== false);
    const vb = $('vibeBtn'); if (vb) vb.innerHTML = (S.vibe !== false) ? ui.icon('vibe', 16) : ui.icon('vibeOff', 16);
    applyButtonLabels(); updateSettingsLabels(); persist();
  });
  bindClick('settingsLangBtn', () => { switchLanguage(); updateSettingsLabels(); });
  bindClick('settingsMinerBtn', () => { closeSettings(); openMinerPicker(); });
  bindClick('settingsRankBtn', () => { closeSettings(); hideBottomNav(); openCountry(); });
  bindClick('settingsHowBtn', () => { closeSettings(); hideBottomNav(); ui.showScreen('howto'); });
  bindClick('settingsLegendBtn', () => { closeSettings(); showLegend(); });
  const setSettingsIcon = (id, iconName) => { const el = $(id); if (!el) return; const s = el.querySelector('.settingsRowIcon'); if (s) s.innerHTML = ui.icon(iconName, 20); };
  setSettingsIcon('settingsSoundBtn', 'sound');
  setSettingsIcon('settingsVibeBtn', 'vibe');
  setSettingsIcon('settingsLangBtn', 'globe');
  setSettingsIcon('settingsMinerBtn', 'pickaxe');
  setSettingsIcon('settingsRankBtn', 'globe');
  setSettingsIcon('settingsHowBtn', 'home');
  setSettingsIcon('settingsLegendBtn', 'globe');
  const privacyIcon = document.querySelector('#settingsModal a.settingsRow .settingsRowIcon');
  if (privacyIcon) privacyIcon.innerHTML = ui.icon('flag', 20);
  // Bottom navigation and Daily Missions screen (delegated clicks survive re-renders)
  const bottomNavEl = $('bottomNav');
  if (bottomNavEl) {
    bottomNavEl.addEventListener('click', (e) => {
      const b = e.target && e.target.closest ? e.target.closest('[data-nav]') : null;
      if (!b) return;
      const dest = b.getAttribute('data-nav');
      if (dest === 'workshop') { if (mode !== 'workshop') openWorkshop(); return; }
      if (dest === 'collection') { if (mode !== 'collection') openCollection(); return; }
      if (dest === 'competition') { if (mode !== 'competition') openCompetition(); return; }
      if (dest === 'home' && mode !== 'home') goHome();
      else if (dest === 'home') { const h = $('home'); if (h) h.scrollTop = 0; }
    });
  }
  const missionsEl = $('missions');
  if (missionsEl) missionsEl.addEventListener('click', handleMissionsClick);
  const workshopEl = $('workshop');
  if (workshopEl) workshopEl.addEventListener('click', handleWorkshopClick);
  const collectionEl = $('collection');
  if (collectionEl) collectionEl.addEventListener('click', handleCollectionClick);
  const competitionEl = $('competition');
  if (competitionEl) competitionEl.addEventListener('click', handleCompetitionClick);
  bindClick('homeWorkshopBtn', openWorkshop);
  bindClick('homeCollectionBtn', openCollection);
  bindClick('homeLevelBadge', openProfile);
  bindClick('homeAchievementsBtn', () => openAchievements('home'));
  const profileEl = $('profile');
  if (profileEl) profileEl.addEventListener('click', handleProfileClick);
  const achievementsEl = $('achievements');
  if (achievementsEl) achievementsEl.addEventListener('click', handleAchievementsClick);
  bindClick('expPauseBtn', () => { try { pauseGame(); } catch {} });
  bindClick('expLeft', () => { applyMove(0); });
  bindClick('expDown', () => { applyMove(2); });
  bindClick('expRight', () => { applyMove(1); });
  bindClick('expBombBtn', useBombNow);
  bindClick('pauseRestartBtn', restartExpeditionLevel);
  bindClick('pauseSettingsBtn', () => { const s = $('pauseSettings'); if (s) s.classList.toggle('open'); });
  bindClick('pauseSoundToggle', () => {
    S.mute = !S.mute; audio.setMuted(S.mute);
    const sb = $('soundBtn'); if (sb) sb.innerHTML = S.mute ? ui.icon('soundOff', 16) : ui.icon('sound', 16);
    updatePauseSettingsLabels(); persist();
  });
  bindClick('pauseVibeToggle', () => {
    S.vibe = !(S.vibe !== false);
    const vb = $('vibeBtn'); if (vb) vb.innerHTML = (S.vibe !== false) ? ui.icon('vibe', 16) : ui.icon('vibeOff', 16);
    updatePauseSettingsLabels(); persist();
  });
  bindClick('flagBtn', openPicker);
  bindClick('countryBtn', openCountry);
  bindClick('howtoBtn', () => { ui.showScreen('howto'); });
  bindClick('howtoBack', goHome);
  bindClick('legendBtn', showLegend);
  bindClick('minerBtn', openMinerPicker);
  bindClick('legendClose', hideLegend);
  bindClick('legendRunBtn', showLegend);
  bindClick('langBtn', switchLanguage);
  const tutorialSkip = $('tutorialSkip');
  if (tutorialSkip) {
    tutorialSkip.addEventListener('click', () => {
      S.tutorialDone = true;
      persist();
      analytics.track('tutorial_skip');
      goHome();
    });
  }
  const updateReloadBtn = $('updateReloadBtn');
  if (updateReloadBtn) {
    updateReloadBtn.addEventListener('click', () => {
      if (updateReloading) return;
      updateReloading = true;
      refreshApp();
    });
  }
  const homeSoundBtn = $('homeSoundBtn');
  if (homeSoundBtn) {
    homeSoundBtn.addEventListener('click', () => {
      S.mute = !S.mute;
      audio.setMuted(S.mute);
      applyButtonLabels();
      const sb = $('soundBtn');
      if (sb) sb.innerHTML = S.mute ? ui.icon('soundOff', 16) : ui.icon('sound', 16);
      persist();
    });
  }
  bindClick('homeBtn', goHome);
  bindClick('againBtn', handleAgain);
  bindClick('shareBtn', handleShare);
  bindClick('beatRunBtn', handleBeatRun);
  bindClick('cardBtn', handleShareCard);
  const strip = $('deadChainStrip');
  if (strip) strip.addEventListener('click', replayRun);
  const replayEl = $('replay');
  if (replayEl) replayEl.addEventListener('click', replayRun);
  bindClick('countriesBtn', openCountry);
  bindClick('pickerBack', goHome);
  bindClick('pickerSkip', () => { S.country = null; persist(); goHome(); });
  bindClick('countryBack', goHome);
  applyButtonLabels();

  // The daily goal must come back on every path into the mine,
  // including a reload in the middle of a run.
  function showGoal() {
    if (!S.dailyGoal || S.dailyGoal.date !== todayUtc()) S.dailyGoal = { items: 0, date: todayUtc() };
  }

  ensureJoined();
  lastLevel = economy.getLevelInfo(S).level;
  initDiscoveriesOnBoot();
  evaluateAchievements();
  // resume run
  resumeSavedRun();
  // Expedition has its own resume: same level, same moves, same rewards.
  try { resumeExpeditionOnBoot(); } catch {}

  if (!S.tutorialDone && mode === 'home') {
    // show home; tutorial starts on first play
  }

  if (mode === 'home') goHome();
  else if (mode === 'play' && game && game.state && game.state.over) onRunEnd();
  else if (mode === 'play') startLoop();

  // direct solo link: /?play=1 (bypasses menu/multiplayer screens)
  let autoPlay = false;
  try {
    const qp = new URLSearchParams(location.search);
    const p = qp.get('play');
    autoPlay = p === '1' || p === 'true' || p === 'solo';
  } catch {}
  if (autoPlay && mode === 'home') {
    handlePlay();
  }

  // Beat my run link handling
  try {
    const bp = beatrun.parseBeatLink(location.search);
    if (bp) {
      if (bp.date !== todayUtc()) {
        try { ui.toast('This mine has passed'); } catch {}
      } else {
        S.beatTarget = bp;
        persist();
        if (mode === 'home') handlePlay();
        if (game) {
          game.beatTarget = bp.score;
          game.beatRun = true;
          game.practice = true;
          if (S.run) { S.run.beatTarget = bp.score; S.run.practice = true; persist(); }
          if (!game.goal && !game.chase) game.goal = goals.pickGoal(game.state.seed);
          try { updateBeatTarget(); } catch {}
        }
      }
      const u = new URL(location.href);
      u.searchParams.delete('beat');
      u.searchParams.delete('date');
      history.replaceState(null, '', u.pathname + u.search + u.hash);
    }
  } catch {}

  // Capacitor (Android) hooks: back button, pause/resume. No-op in browser.
  try {
    const C = window.Capacitor;
    if (C && C.Plugins && C.Plugins.App) {
      const App = C.Plugins.App;
      App.addListener('backButton', () => {
        try {
          if (mode !== 'home') { goHome(); return; }
          // on Home, confirm exit
          if (confirm('Exit VEIN?')) { try { App.exitApp(); } catch {} }
        } catch {}
      });
      App.addListener('appStateChange', ({ isActive }) => {
        try {
          if (!isActive) {
            if (mode === 'play' && game && !game.paused) pauseGame();
            try { audio.suspendAudio(); } catch {}
          }
        } catch {}
      });
    }
  } catch {}
  // periodic countdown
  setInterval(updateCountdown, 30000);
  // Competition weekly countdown ticks every second while the screen is open.
  setInterval(() => { try { updateCompetitionCountdown(); } catch {} }, 1000);
}

// expose CONFIG.tutorialSeed? not needed
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
window.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    // refresh day
    if (mode === 'home') refreshHome();
  }
});

window.addEventListener('online', async () => {
  try {
    const cfg = await net.fetchConfig();
    if (cfg) setupMpVisibility(net.mpEnabled());
  } catch {}
  try { flushPending(); } catch {}
  if (mode === 'home') refreshHome();
  const cs = $('country');
  if (cs && cs.classList.contains('active')) loadCountry();
  if (mode === 'competition') refreshCompetition();
});

window.addEventListener('offline', () => {
  if (mode === 'home') refreshHome();
  const cs = $('country');
  if (cs && cs.classList.contains('active')) loadCountry();
  if (mode === 'competition') refreshCompetition();
});


