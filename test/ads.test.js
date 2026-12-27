import assert from 'node:assert/strict';
import test from 'node:test';
import * as ads from '../src/app/ads.js';
import { CONFIG } from '../src/engine/config.js';

test('ads: unavailable with flag off and showRewarded changes nothing', async () => {
  assert.equal(CONFIG.ads.enabled, false);
  assert.equal(ads.isAvailable(), false);
  const r = await ads.showRewarded('daily');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'unavailable');
});
