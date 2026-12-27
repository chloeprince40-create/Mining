// Local storage. One key: vein:v1. Always safe on empty or corrupt data.
// Save version 2 adds the VEIN 2.0 economy block; old saves keep all data.
import * as economy from './economy.js';
import { sanitizeExpedition } from '../engine/expeditionState.js';
import { sanitizeMissions } from '../engine/missions.js';
import { defaultUpgrades, sanitizeUpgrades } from '../engine/upgrades.js';
import { defaultDiscoveries, sanitizeDiscoveries } from '../engine/discoveries.js';
import { defaultAchievements, sanitizeAchievements } from '../engine/achievements.js';
import { sanitizePlayerName } from './profileStats.js';

const KEY = 'vein:v1';
const KEY_PID = 'vein:pid';
const MAX_DAYS = 30;

function uuid() {
  try {
    if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  } catch {}
  const b = new Uint8Array(16);
  try {
    if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(b);
    else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  } catch {
    for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  }
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function defaults() {
  let pid = null;
  try { pid = localStorage.getItem(KEY_PID); } catch {}
  if (typeof pid !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pid)) pid = uuid();
  const d = {
    saveVersion: economy.SAVE_VERSION,
    pid: pid,
    country: null,
    lang: null,
    mute: false,
    vibe: true,
    tutorialDone: false,
    streak: { last: null, n: 0 },
    days: {},
    run: null,
    pending: [],
    record: { bestScore: 0, bestDepth: 0, bestChain: 0, vsWins: 0, vsLosses: 0, bestTier: 0 },
    chaseRecord: { bestScore: 0, bestDepth: 0, bestChain: 0 },
    bestTier: 0,
    unlocks: [],
    badges: [],
    eventClaimedWeek: null,
    eventBestWeek: null,
    eventBestDepth: 0,
    colors: { skin: '#f2d6b3', suit: '#4a74b8', suitDark: '#24457a', helmet: '#ffe06a', helmetDark: '#e0a800', lamp: '#fff9d6', lampCore: '#ffde5c', hatStyle: 'hardhat', pickaxe: 'iron', pickaxeStyle: 'classic', backpack: false, backpackColor: '#3a2e24' },
    cosmetics: { owned: [], equipped: {} },
    ore: 0,
    economy: economy.defaultEconomy(),
    expedition: null,
    missions: null,
    upgrades: defaultUpgrades(),
    discoveries: defaultDiscoveries(),
    weekly: null,
    name: null,
    joined: null,
    achievements: defaultAchievements(),
  };
  return d;
}

// Versioned migration. Old saves (no saveVersion, no economy) are upgraded in place.
// Scores, best runs, settings, customisation and daily state are kept untouched.
export function migrate(raw) {
  return sanitize(raw);
}

