import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBeatLink, parseBeatLink } from '../src/app/beatrun.js';

test('build and parse beat link', () => {
  const link = buildBeatLink({ origin: 'https://example.com', score: 273, date: '2026-12-26' });
  const parsed = parseBeatLink(new URL(link).search);
  assert.equal(parsed.score, 273);
  assert.equal(parsed.date, '2026-12-26');
});

test('parse invalid returns null', () => {
  assert.equal(parseBeatLink(''), null);
  assert.equal(parseBeatLink('?beat=abc&date=2026-12-26'), null);
});