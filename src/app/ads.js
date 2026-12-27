import { CONFIG } from '../engine/config.js';

export function isAvailable() {
  return !!(CONFIG && CONFIG.ads && CONFIG.ads.enabled === true && CONFIG.ads.provider);
}

export function showRewarded(slot) {
  return new Promise((resolve) => {
    if (!isAvailable()) {
      resolve({ ok: false, reason: 'unavailable' });
      return;
    }
    // Scaffold only: no SDK is wired. A real provider would show here.
    resolve({ ok: false, reason: 'not-implemented' });
  });
}

export function adOfferShown() {
  // Hook for analytics; only called when an offer is really displayed.
}
