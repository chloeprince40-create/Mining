// Pure tier-award helper. Returns the list of tier indices newly reached.
export function awardTiers(game, S, CONFIG) {
  const awarded = [];
  if (!game || !game.state || game.state.over) return awarded;
  const meters = (game.state.depth || 0) * (CONFIG.metersPerRow || 1);
  const tiers = CONFIG.tiers || [];
  if (!S) return awarded;
  if (!Array.isArray(S.unlocks)) S.unlocks = [];
  if (!S.record || typeof S.record !== 'object') {
    S.record = { bestScore: 0, bestDepth: 0, bestChain: 0, vsWins: 0, vsLosses: 0, bestTier: 0 };
  }
  for (let i = 0; i < tiers.length; i++) {
    if (meters >= tiers[i].m && i > (game.maxTierThisRun == null ? -1 : game.maxTierThisRun)) {
      game.maxTierThisRun = i;
      awarded.push(i);
      if (!S.unlocks.includes(tiers[i].skin)) S.unlocks.push(tiers[i].skin);
      S.bestTier = Math.max(Number(S.bestTier) || 0, i + 1);
      S.record.bestTier = Math.max(Number(S.record.bestTier) || 0, i + 1);
    }
  }
  if (game.maxTierThisRun == null) game.maxTierThisRun = -1;
  return awarded;
}