function sanitize(raw) {
  const d = defaults();
  if (!raw || typeof raw !== 'object') return d;
  const out = { ...d };
  if (typeof raw.pid === 'string' && /^[0-9a-f-]{36}$/i.test(raw.pid)) out.pid = raw.pid;
  if (typeof raw.country === 'string') out.country = raw.country;
  if (raw.lang === 'en' || raw.lang === 'es' || raw.lang === 'pt' || raw.lang === 'fr') out.lang = raw.lang;
  out.mute = !!raw.mute;
  out.vibe = raw.vibe === undefined ? true : !!raw.vibe;
  out.tutorialDone = !!raw.tutorialDone;
  out.ore = Number.isFinite(raw.ore) ? Math.max(0, Math.floor(raw.ore)) : 0;
  if (raw.streak && typeof raw.streak === 'object') {
    out.streak = {
      last: typeof raw.streak.last === 'string' ? raw.streak.last : null,
      n: Number.isFinite(raw.streak.n) ? Math.max(0, Math.floor(raw.streak.n)) : 0,
    };
  }
  if (raw.days && typeof raw.days === 'object') {
    for (const [date, day] of Object.entries(raw.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !day || typeof day !== 'object') continue;
      const attempts = Array.isArray(day.attempts)
        ? day.attempts
            .filter((a) => a && typeof a.moves === 'string')
            .map((a) => {
              const item = {
                moves: a.moves,
                score: Number(a.score) || 0,
                depth: Number(a.depth) || 0,
                longest: Number(a.longest) || 0,
              };
              // Keep the run id so a reload cannot resubmit the same attempt as a new one.
              if (typeof a.runId === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(a.runId)) item.runId = a.runId;
              return item;
            })
            .slice(0, 3)
        : [];
      out.days[date] = {
        salt: Number.isInteger(day.salt) ? day.salt : 0,
        attempts,
        best: Number(day.best) || 0,
        submitted: !!day.submitted,
      };
    }
  }
  if (raw.run && typeof raw.run === 'object' && typeof raw.run.moves === 'string') {
    out.run = {
      date: String(raw.run.date || ''),
      salt: Number.isInteger(raw.run.salt) ? raw.run.salt : 0,
      practice: !!raw.run.practice,
      moves: raw.run.moves,
      seed: typeof raw.run.seed === 'string' ? raw.run.seed : '',
      magnetPulls: Array.isArray(raw.run.magnetPulls) ? raw.run.magnetPulls : [],
      beatTarget: Number.isFinite(raw.run.beatTarget) ? raw.run.beatTarget : null,
    };
  }
  if (Array.isArray(raw.pending)) {
    out.pending = raw.pending.filter((p) => p && typeof p === 'object').slice(0, 20);
  }
  if (raw.record && typeof raw.record === 'object') {
    out.record = {
      bestScore: Number(raw.record.bestScore) || 0,
      bestDepth: Number(raw.record.bestDepth) || 0,
      bestChain: Number(raw.record.bestChain) || 0,
      vsWins: Number(raw.record.vsWins) || 0,
      vsLosses: Number(raw.record.vsLosses) || 0,
      bestTier: Number(raw.record.bestTier) || 0,
    };
  }
  // Migration: carry over any legacy bestTier stored on record.
  if (Number.isFinite(raw.bestTier)) out.bestTier = Math.max(out.bestTier || 0, Math.floor(raw.bestTier));
  if (out.record && Number.isFinite(out.record.bestTier)) out.bestTier = Math.max(out.bestTier || 0, out.record.bestTier);
  if (Array.isArray(raw.unlocks)) {
    out.unlocks = raw.unlocks.filter((x) => typeof x === 'string').slice(0, 50);
  }
  if (Array.isArray(raw.badges)) {
    out.badges = raw.badges.filter((x) => typeof x === 'string').slice(0, 50);
  }
  if (typeof raw.eventClaimedWeek === 'string') out.eventClaimedWeek = raw.eventClaimedWeek;
  if (typeof raw.eventBestWeek === 'string') out.eventBestWeek = raw.eventBestWeek;
  out.eventBestDepth = Number(raw.eventBestDepth) || 0;
  if (raw.chaseRecord && typeof raw.chaseRecord === 'object') {
    out.chaseRecord = {
      bestScore: Number(raw.chaseRecord.bestScore) || 0,
      bestDepth: Number(raw.chaseRecord.bestDepth) || 0,
      bestChain: Number(raw.chaseRecord.bestChain) || 0,
    };
  }
  // VEIN 2.0 economy migration: an old save has no economy block. Old ore becomes coins once.
  out.saveVersion = economy.SAVE_VERSION;
  out.economy = economy.migrateEconomy(raw);
  out.ore = out.economy.coins;
  // VEIN 2.0 expedition progress: kept across reloads so the run resumes in place.
  out.expedition = sanitizeExpedition(raw.expedition);
  // VEIN 2.0 daily missions + 7-day calendar. A new UTC day resets progress in missions.js.
  out.missions = sanitizeMissions(raw.missions);
  // VEIN 2.0 Workshop upgrades: six levels 0..5, missing or bad values become 0.
  out.upgrades = sanitizeUpgrades(raw.upgrades);
  // VEIN 2.0 Collection: found finds, counters and the safe retro flag.
  out.discoveries = sanitizeDiscoveries(raw.discoveries);
  // VEIN 2.0 profile: local player name (sanitised), join date and achievements.
  if (typeof raw.name === 'string') {
    const clean = sanitizePlayerName(raw.name);
    if (clean) out.name = clean;
  }
  if (typeof raw.joined === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.joined)) out.joined = raw.joined;
  out.achievements = sanitizeAchievements(raw.achievements);
  // VEIN 2.0 weekly challenge: last played period and local best for that period.
  if (raw.weekly && typeof raw.weekly === 'object') {
    const w = raw.weekly;
    const period = typeof w.period === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(w.period) ? w.period : null;
    if (period) {
      out.weekly = {
        period,
        best: Math.max(0, Math.floor(Number(w.best) || 0)),
        depth: Math.max(0, Math.floor(Number(w.depth) || 0)),
        longest: Math.max(0, Math.floor(Number(w.longest) || 0)),
        rank: Number.isInteger(w.rank) && w.rank > 0 ? w.rank : null,
      };
    }
  }
  if (raw.colors && typeof raw.colors === 'object') {
    const c = raw.colors;
    const hex = (v, fb) => (typeof v === 'string' && /^#[0-9a-f]{3,6}$/i.test(v)) ? v : fb;
    out.colors = {
      skin: hex(c.skin, out.colors.skin),
      suit: hex(c.suit, out.colors.suit),
      suitDark: hex(c.suitDark, out.colors.suitDark),
      helmet: hex(c.helmet, out.colors.helmet),
      helmetDark: hex(c.helmetDark, out.colors.helmetDark),
      lamp: hex(c.lamp, out.colors.lamp),
      lampCore: hex(c.lampCore, out.colors.lampCore),
      hatStyle: ['hardhat','beanie','cap','bandana','fullhat'].includes(c.hatStyle) ? c.hatStyle : out.colors.hatStyle,
      pickaxe: ['iron','gold','crystal','copper','emerald','neon','void','sunset'].includes(c.pickaxe) ? c.pickaxe : out.colors.pickaxe,
      pickaxeStyle: ['classic','pointed','wide','axe'].includes(c.pickaxeStyle) ? c.pickaxeStyle : (out.colors.pickaxeStyle || 'classic'),
      backpack: typeof c.backpack === 'boolean' ? c.backpack : out.colors.backpack,
      backpackColor: hex(c.backpackColor, out.colors.backpackColor),
    };
  }
  if (raw.cosmetics && typeof raw.cosmetics === 'object') {
    const cc = raw.cosmetics;
    out.cosmetics = {
      owned: Array.isArray(cc.owned) ? cc.owned.filter((x) => typeof x === 'string') : [],
      equipped: (cc.equipped && typeof cc.equipped === 'object') ? cc.equipped : {},
    };
  } else {
    out.cosmetics = { owned: [], equipped: {} };
  }
  return out;
}

