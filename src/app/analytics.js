// First-party, cookie-free funnel events. Batches to /api/event; never blocks gameplay.
import * as net from './net.js';

const MAX_BATCH = 20;
const queue = [];
let playerId = null;
let timer = null;
let installed = false;

function flush(keepalive = false) {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!queue.length) return;
  const batch = queue.splice(0, MAX_BATCH);
  try {
    // sendBeacon survives pagehide; regular batched fetch handles the rest.
    if (keepalive && net.hasBackend() && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      const body = JSON.stringify({ pid: playerId, events: batch });
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon(net.API.event, blob)) {
        if (queue.length) schedule();
        return;
      }
    }
    const p = net.sendEvents(batch, playerId);
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {}
  if (queue.length) schedule();
}

function schedule() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    flush();
  }, 4000);
  // Do not keep Node test processes alive for a pending flush.
  if (timer && typeof timer.unref === 'function') timer.unref();
}

export function init(pid) {
  playerId = typeof pid === 'string' ? pid : null;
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
    if (props && typeof props === 'object') ev.props = props;
    queue.push(ev);
    if (queue.length >= MAX_BATCH) flush();
    else schedule();
  } catch {}
}

export function pendingCount() {
  return queue.length;
}
