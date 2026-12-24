// Multiplayer over MQTT (WebSocket). No backend of ours, no WebRTC/TURN.
// Works on any network: both clients connect to a public MQTT broker and
// exchange state on a topic keyed by the 5-character code.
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
let lastMsgType = null;
let lastMsgPid = null;
let publishCount = 0;
let receiveCount = 0;
let publishTimer = null;
let heartbeatTimer = null;
let helloTimer = null;
let joinWaitTimer = null;
let resolveJoin = null;
let rejectJoin = null;

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function genCode() {
  let c = '';
  for (let i = 0; i < 5; i++) c += CHARS[Math.floor(Math.random() * CHARS.length)];
  return c;
}

export function isAvailable() {
  return typeof mqtt !== 'undefined';
}

export function mpEnabled() {
  return isAvailable();
}

export function onRemoteLeave(cb) { onLeaveCallback = cb; }
export function onConnect(cb) { onConnectCallback = cb; }

function cleanup() {
  try { if (publishTimer) clearInterval(publishTimer); } catch {}
  try { if (heartbeatTimer) clearInterval(heartbeatTimer); } catch {}
  try { if (helloTimer) clearInterval(helloTimer); } catch {}
  try { if (joinWaitTimer) clearTimeout(joinWaitTimer); } catch {}
  publishTimer = null; heartbeatTimer = null; helloTimer = null; joinWaitTimer = null;
  try { if (client) client.end(true); } catch {}
  client = null;
  connected = false;
}

export function cancel() {
  try { publishBye(); } catch {}
  cleanup();
  code = null; remoteInfo = null; remoteUpdate = null; remoteLeft = false;
  roomStatus = 'waiting'; roomSeed = null; roomStartedAt = null;
  resolveJoin = null; rejectJoin = null;
}

function topicFor(c) { return 'vein/mp/' + c; }

function publish(obj) {
  if (!client || !connected || !topic) return;
  publishCount++;
  try { client.publish(topic, JSON.stringify(obj), { qos: 0 }); } catch {}
}

function publishBye() {
  publish({ t: 'bye', pid: selfPid });
}

function publishState() {
  if (!lastPayload) {
    lastPayload = { score: 0, depth: 0, chain: 0, alive: true, row: 0, col: 3 };
  }
      publish({ t: 'state', pid: selfPid, country: selfCountry, colors: selfColors, score: lastPayload.score, depth: lastPayload.depth, chain: lastPayload.chain, alive: lastPayload.alive, row: lastPayload.row, col: lastPayload.col, ghost: lastPayload.ghost });
}

function publishHello() {
  if (!code || role !== 'host' || roomSeed || !remoteInfo) return;
  roomSeed = 'vein1|mp|' + code;
  roomStartedAt = Date.now() + 1500;
  roomStatus = 'playing';
  publish({ t: 'hello', pid: selfPid, seed: roomSeed, startedAt: roomStartedAt, host: { pid: selfPid, country: selfCountry, colors: selfColors } });
}

function handleMsg(msg) {
  if (!msg || typeof msg !== 'object') return;
  lastMsgType = msg.t || null;
  lastMsgPid = msg.pid || null;
  if (msg.pid && msg.pid === selfPid) return; // ignore own (incl. echoed hello)
  lastRemoteMsg = Date.now();
  if (msg.t === 'host' && role === 'guest') {
    // host is alive; make sure it sees us
    try { publishState(); } catch {}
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
    if (resolveJoin) { try { resolveJoin({ ok: true, roomId: code, status: 'playing', startedAt: roomStartedAt }); } catch {} resolveJoin = null; rejectJoin = null; if (joinWaitTimer) { clearTimeout(joinWaitTimer); joinWaitTimer = null; } }
    return;
  }
  if (msg.t === 'state') {
    if (!remoteInfo) remoteInfo = { pid: msg.pid, country: msg.country, colors: msg.colors || null };
    else { remoteInfo.pid = msg.pid; remoteInfo.country = msg.country; if (msg.colors) remoteInfo.colors = msg.colors; }
    remoteUpdate = { score: msg.score, depth: msg.depth, chain: msg.chain, alive: msg.alive, row: msg.row, col: msg.col, colors: msg.colors || (remoteInfo && remoteInfo.colors) || null, ghost: !!msg.ghost };
    // host: guest present -> publish hello (beacon handles repeats)
    if (role === 'host' && !roomSeed) {
      publishHello();
    }
  }
}

