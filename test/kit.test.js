import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COLORS, RARITY, FONTS, tokensCss, CANVAS } from '../src/app/tokens.js';
import { ICONS, REQUIRED_ICONS, icon, hasIcon } from '../src/app/icons.js';
import * as components from '../src/app/components.js';
import { FEATURES, isEnabled } from '../src/app/features.js';

const PALETTE = {
  bg: '#101311', bgDeep: '#090C0B', surface: '#1B211D', surfaceRaised: '#252D27', border: '#354238',
  primary: '#8CCB76', primaryBright: '#B6E58E', gold: '#F3C66A', crystal: '#75C8E8',
  epic: '#B69AE8', legendary: '#F19A56', text: '#F1F1E9', text2: '#A3ADA4', textOff: '#68736B', danger: '#E47770',
};

test('tokens: palette hex values match the VEIN 2.0 order', () => {
  for (const [name, hex] of Object.entries(PALETTE)) assert.equal(COLORS[name], hex, name);
  assert.deepEqual(Object.keys(COLORS).sort(), Object.keys(PALETTE).sort(), 'no extra colours');
});

test('tokens: rarity colours use the palette and stay consistent', () => {
  assert.equal(RARITY.common, COLORS.text2);
  assert.equal(RARITY.uncommon, COLORS.primary);
  assert.equal(RARITY.rare, COLORS.crystal);
  assert.equal(RARITY.epic, COLORS.epic);
  assert.equal(RARITY.legendary, COLORS.legendary);
  assert.equal(CANVAS.gold, COLORS.gold);
  assert.equal(CANVAS.cave, COLORS.bgDeep);
});

test('tokens: CSS output has every colour, two fonts and the size tokens', () => {
  const css = tokensCss();
  for (const hex of Object.values(PALETTE)) assert.ok(css.includes(hex), 'missing ' + hex);
  assert.ok(css.includes('--v-font-head:'));
  assert.ok(css.includes('--v-font-body:'));
  assert.ok(css.includes('--v-touch:48px'));
  assert.ok(css.includes('--v-radius-card:16px'));
  assert.equal(FONTS.heading.includes('http'), false, 'no web fonts');
  assert.equal(FONTS.body.includes('http'), false, 'no web fonts');
});

test('icons: every required VEIN 2.0 icon exists as an original SVG', () => {
  for (const name of REQUIRED_ICONS) {
    assert.ok(hasIcon(name), 'missing icon: ' + name);
    const svg = icon(name, 24);
    assert.ok(svg.startsWith('<svg') && svg.includes('viewBox="0 0 24 24"'), name);
    assert.ok(svg.includes('stroke="currentColor"'), name);
  }
  // No emoji in the icon set.
  const all = Object.values(ICONS).join(' ');
  assert.equal(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(all), false);
  // Old ui.js icon names still work.
  for (const old of ['play', 'sound', 'lock', 'bomb', 'shield', 'magnet', 'crown', 'trophy', 'tick', 'gem']) {
    assert.ok(hasIcon(old), 'old icon missing: ' + old);
  }
});

test('components: kit renders every component with its class', () => {
  const html = [
    components.primaryButton({ label: 'Go', icon: 'pickaxe' }),
    components.secondaryButton({ label: 'Back' }),
    components.rewardButton({ label: 'Claim', icon: 'coin' }),
    components.dangerButton({ label: 'Delete' }),
    components.iconButton({ icon: 'settings', label: 'Settings' }),
    components.currencyDisplay({ kind: 'coins', amount: 12 }),
    components.progressBar({ value: 0.5, showValue: true }),
    components.sectionHeader({ title: 'Missions', subtitle: 'Daily' }),
    components.rewardCard({ title: 'Reward', amount: '+10', rarity: 'rare' }),
    components.missionCard({ title: 'Mission', progress: 0.5 }),
    components.upgradeCard({ title: 'Upgrade', level: 1 }),
    components.treasureCard({ title: 'Treasure', rarity: 'legendary' }),
    components.achievementCard({ title: 'Achievement', progress: 0.2 }),
    components.rarityBadge({ rarity: 'epic' }),
    components.bottomNavigation({ items: [{ id: 'home', label: 'Home', icon: 'home', active: true }] }),
    components.modal({ title: 'Pause', body: 'Paused', open: true }),
    components.toast({ text: 'Saved', kind: 'success' }),
    components.emptyState({ title: 'Empty' }),
    components.loadingState({ label: 'Loading' }),
  ].join('\n');
  for (const cls of ['v-btn--primary', 'v-btn--secondary', 'v-btn--reward', 'v-btn--danger', 'v-btn--icon',
    'v-currency', 'v-progress', 'v-section', 'v-card--reward', 'v-card--mission', 'v-card--upgrade',
    'v-card--treasure', 'v-card--achievement', 'v-badge--epic', 'v-nav', 'v-modal', 'v-toast',
    'v-empty', 'v-loading']) {
    assert.ok(html.includes(cls), 'missing class ' + cls);
  }
  assert.equal(html.includes('undefined'), false);
  assert.ok(html.includes('is-loading' ) === false);
  const loading = components.primaryButton({ label: 'Wait', loading: true });
  assert.ok(loading.includes('is-loading') && loading.includes('aria-busy="true"'));
  const disabled = components.primaryButton({ label: 'No', disabled: true });
  assert.ok(disabled.includes('disabled'));
  const showcase = components.previewShowcase();
  assert.ok(showcase.includes('v-btn--primary') && showcase.includes('v-nav'));
});

test('features: one central flag object, rewardedAds is off', () => {
  assert.equal(FEATURES.rewardedAds, false);
  assert.equal(isEnabled('rewardedAds'), false);
  assert.ok(Object.isFrozen(FEATURES));
});

test('index.html: token placeholder and kit styles are present', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('/*__VEIN_TOKENS__*/'));
  for (const id of ['veinTokens', 'vein2Foundation', 'vein2Kit', 'vein2Motion']) {
    assert.ok(html.includes('id="' + id + '"'), 'missing style ' + id);
  }
  assert.ok(html.includes('prefers-reduced-motion'));
  assert.ok(html.includes('id="kitPreview"'));
  const build = readFileSync(new URL('../scripts/build.mjs', import.meta.url), 'utf8');
  assert.ok(build.includes('tokensCss') && build.includes('/*__VEIN_TOKENS__*/'));
});
