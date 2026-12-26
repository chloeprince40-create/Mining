// Multiplayer over MQTT (WebSocket). No backend of ours, no WebRTC/TURN.
// Works on any network: both clients connect to a public MQTT broker and
// exchange state on a topic keyed by the 5-character code.
import { mqttReady, mqttMayLoad } from './mqttLoad.js';
let client = null;
let role = null; // 'host' | 'guest'
let code = null;
let selfPid = null;
let selfCountry = null;
let selfColors = null;
let remoteInfo = null;
let remoteUpdate = null;
let remoteLeft = false;
let connected = false;
let guestJoined = false;
let hostSeen = false;
let roomStatus = 'waiting'; // 'waiting' | 'playing'
let roomSeed = null;
let roomStartedAt = null;
let createdAt = Date.now();
let onLeaveCallback = null;
let onConnectCallback = null;

let brokers = ['wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
let brokerIndex = 0;
let topic = null;
let lastPayload = null;
let lastRemoteMsg = 0;
let publishTimer = null;
let heartbeatTimer = null;
let helloTimer = null;
let joinWaitTimer = null;
let resolveJoin = null;
let rejectJoin = null;

let connectingPromise = null;
let intentionalClose = false;
let reconnectFailures = 0;
let visibilityHandler = null;

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function genCode() {
  let c = '';
  for (let i = 0; i < 5; i++) c += CHARS[Math.floor(Math.random() * CHARS.length)];
  return c;
}

export function isAvailable() {
  return mqttMayLoad();
}

export function mpEnabled() {
  return isAvailable();
}

export function onRemoteLeave(cb) { onLeaveCallback = cb; }
export function onConnect(cb) { onConnectCallback = cb; }

function normalizeCode(v) {
  return String(v || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function cleanupTimers() {
  try { if (publishTimer) clearInterval(publishTimer); } catch {}
  try { if (heartbeatTimer) clearInterval(heartbeatTimer); } catch {}
  try { if (helloTimer) clearInterval(helloTimer); } catch {}
  try { if (joinWaitTimer) clearTimeout(joinWaitTimer); } catch {}
  publishTimer = null; heartbeatTimer = null; helloTimer = null; joinWaitTimer = null;
}

function teardownClient() {
  intentionalClose = true;
  try { if (client) client.end(true); } catch {}
  client = null;
  connected = false;
}

function cleanup() {
  cleanupTimers();
  teardownClient();
  connected = false;
}

export function cancel() {
  try { publishBye(); } catch {}
  cleanup();
  code = null; remoteInfo = null; remoteUpdate = null; remoteLeft = false;
  guestJoined = false; hostSeen = false;
  roomStatus = 'waiting'; roomSeed = null; roomStartedAt = null;
  resolveJoin = null; rejectJoin = null;
  intentionalClose = false;
}

function topicFor(c) { return 'vein/mp/' + c; }

function publish(obj) {
  if (!client || !connected || !topic) return;
  try { client.publish(topic, JSON.stringify(obj), { qos: 0 }); } catch {}
}

function publishBye() {
  publish({ t: 'bye', pid: selfPid });
}

function publishState() {
  if (!lastPayload) {
    lastPayload = { score: 0, depth: 0, chain: 0, energy: 100, alive: true, row: 0, col: 3 };
  }
  publish({ t: 'state', pid: selfPid, country: selfCountry, colors: selfColors, score: lastPayload.score, depth: lastPayload.depth, chain: lastPayload.chain, energy: lastPayload.energy, alive: lastPayload.alive, row: lastPayload.row, col: lastPayload.col, ghost: lastPayload.ghost });
}

function publishHello() {
  if (!code || role !== 'host' || !remoteInfo) return;
  if (!roomSeed) {
    roomSeed = 'vein1|mp|' + code;
    roomStartedAt = Date.now() + 1500;
    roomStatus = 'playing';
  }
  publish({ t: 'hello', pid: selfPid, seed: roomSeed, startedAt: roomStartedAt, host: { pid: selfPid, country: selfCountry, colors: selfColors } });
}

function handleMsg(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.pid && msg.pid === selfPid) return; // ignore own (incl. echoed hello)
  lastRemoteMsg = Date.now();
  if (msg.t === 'host' && role === 'guest') {
    hostSeen = true;
    // host is alive; make sure it sees us
    try { publishState(); } catch {}
    return;
  }
  if (msg.t === 'ack') {
    if (role === 'host' && remoteInfo && msg.pid === remoteInfo.pid) guestJoined = true;
    return;
  }
  if (msg.t === 'bye') {
    if (!remoteLeft) {
      remoteLeft = true; connected = false;
      if (onLeaveCallback) try { onLeaveCallback(); } catch {}
    }
    return;
  }
  if (msg.t === 'hello') {
    roomSeed = msg.seed;
    roomStartedAt = msg.startedAt;
    roomStatus = 'playing';
    if (msg.host) remoteInfo = { pid: msg.host.pid, country: msg.host.country, colors: msg.host.colors || null };
    try { publish({ t: 'ack', pid: selfPid }); } catch {}
    if (resolveJoin) { try { resolveJoin({ ok: true, roomId: code, status: 'playing', startedAt: roomStartedAt }); } catch {} resolveJoin = null; rejectJoin = null; if (joinWaitTimer) { clearTimeout(joinWaitTimer); joinWaitTimer = null; } }
    return;
  }
  if (msg.t === 'state') {
    if (!remoteInfo) remoteInfo = { pid: msg.pid, country: msg.country, colors: msg.colors || null };
    else { remoteInfo.pid = msg.pid; remoteInfo.country = msg.country; if (msg.colors) remoteInfo.colors = msg.colors; }
    remoteUpdate = { score: msg.score, depth: msg.depth, chain: msg.chain, energy: msg.energy, alive: msg.alive, row: msg.row, col: msg.col, colors: msg.colors || (remoteInfo && remoteInfo.colors) || null, ghost: !!msg.ghost };
    // host: guest present -> publish hello
    if (role === 'host' && !roomSeed) {
      publishHello();
    }
  }
}

function resubscribe() {
  if (!client || !connected || !topic) return;
  try { client.subscribe(topic, { qos: 0 }); } catch {}
}

function republishAll() {
  if (!connected) return;
  if (role === 'host') {
    if (!roomSeed) {
      publish({ t: 'host', pid: selfPid, country: selfCountry, colors: selfColors });
      if (remoteInfo) publishHello();
    }
  }
  publishState();
}

function scheduleReconnect() {
  if (intentionalClose) return;
  if (reconnectFailures > 6) {
    // try the next broker
    brokerIndex = (brokerIndex + 1) % brokers.length;
    reconnectFailures = 0;
  }
  reconnectFailures++;
  setTimeout(() => {
    if (intentionalClose || connected) return;
    connectBroker().then(() => {
      resubscribe();
      republishAll();
    }).catch(() => {});
  }, 1500);
}

function connectBroker() {
  if (client && client.connected) {
    connected = true;
    return Promise.resolve();
  }
  if (connectingPromise) return connectingPromise;
  intentionalClose = false;
  if (typeof mqtt === 'undefined') {
    connectingPromise = mqttReady().then(() => { connectingPromise = null; return connectBroker(); });
    return connectingPromise;
  }
  connectingPromise = new Promise((resolve, reject) => {
    if (brokerIndex >= brokers.length) { reject(new Error('BROKER_FAIL')); return; }
    const url = brokers[brokerIndex];
    let c;
    try { c = mqtt.connect(url, { clean: true, reconnectPeriod: 2000, connectTimeout: 10000 }); } catch (e) { brokerIndex++; connectingPromise = null; resolve(connectBroker()); return; }
    let done = false;
    const to = setTimeout(() => {
      if (done) return; done = true;
      try { c.end(true); } catch {}
      brokerIndex++;
      reconnectFailures++;
      connectingPromise = null;
      connectBroker().then(resolve).catch(reject);
    }, 12000);
    c.on('connect', () => {
      if (done) return; done = true; clearTimeout(to);
      client = c;
      connected = true;
      reconnectFailures = 0;
      c.on('message', (t, payload) => {
        let m = null;
        try { m = JSON.parse(payload.toString()); } catch {}
        handleMsg(m);
      });
      c.on('close', () => {
        connected = false;
        if (!intentionalClose) scheduleReconnect();
      });
      c.on('error', () => {
        connected = false;
      });
      if (topic) resubscribe();
      resolve();
    });
    c.on('error', () => {
      if (done) return; done = true; clearTimeout(to);
      try { c.end(true); } catch {}
      brokerIndex++;
      reconnectFailures++;
      connectingPromise = null;
      connectBroker().then(resolve).catch(reject);
    });
  }).finally(() => { connectingPromise = null; });
  return connectingPromise;
}

function setupVisibility() {
  if (visibilityHandler || typeof document === 'undefined') return;
  visibilityHandler = () => {
    if (document.visibilityState !== 'visible') return;
    ensureConnected().then(() => {
      resubscribe();
      republishAll();
    }).catch(() => {});
  };
  try { document.addEventListener('visibilitychange', visibilityHandler); } catch {}
}

function ensureConnected() {
  if (client && client.connected) { connected = true; return Promise.resolve(); }
  return connectBroker();
}

function startHeartbeat() {
  heartbeatTimer = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (role === 'host' && remoteInfo && lastRemoteMsg && Date.now() - lastRemoteMsg > 60000) {
      if (!remoteLeft) { remoteLeft = true; connected = false; if (onLeaveCallback) try { onLeaveCallback(); } catch {} }
    }
    if (role === 'guest' && lastRemoteMsg && Date.now() - lastRemoteMsg > 60000) {
      if (!remoteLeft) { remoteLeft = true; connected = false; if (onLeaveCallback) try { onLeaveCallback(); } catch {} }
    }
  }, 1000);
}