function connectBroker() {
  return new Promise((resolve, reject) => {
    if (brokerIndex >= brokers.length) { reject(new Error('BROKER_FAIL')); return; }
    const url = brokers[brokerIndex];
    let c;
    try { c = mqtt.connect(url, { clean: true, reconnectPeriod: 0, connectTimeout: 8000 }); } catch (e) { brokerIndex++; resolve(connectBroker()); return; }
    let done = false;
    const to = setTimeout(() => {
      if (done) return; done = true;
      try { c.end(true); } catch {}
      brokerIndex++;
      connectBroker().then(resolve).catch(reject);
    }, 9000);
    c.on('connect', () => {
      if (done) return; done = true; clearTimeout(to);
      client = c;
      client.on('message', (t, payload) => {
        receiveCount++;
        let m = null;
        try { m = JSON.parse(payload.toString()); } catch {}
        handleMsg(m);
      });
      resolve();
    });
    c.on('error', () => {
      if (done) return; done = true; clearTimeout(to);
      try { c.end(true); } catch {}
      brokerIndex++;
      connectBroker().then(resolve).catch(reject);
    });
  });
}

export async function createRoom(pid, country, colors) {
  cancel();
  selfPid = pid; selfCountry = country;
  selfColors = colors || null;
  code = genCode();
  createdAt = Date.now();
  brokerIndex = 0;
  await connectBroker();
  topic = topicFor(code);
  client.subscribe(topic, { qos: 0 });
  connected = true;
  role = 'host';
  roomStatus = 'waiting';
  // publish a host beacon periodically; the guest uses it to (re)send its state
  helloTimer = setInterval(() => {
    if (role === 'host' && !roomSeed) {
      publish({ t: 'host', pid: selfPid, country: selfCountry, colors: selfColors });
      if (remoteInfo) publishHello();
    }
  }, 500);
  // publish own state 10/s
  publishTimer = setInterval(publishState, 100);
  // heartbeat check
  heartbeatTimer = setInterval(() => {
    if (role === 'host' && remoteInfo && lastRemoteMsg && Date.now() - lastRemoteMsg > 20000) {
      if (!remoteLeft) { remoteLeft = true; connected = false; if (onLeaveCallback) try { onLeaveCallback(); } catch {} }
    }
  }, 1000);
  if (onConnectCallback) try { onConnectCallback(); } catch {}
  return { ok: true, roomId: code, code, status: 'waiting' };
}

export async function joinRoom(codeArg, pid, country, colors) {
  cancel();
  const target = String(codeArg || '').trim().toUpperCase();
  if (!target) throw new Error('NO_CODE');
  selfPid = pid; selfCountry = country;
  selfColors = colors || null;
  code = target;
  brokerIndex = 0;
  await connectBroker();
  topic = topicFor(code);
  client.subscribe(topic, { qos: 0 });
  connected = true;
  role = 'guest';
  roomStatus = 'waiting';
  lastRemoteMsg = 0;
  // wait up to 20s for hello
  return new Promise((resolve, reject) => {
    resolveJoin = resolve;
    rejectJoin = reject;
    joinWaitTimer = setTimeout(() => {
      if (resolveJoin) {
        resolveJoin = null; rejectJoin = null;
        cleanup();
        reject(new Error('NO_ANSWER'));
      }
    }, 20000);
    // publish own state 10/s
    publishTimer = setInterval(publishState, 100);
    // heartbeat check
    heartbeatTimer = setInterval(() => {
      if (role === 'guest' && lastRemoteMsg && Date.now() - lastRemoteMsg > 20000) {
        if (!remoteLeft) { remoteLeft = true; connected = false; if (onLeaveCallback) try { onLeaveCallback(); } catch {} }
      }
    }, 1000);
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
  const members = [{ pid: selfPid, country: selfCountry, colors: selfColors, score: 0, depth: 0, chain: 0, alive: true, row: 0, col: 3 }];
  // patch self from lastPayload
  if (lastPayload) {
    members[0].score = lastPayload.score || 0;
    members[0].depth = lastPayload.depth || 0;
    members[0].chain = lastPayload.chain || 0;
    members[0].alive = lastPayload.alive !== false;
    members[0].row = lastPayload.row || 0;
    members[0].col = lastPayload.col || 3;
    if (lastPayload.colors) members[0].colors = lastPayload.colors;
  }
  if (remoteInfo) {
    const ru = remoteUpdate || {};
    members.push({ pid: remoteInfo.pid, country: remoteInfo.country, colors: ru.colors || remoteInfo.colors || null, score: ru.score || 0, depth: ru.depth || 0, chain: ru.chain || 0, alive: ru.alive !== false, row: ru.row || 0, col: ru.col || 3, ghost: !!ru.ghost });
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
export function getLastMsg() { return { type: lastMsgType, pid: lastMsgPid }; }
export function getPublishCount() { return publishCount; }
export function getReceiveCount() { return receiveCount; }
export function getBrokerIndex() { return brokerIndex; }
export function getBrokerUrl() { return brokers[brokerIndex] || null; }
export function getTopic() { return topic; }
export function getRemoteLeft() { return remoteLeft; }
export function getLastRemoteMsg() { return lastRemoteMsg; }
