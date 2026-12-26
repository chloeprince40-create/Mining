import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/engine/config.js';
import { awardTiers } from '../src/engine/tiers.js';

test('first tier unlocks at 105 m', () => {
  const game = { state: { depth: 105 / CONFIG.metersPerRow, over: false }, maxTierThisRun: -1 };
  const S = { unlocks: [], bestTier: 0, record: { bestScore: 0, bestDepth: 0, bestChain: 0, vsWins: 0, vsLosses: 0, bestTier: 0 } };
  const awarded = awardTiers(game, S, CONFIG);
  assert.ok(awarded.includes(0));
  assert.ok((S.unlocks || []).includes(CONFIG.tiers[0].skin));
  assert.equal(S.bestTier, 1);
});

test('crossing two tiers in one go grants both', () => {
  const game = { state: { depth: 250 / CONFIG.metersPerRow, over: false }, maxTierThisRun: -1 };
  const S = { unlocks: [], bestTier: 0, record: { bestScore: 0, bestDepth: 0, bestChain: 0, vsWins: 0, vsLosses: 0, bestTier: 0 } };
  const awarded = awardTiers(game, S, CONFIG);
  assert.ok(awarded.includes(0));
  assert.ok(awarded.includes(1));
});