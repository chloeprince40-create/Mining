import test from 'node:test';
import assert from 'node:assert/strict';
import * as net from '../src/app/net.js';

test('config fetch fails once, then succeeds, and multiplayer still uses the Worker relay', async () => {
  net.setBackend(true);
  net.applyConfig({ features: { mp: false } });

  let calls = 0;
  const originalFetch = global.fetch;
  global.fetch = async () => {
    calls++;
    if (calls === 1) {
      return { ok: false, status: 500, json: async () => ({}) };
    }
    return { ok: true, status: 200, json: async () => ({ features: { mp: true } }) };
  };

  try {
    const cfg = await net.fetchConfig();
    assert.ok(cfg, 'fetchConfig should succeed after retry');
    assert.equal(calls, 2, 'fetchConfig should retry after one failure');
    assert.equal(net.hasBackend(), true, 'backend should stay enabled');
    assert.equal(net.mpEnabled(), true, 'multiplayer should be enabled');
    assert.equal(net.relayEnabled(), true, 'Worker relay should be used');
  } finally {
    global.fetch = originalFetch;
  }
});