export async function createRoom(pid, country, colors) {
  cancel();
  selfPid = pid; selfCountry = country;
  selfColors = colors || null;
  code = genCode();
  createdAt = Date.now();
  brokerIndex = 0;
  reconnectFailures = 0;
  intentionalClose = false;
  await connectBroker();
  topic = topicFor(code);
  resubscribe();
  connected = true;
  role = 'host';
  roomStatus = 'waiting';
  setupVisibility();
  // publish a host beacon periodically; the guest uses it to (re)send its state
  helloTimer = setInterval(() => {
    if (role !== 'host') return;
    if (!roomSeed) {
      publish({ t: 'host', pid: selfPid, country: selfCountry, colors: selfColors });
      if (remoteInfo) publishHello();
    } else if (remoteInfo && !guestJoined) {
      // keep telling the joiner until it acknowledges
      publish({ t: 'hello', pid: selfPid, seed: roomSeed, startedAt: roomStartedAt, host: { pid: selfPid, country: selfCountry, colors: selfColors } });
    }
  }, 500);
  // publish own state 10/s
  publishTimer = setInterval(publishState, 100);
  // heartbeat check
  startHeartbeat();
  // immediate presence
  setTimeout(() => { publish({ t: 'host', pid: selfPid, country: selfCountry, colors: selfColors }); publishState(); }, 50);
  if (onConnectCallback) try { onConnectCallback(); } catch {}
  return { ok: true, roomId: code, code, status: 'waiting' };
}

