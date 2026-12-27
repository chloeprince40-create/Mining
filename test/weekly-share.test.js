import assert from 'node:assert/strict';
import test from 'node:test';
import { competitionHtml } from '../src/app/competitionView.js';

test('weekly share: action present when verified score exists', () => {
  const html = competitionHtml({ tab: 'weekly', weekly: { status: 'ready', period: '2026-W01', me: { best: 100, depth: 50, rank: 1 }, entries: [], local: { period: '2026-W01', best: 100, depth: 50 } } });
  assert.match(html, /data-comp-share/);
});
