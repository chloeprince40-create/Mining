import * as p2p from './p2p.js';

// Backend adapter. The endpoint URL is a config constant.
export const API = {
  score: '/api/score',
  daily: '/api/daily',
  weekly: '/api/weekly',
  weeklySubmit: '/api/weekly/submit',
  config: '/api/config',
  event: '/api/event',
  events: '/api/events',
  profile: '/api/profile',
  mpJoin: '/api/mp/join',
  mpRoom: '/api/mp/room',
  mpUpdate: '/api/mp/update',
  mpLeave: '/api/mp/leave',
  mpRanking: '/api/mp/ranking',
};

let backend = true;
// Multiplayer is opt-in via /api/config and stays hidden unless the server enables it.
let features = { mp: false };

export function hasBackend() {
  return backend;
}

export function setBackend(value) {
  backend = !!value;
}

export function applyConfig(cfg) {
  if (cfg && cfg.features && typeof cfg.features === 'object') {
    features = { ...features, ...cfg.features };
  }
}

export function mpEnabled() {
  // Use the server relay when the app is served by the worker.
  if (backend) return !!features.mp;
  // MQTT peer-to-peer path is only for the static GitHub Pages mirror.
  if (isStaticMirror()) return p2p.mpEnabled();
  return false;
}

export function relayEnabled() {
  return backend && !!features.mp;
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function isOffline() {
  try { return typeof navigator !== 'undefined' && navigator.onLine === false; } catch { return false; }
}

export function isOfflineNow() { return isOffline(); }

function isStaticMirror() {
  try {
    const h = (typeof location !== 'undefined' && location && location.hostname) ? String(location.hostname) : '';
    return /\.github\.io$/i.test(h);
  } catch (e) {
    return false;
  }
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || !data || data.ok === false) {
    const err = new Error((data && data.error) || `HTTP_${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

async function postJsonRetry(url, body, attempts = 2) {
  let lastErr = null;
  for (let i = 0; i <= attempts; i++) {
    try {
      return await postJson(url, body);
    } catch (e) {
      lastErr = e;
      const status = (e && e.status) || 0;
      const retryable = !status || status >= 500;
      if (!retryable || i === attempts) throw e;
      await sleep(250 * (i + 1));
    }
  }
  throw lastErr;
}

export async function fetchConfig() {
  // Never wait on the network when the browser already knows it is offline.
  if (isOffline()) { backend = false; return null; }
  // Retry a few times before giving up so a short Worker 5xx burst does not
  // permanently disable multiplayer for the whole page life.
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(API.config, { cache: 'no-store' });
      if (!res.ok) {
        lastErr = new Error('HTTP_' + res.status);
        if (i < 2) { await sleep(150 * (i + 1)); continue; }
        backend = false;
        return null;
      }
      const data = await res.json();
      if (data && data.offline) { backend = false; return null; }
      applyConfig(data);
      backend = true;
      return data;
    } catch (e) {
      lastErr = e;
      if (i < 2) { await sleep(150 * (i + 1)); continue; }
    }
  }
  backend = false;
  return null;
}

export async function submitScore(payload) {
  if (!backend || isOffline()) return { ok: false, offline: true };
  try {
    return await postJson(API.score, payload);
  } catch (e) {
    if (e && e.data && e.data.offline) { backend = false; return { ok: false, offline: true }; }
    throw e;
  }
}

export async function fetchDaily(date) {
  if (!backend || isOffline()) return null;
  const res = await fetch(`${API.daily}?date=${encodeURIComponent(date)}`, { cache: 'no-store' });
  let data = null;
  try { data = await res.json(); } catch {}
  if (data && data.offline) { backend = false; return null; }
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  return data;
}

export async function fetchWeekly(pid) {
  if (!backend || isOffline()) return null;
  const q = pid ? `?pid=${encodeURIComponent(pid)}` : '';
  const res = await fetch(`${API.weekly}${q}`, { cache: 'no-store' });
  let data = null;
  try { data = await res.json(); } catch {}
  if (data && data.offline) { backend = false; return null; }
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  return data;
}

export async function submitWeekly(payload) {
  if (!backend || isOffline()) return { ok: false, offline: true };
  try {
    return await postJson(API.weeklySubmit, payload);
  } catch (e) {
    if (e && e.data && e.data.offline) { backend = false; return { ok: false, offline: true }; }
    throw e;
  }
}

export async function sendEvents(events, pid, sessionId) {
  if (!backend || isOffline() || !events || events.length === 0) return null;
  const body = { pid, events };
  if (sessionId) body.sessionId = sessionId;
  return postJson(API.events, body);
}

export async function fetchProfile(pid) {
  if (!backend || isOffline() || !pid) return null;
  try {
    const res = await fetch(`${API.profile}?pid=${encodeURIComponent(pid)}`, { cache: 'no-store' });
    let data = null;
    try { data = await res.json(); } catch {}
    if (data && data.offline) { backend = false; return null; }
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    return data;
  } catch (e) {
    return null;
  }
}

export async function saveProfile(payload) {
  if (!backend || isOffline()) return { ok: false, offline: true };
  try {
    return await postJson(API.profile, payload || {});
  } catch (e) {
    if (e && e.data && e.data.offline) { backend = false; return { ok: false, offline: true }; }
    throw e;
  }
}

export const submitProfile = saveProfile;
export const postProfile = saveProfile;
export const syncProfile = saveProfile;

export async function mpJoin(payload) {
  if (!mpEnabled()) return { ok: false, offline: true, error: 'MP_DISABLED' };
  if (!relayEnabled()) {
    if (payload && payload.code) return p2p.joinRoom(payload.code, payload.pid, payload.country, payload.colors);
    return p2p.createRoom(payload.pid, payload.country, payload.colors);
  }
  return postJsonRetry(API.mpJoin, payload, 2);
}

export async function mpRoom(roomId, pid) {
  if (!mpEnabled()) return null;
  if (!relayEnabled()) return p2p.getRoom(roomId, pid);
  const res = await fetch(`${API.mpRoom}?roomId=${encodeURIComponent(roomId)}&pid=${encodeURIComponent(pid)}`, { cache: 'no-store' });
  let data = null;
  try { data = await res.json(); } catch {}
  if (data && data.offline) return null;
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  return data;
}

export async function mpUpdate(payload) {
  if (!mpEnabled()) return { ok: false, offline: true, error: 'MP_DISABLED' };
  if (!relayEnabled()) return p2p.updateRoom(payload);
  return postJson(API.mpUpdate, payload);
}

export async function mpLeave(payload) {
  if (!mpEnabled()) return { ok: false, offline: true, error: 'MP_DISABLED' };
  if (!relayEnabled()) return { ok: true, offline: true };
  try {
    const res = await fetch(API.mpLeave, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload || {}),
      keepalive: true,
    });
    let data = null;
    try { data = await res.json(); } catch {}
    if (!res.ok || !data || data.ok === false) {
      return { ok: false, error: (data && data.error) || `HTTP_${res.status}` };
    }
    return data;
  } catch (e) {
    return { ok: false, error: (e && e.message) || 'NETWORK_ERROR' };
  }
}

export async function mpRanking() {
  if (!backend || isOffline()) return null;
  const res = await fetch(API.mpRanking, { cache: 'no-store' });
  let data = null;
  try { data = await res.json(); } catch {}
  if (data && data.offline) { backend = false; return null; }
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  return data;
}