export async function joinRoom(codeArg, pid, country, colors) {
  cancel();
  const target = normalizeCode(codeArg);
  if (!target) throw new Error('NO_CODE');
  selfPid = pid; selfCountry = country;
  selfColors = colors || null;
  code = target;
  brokerIndex = 0;
  reconnectFailures = 0;
  intentionalClose = false;
  await connectBroker();
  topic = topicFor(code);
  resubscribe();
  connected = true;
  role = 'guest';
  roomStatus = 'waiting';
  lastRemoteMsg = 0;
  remoteLeft = false;
  // wait up to 10s for hello
  return new Promise((resolve, reject) => {
    resolveJoin = resolve;
    rejectJoin = reject;
    joinWaitTimer = setTimeout(() => {
      if (resolveJoin) {
        resolveJoin = null; rejectJoin = null;
        cleanup();
        reject(new Error('NO_ANSWER'));
      }
    }, 15000);
    // publish own state 10/s
    publishTimer = setInterval(publishState, 100);
    // heartbeat check
    startHeartbeat();
    setupVisibility();
    // publish an initial state to signal presence
    setTimeout(publishState, 50);
    if (onConnectCallback) try { onConnectCallback(); } catch {}
  });
}

export function getRoom(roomId, pid) {
  // host maybe send hello already handled; ensure host sends hello when guest present
  if (role === 'host' && remoteInfo && !roomSeed) {
    publishHello();
  }
  const members = [{ pid: selfPid, country: selfCountry, colors: selfColors, score: 0, depth: 0, chain: 0, energy: 100, alive: true, row: 0, col: 3 }];
  // patch self from lastPayload
  if (lastPayload) {
    members[0].score = lastPayload.score || 0;
    members[0].depth = lastPayload.depth || 0;
    members[0].chain = lastPayload.chain || 0;
    members[0].energy = (lastPayload.energy == null ? 100 : lastPayload.energy);
    members[0].alive = lastPayload.alive !== false;
    members[0].row = lastPayload.row || 0;
    members[0].col = lastPayload.col || 3;
    if (lastPayload.colors) members[0].colors = lastPayload.colors;
    if (lastPayload.ghost !== undefined) members[0].ghost = !!lastPayload.ghost;
  }
  if (remoteInfo) {
    const ru = remoteUpdate || {};
    members.push({ pid: remoteInfo.pid, country: remoteInfo.country, colors: ru.colors || remoteInfo.colors || null, score: ru.score || 0, depth: ru.depth || 0, chain: ru.chain || 0, energy: (ru.energy == null ? 100 : ru.energy), alive: ru.alive !== false, row: ru.row || 0, col: ru.col || 3, ghost: !!ru.ghost });
  }
  return { room: { status: roomStatus, createdAt, startedAt: roomStartedAt, seed: roomSeed }, members, remoteLeft, connected };
}

export function updateRoom(payload) {
  lastPayload = payload || lastPayload;
  publishState();
  return { ok: true };
}

export function sendBye() { publishBye(); }

export function getCode() { return code; }
export function getRole() { return role; }
export function isConnected() { return connected; }
export function getRoomStatus() { return roomStatus; }
export function hasRemote() { return !!remoteInfo; }
export function getRemoteLeft() { return remoteLeft; }
export function getLastRemoteMsg() { return lastRemoteMsg; }
export function hasGuestJoined() { return guestJoined; }
export function hasHostSeen() { return hostSeen; }
export function normalizeJoinCode(v) { return normalizeCode(v); }