export function load() {
  try {
    const text = localStorage.getItem(KEY);
    if (!text) {
      const d = defaults();
      try { localStorage.setItem(KEY_PID, d.pid); } catch {}
      return d;
    }
    const out = sanitize(JSON.parse(text));
    try { if (out && out.pid) localStorage.setItem(KEY_PID, out.pid); } catch {}
    return out;
  } catch {
    const d = defaults();
    try { localStorage.setItem(KEY_PID, d.pid); } catch {}
    return d;
  }
}

export function save(state) {
  try {
    // Keep the last 30 days only.
    const dates = Object.keys(state.days).sort();
    while (dates.length > MAX_DAYS) delete state.days[dates.shift()];
    localStorage.setItem(KEY, JSON.stringify(state));
    if (state && typeof state.pid === 'string') localStorage.setItem(KEY_PID, state.pid);
  } catch {}
}

export function newPid() {
  return uuid();
}

export function mergeProfile(local, server) {
  const out = (local && typeof local === 'object') ? JSON.parse(JSON.stringify(local)) : defaults();
  const src = (server && typeof server === 'object' && server.profile && typeof server.profile === 'object')
    ? server.profile
    : server;
  if (!src || typeof src !== 'object') return out;
  if (!out.record || typeof out.record !== 'object') out.record = { bestScore: 0, bestDepth: 0, bestChain: 0, vsWins: 0, vsLosses: 0, bestTier: 0 };
  if (!out.chaseRecord || typeof out.chaseRecord !== 'object') out.chaseRecord = { bestScore: 0, bestDepth: 0, bestChain: 0 };
  const maxn = (a, b) => Math.max(Number(a) || 0, Number(b) || 0);
  if (typeof src.name === 'string' && !out.name) out.name = src.name;
  if (typeof src.joined === 'string' && !out.joined) out.joined = src.joined;
  if (src.bestScore != null) {
    out.record.bestScore = maxn(out.record.bestScore, src.bestScore);
    out.chaseRecord.bestScore = maxn(out.chaseRecord.bestScore, src.bestScore);
  }
  if (src.bestDepth != null) {
    out.record.bestDepth = maxn(out.record.bestDepth, src.bestDepth);
    out.chaseRecord.bestDepth = maxn(out.chaseRecord.bestDepth, src.bestDepth);
  }
  if (src.weeklyBest != null) {
    if (!out.weekly || typeof out.weekly !== 'object') out.weekly = null;
    if (out.weekly) out.weekly.best = maxn(out.weekly.best, src.weeklyBest);
    else out.weekly = { period: src.weeklyPeriod || null, best: maxn(0, src.weeklyBest), depth: 0, longest: 0, rank: null };
  }
  if (Array.isArray(src.achievementIds)) {
    if (!out.achievements || typeof out.achievements !== 'object') out.achievements = { unlocked: {}, stats: { weeklyPlays: 0, bestStreak: 0, missionsClaimed: 0 } };
    if (!out.achievements.unlocked || typeof out.achievements.unlocked !== 'object') out.achievements.unlocked = {};
    for (const id of src.achievementIds) {
      if (typeof id === 'string' && !out.achievements.unlocked[id]) out.achievements.unlocked[id] = { day: '' };
    }
  }
  return out;
}
export const mergeServerProfile = mergeProfile;
export const mergeWithServer = mergeProfile;
export const applyServerProfile = mergeProfile;
export const mergeWithServerProfile = mergeProfile;
