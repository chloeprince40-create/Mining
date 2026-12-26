// Shared-mine board sync. Runs over MQTT on a topic keyed by the room id.
// The host is the authority: guests send op requests, the host assigns a
// sequence number and broadcasts the canonical op. Clients ignore stale or
// duplicate sequence numbers.
import { mqttReady } from './mqttLoad.js';
let client = null;
let connected = false;
let role = 'guest';
let roomId = null;
let selfPid = null;
let topic = null;
let seq = 0;       // host: next sequence number to assign
let lastSeq = 0;  // guest: last applied sequence number
let onOpCb = null;
let brokerIndex = 0;

const brokers = ['wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];

export function onOp(cb) { onOpCb = cb; }

function handleMsg(msg) {
  if (!msg || typeof msg !== 'object') return;
  // Host: a guest asks to change the board. Apply it, then broadcast with a seq.
  if (msg.t === 'opReq' && role === 'host') {
    if (onOpCb) { try { onOpCb(msg.op); } catch {} }
    seq += 1;
    lastSeq = seq;
    const out = { t: 'op', seq, pid: msg.pid, op: msg.op };
    try { if (client && connected && topic) client.publish(topic, JSON.stringify(out), { qos: 0 }); } catch {}
    return;
  }
  if (msg.t !== 'op') return;
  // Ignore our own broadcasts (already applied locally).
  if (msg.pid && msg.pid === selfPid) {
    if (typeof msg.seq === 'number' && msg.seq > lastSeq) lastSeq = msg.seq;
    return;
  }
  // Stale or duplicate.
  if (typeof msg.seq === 'number' && msg.seq <= lastSeq) return;
  if (role === 'host') {
    // Host already applied opReq; only track the sequence.
    if (typeof msg.seq === 'number') lastSeq = Math.max(lastSeq, msg.seq);
    return;
  }
  if (onOpCb) { try { onOpCb(msg.op); } catch {} }
  if (typeof msg.seq === 'number') lastSeq = Math.max(lastSeq, msg.seq);
}

function connectBroker() {
  if (client && client.connected) { connected = true; return Promise.resolve(); }
  if (typeof mqtt === 'undefined') return mqttReady().then(() => connectBroker());
  return new Promise((resolve, reject) => {
    const url = brokers[brokerIndex % brokers.length];
    let c = null;
    try { c = mqtt.connect(url, { clean: true, reconnectPeriod: 2000, connectTimeout: 10000 }); }
    catch (e) { brokerIndex++; reject(e); return; }
    let done = false;
    const to = setTimeout(() => {
      if (done) return; done = true;
      try { c.end(true); } catch {}
      brokerIndex++;
      reject(new Error('BROKER_FAIL'));
    }, 12000);
    c.on('connect', () => {
      if (done) return; done = true; clearTimeout(to);
      client = c; connected = true; brokerIndex = 0;
      if (topic) { try { c.subscribe(topic, { qos: 0 }); } catch {} }
      c.on('message', (t, payload) => {
        let m = null;
        try { m = JSON.parse(payload.toString()); } catch {}
        handleMsg(m);
      });
      c.on('close', () => { connected = false; });
      c.on('error', () => { connected = false; });
      resolve();
    });
    c.on('error', () => {
      if (done) return; done = true; clearTimeout(to);
      try { c.end(true); } catch {}
      brokerIndex++;
      reject(new Error('BROKER_FAIL'));
    });
  });
}

export async function connect(rid, r, pid) {
  disconnect();
  roomId = rid; role = r || 'guest'; selfPid = pid;
  topic = 'vein/board/' + String(rid || '');
  seq = 0; lastSeq = 0;
  await connectBroker();
  if (client && connected && topic) { try { client.subscribe(topic, { qos: 0 }); } catch {} }
}

export function disconnect() {
  try { if (client) client.end(true); } catch {}
  client = null; connected = false;
  roomId = null; topic = null; seq = 0; lastSeq = 0;
}

export function emit(op) {
  if (!connected || !client || !topic || !op) return;
  if (role === 'host') {
    seq += 1; lastSeq = seq;
    const msg = { t: 'op', seq, pid: selfPid, op };
    try { client.publish(topic, JSON.stringify(msg), { qos: 0 }); } catch {}
  } else {
    const msg = { t: 'opReq', pid: selfPid, op };
    try { client.publish(topic, JSON.stringify(msg), { qos: 0 }); } catch {}
  }
}

export function isConnected() { return connected; }
export function getRole() { return role; }