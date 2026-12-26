import test from 'node:test';
import assert from 'node:assert/strict';
import { addPending, flushPending } from '../src/app/pending.js';

const payload = (runId, extra = {}) => ({
  date: '2026-12-26',
  pid: '11111111-1111-4111-8111-111111111111',
  salt: 0,
  runId,
  moves: '4.Cp',
  pulls: [],
  ruleVersion: 76,
  ...extra,
});

const staleError = () => Object.assign(new Error('STALE_SALT'), { status: 409, data: { error: 'STALE_SALT' } });

test('addPending queues a run once and ignores invalid entries', () => {
  const list = [];
  addPending(list, payload('run-aaaaaaaa'));
  addPending(list, payload('run-aaaaaaaa'));
  addPending(list, payload('run-bbbbbbbb'));
  addPending(list, null);
  assert.equal(list.length, 2);
  assert.deepEqual(list.map((p) => p.runId), ['run-aaaaaaaa', 'run-bbbbbbbb']);
});

test('offline queue flush sends queued runs with the current rule version', async () => {
  const sent = [];
  const submitted = [];
  const { remaining, stale } = await flushPending({
    pending: [payload('run-offline-1'), payload('run-offline-2', { ruleVersion: 77 })],
    ruleVersion: 77,
    submit: async (p) => {
      sent.push(p);
      return { ok: true, score: 10, duplicate: false };
    },
    onSubmitted: (p, res) => submitted.push({ runId: p.runId, score: res.score }),
    isStaleError: () => false,
  });
  assert.equal(sent.length, 2);
  assert.equal(sent[0].ruleVersion, 77, 'old rule version is upgraded before sending');
  assert.equal(sent[1].ruleVersion, 77);
  assert.equal(remaining.length, 0);
  assert.equal(stale, null);
  assert.deepEqual(submitted, [
    { runId: 'run-offline-1', score: 10 },
    { runId: 'run-offline-2', score: 10 },
  ]);
});

test('offline queue flush keeps runs when the network is still down or fails', async () => {
  const offline = await flushPending({
    pending: [payload('run-still-offline')],
    ruleVersion: 77,
    submit: async () => ({ ok: false, offline: true }),
    isStaleError: () => false,
  });
  assert.equal(offline.remaining.length, 1);
  assert.equal(offline.remaining[0].runId, 'run-still-offline');
  assert.equal(offline.remaining[0].ruleVersion, 77);

  const networkError = Object.assign(new Error('Failed to fetch'), {});
  const down = await flushPending({
    pending: [payload('run-network')],
    ruleVersion: 77,
    submit: async () => { throw networkError; },
    isStaleError: () => false,
  });
  assert.equal(down.remaining.length, 1);

  const serverError = Object.assign(new Error('SERVER'), { status: 503 });
  const busy = await flushPending({
    pending: [payload('run-server')],
    ruleVersion: 77,
    submit: async () => { throw serverError; },
    isStaleError: () => false,
  });
  assert.equal(busy.remaining.length, 1);

  const rateLimited = Object.assign(new Error('RATE_LIMITED'), { status: 429 });
  const later = await flushPending({
    pending: [payload('run-429')],
    ruleVersion: 77,
    submit: async () => { throw rateLimited; },
    isStaleError: () => false,
  });
  assert.equal(later.remaining.length, 1, '429 is retried later');
});

test('offline queue flush drops permanent errors and flags stale rules', async () => {
  const rejected = Object.assign(new Error('INVALID_MOVES'), { status: 400, data: { error: 'INVALID_MOVES' } });
  const bad = await flushPending({
    pending: [payload('run-bad')],
    ruleVersion: 77,
    submit: async () => { throw rejected; },
    isStaleError: () => false,
  });
  assert.equal(bad.remaining.length, 0, '400 errors are not retried forever');
  assert.equal(bad.stale, null);

  const mixed = await flushPending({
    pending: [payload('run-stale'), payload('run-ok')],
    ruleVersion: 77,
    submit: async (p) => {
      if (p.runId === 'run-stale') throw staleError();
      return { ok: true, score: 5, duplicate: false };
    },
    isStaleError: (e) => !!(e && e.status === 409 && e.data && e.data.error === 'STALE_SALT'),
  });
  assert.equal(mixed.remaining.length, 0);
  assert.ok(mixed.stale, 'stale error is reported so the app can ask for a refresh');
  assert.equal(mixed.stale.status, 409);
});
