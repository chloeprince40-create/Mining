// Backend adapter. The endpoint URL is a config constant.
export const API = {
  score: '/api/score',
  daily: '/api/daily',
  mpJoin: '/api/mp/join',
  mpRoom: '/api/mp/room',
  mpUpdate: '/api/mp/update',
  mpRanking: '/api/mp/ranking',
};

let backend = true;

export function hasBackend() {
  return backend;
}

export function setBackend(value) {
  backend = !!value;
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

export async function submitScore(payload) {
  if (!backend) return { ok: false, offline: true };
  return postJson(API.score, payload);
}

export async function fetchDaily(date) {
  if (!backend) return null;
  const res = await fetch(`${API.daily}?date=${encodeURIComponent(date)}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  return res.json();
}

export async function mpJoin(payload) {
  if (!backend) return { ok: false, offline: true };
  return postJson(API.mpJoin, payload);
}

export async function mpRoom(roomId, pid) {
  if (!backend) return null;
  const res = await fetch(`${API.mpRoom}?roomId=${encodeURIComponent(roomId)}&pid=${encodeURIComponent(pid)}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  return res.json();
}

export async function mpUpdate(payload) {
  if (!backend) return { ok: false, offline: true };
  return postJson(API.mpUpdate, payload);
}

export async function mpRanking() {
  if (!backend) return null;
  const res = await fetch(API.mpRanking, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  return res.json();
}