// Original VEIN 2.0 SVG icon set. One place, one style: 24x24, stroke 2, round caps.
// No emoji and no external icon files. ui.icon() uses this set.

const BASE_ICONS = {
  // VEIN 2.0 required set
  pickaxe: '<path d="M5 19l7-7"/><path d="M4 10c4-4 10-5 15-3"/><path d="M10 4c4-2 8-1 11 1"/><path d="M14 12l6 6"/>',
  battery: '<rect x="3" y="7" width="15" height="10" rx="2"/><path d="M21 10v4"/><path d="M8 10v4M12 10v4"/>',
  chest: '<path d="M4 10h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9z"/><path d="M4 10l2-5h12l2 5"/><path d="M4 13h16"/><rect x="10" y="11" width="4" height="4" rx="1"/>',
  gems: '<path d="M7 4h10l4 6-9 10L3 10l4-6z"/><path d="M3 10h18"/><path d="M9 4l-1 6 4 10 4-10-1-6"/>',
  rocks: '<path d="M2 20l4-8 4 3 3-9 4 8 5-4v10z"/><path d="M12 17l2-5 2 3"/>',
  hazard: '<path d="M12 3l10 17H2L12 3z"/><path d="M12 9v5"/><circle cx="12" cy="17" r=".6" fill="currentColor"/>',
  zone: '<path d="M4 6l8-3 8 3v12l-8 3-8-3V6z"/><path d="M12 3v18"/><path d="M4 11l8 3 8-3"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10"/><path d="M9 9.5c.8-1 5-1.2 5 .8 0 2.2-5 1-5 3.2 0 2 4.2 1.8 5 .8"/>',
  crystal: '<path d="M12 2l5 6-5 14L7 8l5-6z"/><path d="M7 8h10"/><path d="M12 2v20"/>',
  upgrades: '<path d="M12 20V6"/><path d="M6 12l6-6 6 6"/><path d="M5 20h14"/>',
  missions: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6"/>',
  achievements: '<circle cx="12" cy="9" r="5"/><path d="M8 13l-2 8 6-3 6 3-2-8"/><path d="M12 6.5l.9 2 2.1.2-1.6 1.4.5 2.1-1.9-1.1-1.9 1.1.5-2.1L9 8.7l2.1-.2.9-2z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.6" y1="10.7" x2="15.4" y2="6.3"/><line x1="8.6" y1="13.3" x2="15.4" y2="17.7"/>',
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  workshop: '<path d="M3 21l6-6"/><path d="M9 15l7-7-2-2-7 7H4v3h3l2-1z"/><path d="M14 4l6 6"/><path d="M12 3l3 1 5 5-2 2-5-5-1-3z"/>',
  collection: '<path d="M4 5h7v14H4z"/><path d="M13 5h7v14h-7z"/><path d="M7 9h1M16 9h1M7 13h1M16 13h1"/>',
  competition: '<path d="M8 4h8v4a4 4 0 0 1-8 0V4z"/><path d="M8 6H5a2 2 0 0 0 0 4h3M16 6h3a2 2 0 0 1 0 4h-3"/><path d="M12 12v4M8 20h8M10 16h4"/>',

  // Existing app icons (same style, kept so ui.icon() keeps working)
  play: '<polygon points="7,5 19,12 7,19" fill="currentColor" stroke="none"/>',
  practice: '<polygon points="7,5 19,12 7,19" fill="currentColor" stroke="none"/><line x1="19" y1="5" x2="19" y2="19"/>',
  country: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  sound: '<path d="M3 9v6h4l5 5V4L7 9H3z"/><path d="M16 8a4 4 0 0 1 0 8"/>',
  soundOff: '<path d="M3 9v6h4l5 5V4L7 9H3z"/><line x1="18" y1="6" x2="23" y2="18"/>',
  vibe: '<path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>',
  vibeOff: '<path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/><line x1="4" y1="4" x2="20" y2="20"/>',
  retry: '<path d="M21 12a9 9 0 1 1-3-6.7"/><polyline points="21,3 21,9 15,9"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  flag: '<path d="M4 21V4"/><path d="M4 4h12l-2 4 2 4H4"/>',
  rock: '<path d="M3 20l4-12 5 6 4-8 5 14z"/>',
  rockfall: '<path d="M3 20l4-12 5 6 4-8 5 14z"/><path d="M6 18l2-4"/>',
  energy: '<path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z"/>',
  depth: '<path d="M12 3v18"/><path d="M8 17l4 4 4-4"/>',
  streak: '<path d="M12 2c3 4 6 7 6 11a6 6 0 0 1-12 0c0-2 1-4 2-6 1 2 2 3 3 3 0-3 0-5 1-8z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  bomb: '<circle cx="12" cy="13" r="7"/><path d="M12 6v-2"/><path d="M14 4c1 0 2-1 2-2"/><path d="M9 4c0 1 1 2 2 2"/>',
  shield: '<path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3z"/>',
  magnet: '<path d="M6 3v8a6 6 0 0 0 12 0V3"/><path d="M6 3H4M18 3h2"/><path d="M6 11h-2M18 11h2"/>',
  speed: '<path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z"/>',
  ghost: '<path d="M6 20v-8a6 6 0 0 1 12 0v8l-2-2-2 2-2-2-2 2-2-2-2 2z"/><circle cx="10" cy="11" r="1" fill="currentColor" stroke="none"/><circle cx="14" cy="11" r="1" fill="currentColor" stroke="none"/>',
  crown: '<path d="M3 18h18l-1-10-4 4-4-6-4 6-4-4-1 10z"/>',
  trophy: '<path d="M7 4h10v4a5 5 0 0 1-5 5 5 5 0 0 1-5-5V4z"/><path d="M7 6H4a2 2 0 0 0 0 4h3M17 6h3a2 2 0 0 0 0 4h-3"/><path d="M10 13v3M14 13v3M8 19h8"/>',
  medal: '<circle cx="12" cy="14" r="5"/><path d="M9 9l-2-6h10l-2 6"/>',
  tick: '<polyline points="4,12 10,18 20,6"/>',
  gem: '<polygon points="12,3 20,12 12,21 4,12"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8L12 3z"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  arrowLeft: '<path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/>',
  arrowDown: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
  arrowRight: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
  // Workshop upgrade icons (same 24x24, stroke 2, round caps style)
  lamp: '<path d="M8 3h8l2 5H6l2-5z"/><path d="M12 8v9"/><rect x="7" y="17" width="10" height="4" rx="1"/><path d="M12 1v1"/>',
  backpack: '<path d="M7 8V6a5 5 0 0 1 10 0v2"/><rect x="5" y="8" width="14" height="13" rx="3"/><path d="M9 13h6M9 17h6"/>',
  hardrock: '<path d="M3 20l4-11 5 5 4-7 5 13z"/><path d="M11 14l2-4 2 5"/><path d="M7 11l1 2M17 12l-1 2"/>',
  // Collection art icons (same 24x24, stroke 2, round caps style)
  geode: '<circle cx="12" cy="12" r="9"/><path d="M9 9l3-4 3 4-3 8-3-8z"/><path d="M6 12h12"/>',
  candle: '<path d="M12 2c2 3 3 4 3 6a3 3 0 0 1-6 0c0-2 1-3 3-6z"/><rect x="9" y="13" width="6" height="8" rx="1"/><path d="M7 21h10"/>',
  ruby: '<path d="M9 3h6l4 4v8l-4 4H9l-4-4V7l4-4z"/><path d="M9 3l3 4 3-4M5 7l7 2 7-2M5 17l7-8 7 8"/>',
  sapphire: '<path d="M12 2l6 5-6 15L6 7l6-5z"/><path d="M6 7h12M9 7l3 15 3-15"/>',
  lava: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4 0-7 1-9z"/><path d="M3 21h18"/>',
};

