// Central feature flags for VEIN 2.0. No ad code exists yet; rewardedAds stays false.
export const FEATURES = Object.freeze({
  rewardedAds: false,
  missions: false,
  workshop: false,
  collection: false,
  achievements: false,
  weekly: false,
});

export function isEnabled(name) {
  return FEATURES[name] === true;
}
