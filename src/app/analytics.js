// First-party, cookie-free funnel events. Batches to /api/events; never blocks gameplay.
import * as net from './net.js';

const MAX_BATCH = 20;
const MAX_QUEUE = 100;
const RETRY_DELAY = 500;
const queue = [];
let playerId = null;
let sessionId = null;
let timer = null;
let installed = false;
let retryTimer = null;

function makeSessionId() {
  try {
    if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  } catch {}
  return 's-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function flush(keepalive = false) {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!queue.length) return;
  const batch = queue.splice(0, MAX_BATCH);
  const send = () => {
    try {
      const p = net.sendEvents(batch, playerId, sessionId);
      if (p && typeof p.then === 'function') {
        p.then(() => {}).catch(() => {
          // Retry once, then drop.
          if (retryTimer) return;
          retryTimer = setTimeout(() => {
            retryTimer = null;
            try {
              const p2 = net.sendEvents(batch, playerId, sessionId);
              if (p2 && typeof p2.catch === 'function') p2.catch(() => {});
            } catch {}
          }, RETRY_DELAY);
          if (retryTimer && typeof retryTimer.unref === 'function') retryTimer.unref();
        });
      }
    } catch {}
  };
  try {
    if (keepalive && net.hasBackend() && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      const body = JSON.stringify({ pid: playerId, sessionId, events: batch });
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon(net.API.events || net.API.event, blob)) {
        if (queue.length) schedule();
        return;
      }
    }
  } catch {}
  send();
  if (queue.length) schedule();
}

function schedule() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    flush();
  }, 4000);
  if (timer && typeof timer.unref === 'function') timer.unref();
}

export function init(pid) {
  playerId = typeof pid === 'string' ? pid : null;
  if (!sessionId) sessionId = makeSessionId();
  if (installed) return;
  installed = true;
  try {
    window.addEventListener('pagehide', () => flush(true));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush(true);
    });
  } catch {}
}

export function track(name, props) {
  if (typeof name !== 'string' || !/^[a-z][a-z0-9_]{1,39}$/.test(name)) return;
  try {
    const ev = { name };
    if (props && typeof props === 'object' && !Array.isArray(props)) ev.props = props;
    while (queue.length >= MAX_QUEUE) queue.shift();
    queue.push(ev);
    if (queue.length >= MAX_BATCH) flush();
    else schedule();
  } catch {}
}

export function flushPublic() { return flush(); }
export { flush };
export function pendingCount() {
  return queue.length;
}

export function getSessionId() {
  if (!sessionId) sessionId = makeSessionId();
  return sessionId;
}