// Short names used in the 2.0 spec.
const ALIASES = {
  treasure: 'chest',
  rock: 'rocks',
  upgrade: 'upgrades',
  mission: 'missions',
  achievement: 'achievements',
  pause: 'pause',
  crystals: 'crystal',
  coins: 'coin',
};
export const ICONS = { ...BASE_ICONS };
for (const [alias, target] of Object.entries(ALIASES)) {
  if (!(alias in ICONS) && target in BASE_ICONS) ICONS[alias] = BASE_ICONS[target];
}
Object.freeze(ICONS);

export function hasIcon(name) {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(ICONS, name);
}

export function icon(name, size, cls) {
  const s = size || 20;
  const inner = ICONS[name] || '<circle cx="12" cy="12" r="3"/>';
  const c = cls ? ` class="${String(cls).replace(/[^a-zA-Z0-9 _-]/g, '')}"` : '';
  return `<svg${c} width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
}

// Icons named in the VEIN 2.0 order. Used by tests and the kit preview.
export const REQUIRED_ICONS = Object.freeze([
  'pickaxe', 'battery', 'chest', 'gems', 'rocks', 'hazard', 'zone', 'coin', 'crystal',
  'upgrades', 'missions', 'achievements', 'settings', 'pause', 'share', 'home',
  'workshop', 'collection', 'competition',
]);
