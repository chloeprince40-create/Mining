// Peer-to-peer multiplayer using PeerJS free public broker.
// No backend of ours is required, so this works on static hosts (GitHub Pages).
let peer = null;
let conn = null;
let role = null; // 'host' | 'guest'
let code = null;
let selfPid = null;
let selfCountry = null;
let remoteInfo = null; // { pid, country }
let remoteUpdate = null;
let connected = false;
let remoteLeft = false;
let roomStatus = 'waiting'; // 'waiting' | 'playing'
let roomSeed = null;
let roomStartedAt = null;
let createdAt = Date.now();
let onLeaveCallback = null;
let onConnectCallback = null;

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
];

const PEER_OPTS = {
  debug: 1,
  config: { iceServers: ICE_SERVERS },
};

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function genCode() {
  let c = '';
  for (let i = 0; i < 5; i++) c += CHARS[Math.floor(Math.random() * CHARS.length)];
  return c;
}

export function isAvailable() {
  return typeof Peer !== 'undefined';
}

export function mpEnabled() {
  return isAvailable();
}

export function onRemoteLeave(cb) {
  onLeaveCallback = cb;
}

export function onConnect(cb) {
  onConnectCallback = cb;
}

function cleanup() {
  try { if (conn) conn.close(); } catch {}
  try { if (peer) peer.destroy(); } catch {}
  peer = null;
  conn = null;
  role = null;
  connected = false;
}

export function cancel() {
  cleanup();
  code = null;
  remoteInfo = null;
  remoteUpdate = null;
  remoteLeft = false;
  roomStatus = 'waiting';
  roomSeed = null;
  roomStartedAt = null;
}

function setupConn(c) {
  conn = c;
  c.on('open', () => {
    connected = true;
    if (onConnectCallback) try { onConnectCallback(); } catch {}
  });
  c.on('data', (d) => {
    if (!d || typeof d !== 'object') return;
    if (d.type === 'info') {
      remoteInfo = { pid: d.pid, country: d.country };
    } else if (d.type === 'hello') {
      roomSeed = d.seed;
      roomStartedAt = d.startedAt;
      roomStatus = 'playing';
      if (d.hostInfo) remoteInfo = d.hostInfo;
    } else if (d.type === 'update') {
      remoteUpdate = d.payload;
      if (d.country) {
        if (!remoteInfo) remoteInfo = { pid: d.pid, country: d.country };
        else remoteInfo.country = d.country;
      }
    } else if (d.type === 'bye') {
      remoteLeft = true;
      connected = false;
      if (onLeaveCallback) try { onLeaveCallback(); } catch {}
    }
  });
  c.on('close', () => {
    if (!remoteLeft) {
      remoteLeft = true;
      connected = false;
      if (onLeaveCallback) try { onLeaveCallback(); } catch {}
    }
  });
  c.on('error', (e) => {
    remoteLeft = true;
    connected = false;
    if (onLeaveCallback) try { onLeaveCallback(); } catch {}
  });
}

export async function createRoom(pid, country) {
  cancel();
  selfPid = pid;
  selfCountry = country;
  code = genCode();
  createdAt = Date.now();
  peer = new Peer(code, PEER_OPTS);
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => { cleanup(); reject(new Error('PEER_TIMEOUT')); }, 30000);
    peer.on('open', (id) => {
      clearTimeout(to);
      role = 'host';
      peer.on('connection', (c) => { setupConn(c); });
      resolve({ ok: true, roomId: code, code, status: 'waiting' });
    });
    peer.on('error', (e) => { clearTimeout(to); cleanup(); reject(e); });
  });
}

export async function joinRoom(codeArg, pid, country) {
  cancel();
  const target = String(codeArg || '').trim().toUpperCase();
  if (!target) throw new Error('NO_CODE');
  selfPid = pid;
  selfCountry = country;
  code = target;
  peer = new Peer(undefined, PEER_OPTS);
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => { cleanup(); reject(new Error('PEER_TIMEOUT')); }, 30000);
    peer.on('open', () => {
      const c = peer.connect(target, { reliable: true, serialization: 'json' });
      setupConn(c);
      const waitOpen = setInterval(() => {
        if (connected) {
          clearInterval(waitOpen);
          clearTimeout(to);
          role = 'guest';
          try { c.send({ type: 'info', pid: selfPid, country: selfCountry }); } catch {}
          resolve({ ok: true, roomId: target, status: 'joined' });
        }
        if (remoteLeft) {
          clearInterval(waitOpen);
          clearTimeout(to);
          cleanup();
          reject(new Error('PEER_UNAVAILABLE'));
        }
      }, 100);
      peer.on('error', (e) => {
        clearInterval(waitOpen);
        clearTimeout(to);
        cleanup();
        reject(e);
      });
    });
    peer.on('error', (e) => {
      clearTimeout(to);
      cleanup();
      reject(e);
    });
  });
}

function hostMaybeStart() {
  if (role !== 'host' || !connected || !remoteInfo || roomSeed) return;
  roomSeed = 'vein1|mp|' + code;
  roomStartedAt = Date.now() + 1500;
  roomStatus = 'playing';
  try {
    conn.send({ type: 'hello', seed: roomSeed, startedAt: roomStartedAt, hostInfo: { pid: selfPid, country: selfCountry } });
  } catch {}
}

export function getRoom(roomId, pid) {
  if (role === 'host') {
    if (connected && remoteInfo && !roomSeed) {
      hostMaybeStart();
    }
    const members = [{ pid: selfPid, country: selfCountry, score: 0, depth: 0, chain: 0, alive: true, row: 0, col: 3 }];
    if (remoteInfo) {
      const ru = remoteUpdate || {};
      members.push({ pid: remoteInfo.pid, country: remoteInfo.country, score: ru.score || 0, depth: ru.depth || 0, chain: ru.chain || 0, alive: ru.alive !== false, row: ru.row || 0, col: ru.col || 3 });
    }
    return {
      room: { status: roomStatus, createdAt, startedAt: roomStartedAt, seed: roomSeed },
      members,
      remoteLeft,
      connected,
    };
  }
  const members = [{ pid: selfPid, country: selfCountry, score: 0, depth: 0, chain: 0, alive: true, row: 0, col: 3 }];
  if (remoteInfo) {
    const ru = remoteUpdate || {};
    members.unshift({ pid: remoteInfo.pid, country: remoteInfo.country, score: ru.score || 0, depth: ru.depth || 0, chain: ru.chain || 0, alive: ru.alive !== false, row: ru.row || 0, col: ru.col || 3 });
  }
  return {
    room: { status: roomStatus, createdAt, startedAt: roomStartedAt, seed: roomSeed },
    members,
    remoteLeft,
    connected,
  };
}

export function updateRoom(payload) {
  if (!conn || !connected) return { ok: false, offline: true };
  try {
    conn.send({ type: 'update', pid: selfPid, country: selfCountry, payload });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export function sendBye() {
  try { if (conn && connected) conn.send({ type: 'bye' }); } catch {}
}

export function getCode() { return code; }
export function getRole() { return role; }
export function isConnected() { return connected; }
