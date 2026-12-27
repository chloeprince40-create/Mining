// VEIN 2.0 design tokens. One source for CSS variables, canvas colours and the UI kit.
// Keep every colour in this file. Do not add colours outside this palette without a named token.

export const COLORS = Object.freeze({
  bg: '#101311',
  bgDeep: '#090C0B',
  surface: '#1B211D',
  surfaceRaised: '#252D27',
  border: '#354238',
  primary: '#8CCB76',
  primaryBright: '#B6E58E',
  gold: '#F3C66A',
  crystal: '#75C8E8',
  epic: '#B69AE8',
  legendary: '#F19A56',
  text: '#F1F1E9',
  text2: '#A3ADA4',
  textOff: '#68736B',
  danger: '#E47770',
});

// Rarity colours are the same in every screen, card and badge.
export const RARITY = Object.freeze({
  common: COLORS.text2,
  uncommon: COLORS.primary,
  rare: COLORS.crystal,
  epic: COLORS.epic,
  legendary: COLORS.legendary,
});

export const FONTS = Object.freeze({
  heading: '"Arial Narrow","Roboto Condensed",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif',
  body: 'system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif',
});

export const TYPE = Object.freeze({
  screenTitle: 28,
  sectionTitle: 20,
  cardTitle: 16,
  body: 14,
  label: 12,
  score: 36,
  balance: 15,
});

export const LAYOUT = Object.freeze({
  space: 4,          // spacing scale: 4, 8, 12, 16, 20, 24
  margin: 16,
  radiusCard: 16,
  radiusSmall: 12,
  touch: 48,
  maxWidth: 480,
});

export const MOTION = Object.freeze({
  fast: 120,
  normal: 180,
  slow: 250,
  reveal: 650,
});

// Canvas palette. Renderer code reads these values instead of local hex strings.
// gemShades are named tokens (light/dark shades) derived from the palette.
export const CANVAS = Object.freeze({
  bg: COLORS.bg,
  cave: COLORS.bgDeep,
  gold: COLORS.gold,
  gems: [COLORS.danger, COLORS.crystal, COLORS.gold, COLORS.primary],
  highlight: COLORS.primaryBright,
  danger: COLORS.danger,
  crystal: COLORS.crystal,
  gemShades: [
    { fill: COLORS.danger, light: '#F19A56', dark: '#8A4038', glow: 'rgba(228,119,112,0.50)', shape: 'ruby' },
    { fill: COLORS.crystal, light: '#B6E58E', dark: '#3C7890', glow: 'rgba(117,200,232,0.50)', shape: 'sapphire' },
  ],
});

export function tokensCss() {
  const c = COLORS;
  return [
    ':root{',
    `--v-bg:${c.bg};--v-bg-deep:${c.bgDeep};--v-surface:${c.surface};--v-surface-raised:${c.surfaceRaised};--v-border:${c.border};`,
    `--v-primary:${c.primary};--v-primary-bright:${c.primaryBright};--v-gold:${c.gold};--v-crystal:${c.crystal};--v-epic:${c.epic};--v-legendary:${c.legendary};`,
    `--v-text:${c.text};--v-text-2:${c.text2};--v-text-off:${c.textOff};--v-danger:${c.danger};`,
    `--v-rarity-common:${RARITY.common};--v-rarity-uncommon:${RARITY.uncommon};--v-rarity-rare:${RARITY.rare};--v-rarity-epic:${RARITY.epic};--v-rarity-legendary:${RARITY.legendary};`,
    `--v-font-head:${FONTS.heading};--v-font-body:${FONTS.body};`,
    `--v-space-1:${LAYOUT.space}px;--v-space-2:${LAYOUT.space * 2}px;--v-space-3:${LAYOUT.space * 3}px;--v-space-4:${LAYOUT.space * 4}px;--v-space-5:${LAYOUT.space * 5}px;--v-space-6:${LAYOUT.space * 6}px;`,
    `--v-margin:${LAYOUT.margin}px;--v-radius-card:${LAYOUT.radiusCard}px;--v-radius-sm:${LAYOUT.radiusSmall}px;--v-touch:${LAYOUT.touch}px;--v-max:${LAYOUT.maxWidth}px;`,
    `--v-motion-fast:${MOTION.fast}ms;--v-motion:${MOTION.normal}ms;--v-motion-slow:${MOTION.slow}ms;--v-motion-reveal:${MOTION.reveal}ms;`,
    // Legacy variable names now point to the 2.0 palette so old CSS uses the tokens.
    `--bg:var(--v-bg);--bg2:var(--v-bg-deep);--panel:var(--v-surface);--panel2:var(--v-surface-raised);--accent:var(--v-primary);--gold:var(--v-gold);--gold2:var(--v-primary-bright);--blue:var(--v-crystal);--green:var(--v-primary);--danger:var(--v-danger);--text:var(--v-text);--muted:var(--v-text-2);--line:var(--v-border);`,
    `--shadow:0 10px 24px rgba(0,0,0,.42);--radius:var(--v-radius-card);`,
    '}',
  ].join('');
}
