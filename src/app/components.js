// VEIN 2.0 reusable UI kit. CSS classes live in index.html (<style id="vein2Kit">).
// Each helper returns HTML markup with a `.v-*` class. All text is plain text, escaped.
import { icon } from './icons.js';
import { RARITY } from './tokens.js';

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function attrs(o = {}) {
  const parts = [];
  if (o.id) parts.push(`id="${esc(o.id)}"`);
  if (o.cls) parts.push(`class="${esc(o.cls)}"`);
  if (o.role) parts.push(`role="${esc(o.role)}"`);
  if (o.ariaLabel) parts.push(`aria-label="${esc(o.ariaLabel)}"`);
  if (o.title) parts.push(`title="${esc(o.title)}"`);
  if (o.type) parts.push(`type="${esc(o.type)}"`);
  if (o.disabled) parts.push('disabled');
  if (o.loading) parts.push('aria-busy="true"');
  return parts.length ? ' ' + parts.join(' ') : '';
}

function btn(kind, o = {}) {
  const label = o.label == null ? '' : o.label;
  const ic = o.icon ? icon(o.icon, o.iconSize || 18) : '';
  const stateCls = (o.loading ? ' is-loading' : '') + (o.disabled ? ' is-disabled' : '') + (o.block ? ' v-btn--block' : '');
  const cls = `v-btn v-btn--${kind}${o.cls ? ' ' + o.cls : ''}${stateCls}`;
  const spinner = o.loading ? '<span class="v-spinner" aria-hidden="true"></span>' : '';
  const attrsObj = { ...o, cls, type: o.type || 'button' };
  return `<button${attrs(attrsObj)}>${spinner}${ic}<span class="v-btn__label">${esc(label)}</span></button>`;
}

export function primaryButton(o = {}) { return btn('primary', o); }
export function secondaryButton(o = {}) { return btn('secondary', o); }
export function rewardButton(o = {}) { return btn('reward', o); }
export function dangerButton(o = {}) { return btn('danger', o); }

export function iconButton(o = {}) {
  const ic = icon(o.icon || 'settings', o.iconSize || 22);
  const cls = `v-btn v-btn--icon${o.cls ? ' ' + o.cls : ''}${o.loading ? ' is-loading' : ''}${o.disabled ? ' is-disabled' : ''}${o.active ? ' is-active' : ''}`;
  return `<button${attrs({ ...o, cls, ariaLabel: o.ariaLabel || o.label || o.icon || '', type: o.type || 'button' })}>${ic}</button>`;
}

export function currencyDisplay(o = {}) {
  const kind = o.kind || 'coins';
  const iconName = o.icon || (kind === 'crystals' ? 'crystal' : kind === 'xp' ? 'star' : 'coin');
  const amount = o.amount == null ? 0 : o.amount;
  const cls = `v-currency v-currency--${esc(kind)}${o.cls ? ' ' + o.cls : ''}`;
  const label = o.label ? `<span class="v-currency__label">${esc(o.label)}</span>` : '';
  return `<span${attrs({ id: o.id, cls, title: o.title, role: 'status' })}>${label}<span class="v-currency__icon">${icon(iconName, o.iconSize || 18)}</span><span class="v-currency__value">${esc(o.text != null ? o.text : amount)}</span></span>`;
}

export function progressBar(o = {}) {
  const value = Math.max(0, Math.min(1, Number(o.value) || 0));
  const pct = Math.round(value * 1000) / 10;
  const cls = `v-progress${o.rarity ? ' v-progress--' + esc(o.rarity) : ''}${o.cls ? ' ' + o.cls : ''}`;
  return `<div${attrs({ id: o.id, cls, role: 'progressbar', ariaLabel: o.label || 'Progress' })} data-value="${pct}"><div class="v-progress__track"><div class="v-progress__fill" style="width:${pct}%"></div></div>${o.showValue ? `<span class="v-progress__value">${Math.round(value * 100)}%</span>` : ''}</div>`;
}

export function sectionHeader(o = {}) {
  const sub = o.subtitle ? `<div class="v-section__sub">${esc(o.subtitle)}</div>` : '';
  const action = o.action ? `<div class="v-section__action">${esc(o.action)}</div>` : '';
  return `<div${attrs({ id: o.id, cls: 'v-section' + (o.cls ? ' ' + o.cls : '') })}><div class="v-section__text"><div class="v-section__title">${esc(o.title || '')}</div>${sub}</div>${action}</div>`;
}

export function rarityBadge(o = {}) {
  const rarity = RARITY[o.rarity] ? o.rarity : 'common';
  return `<span${attrs({ cls: 'v-badge v-badge--' + rarity + (o.cls ? ' ' + o.cls : ''), title: o.title })}>${esc(o.label || rarity)}</span>`;
}

function cardBase(kind, o = {}) {
  const rarity = o.rarity && RARITY[o.rarity] ? o.rarity : null;
  const style = rarity ? ` style="--rarity-color:${RARITY[rarity]}"` : '';
  const cls = `v-card v-card--${kind}${rarity ? ' v-card--rarity' : ''}${o.cls ? ' ' + o.cls : ''}`;
  return `<div${attrs({ id: o.id, cls, role: o.role })}${style}>${o.inner || ''}</div>`;
}

function cardHead(o, defaultIcon) {
  const ic = `<span class="v-card__icon">${icon(o.icon || defaultIcon, o.iconSize || 22)}</span>`;
  const badge = o.rarity ? rarityBadge({ rarity: o.rarity, label: o.rarityLabel }) : '';
  const title = `<div class="v-card__title">${esc(o.title || '')}</div>`;
  const sub = o.subtitle ? `<div class="v-card__sub">${esc(o.subtitle)}</div>` : '';
  const right = o.right ? `<div class="v-card__right">${o.right}</div>` : '';
  return `<div class="v-card__head">${ic}<div class="v-card__text">${title}${sub}</div>${right}</div>${badge ? `<div class="v-card__badges">${badge}</div>` : ''}`;
}

export function rewardCard(o = {}) {
  const body = cardHead(o, 'chest') + (o.amount != null ? `<div class="v-card__amount">${esc(o.amount)}</div>` : '') + (o.body ? `<div class="v-card__body">${esc(o.body)}</div>` : '');
  return cardBase('reward', { ...o, inner: body });
}

export function missionCard(o = {}) {
  const progress = progressBar({ value: o.progress || 0, rarity: o.rarity, showValue: true, label: o.title || 'Mission' });
  const body = cardHead(o, 'missions') + progress + (o.body ? `<div class="v-card__body">${esc(o.body)}</div>` : '') + (o.action ? `<div class="v-card__foot">${o.action}</div>` : '');
  return cardBase('mission', { ...o, inner: body });
}

export function upgradeCard(o = {}) {
  const body = cardHead(o, 'upgrades') + (o.level != null ? `<div class="v-card__meta">Level ${esc(o.level)}</div>` : '') + (o.body ? `<div class="v-card__body">${esc(o.body)}</div>` : '') + (o.action ? `<div class="v-card__foot">${o.action}</div>` : '');
  return cardBase('upgrade', { ...o, inner: body });
}

export function treasureCard(o = {}) {
  const body = cardHead(o, 'gems') + (o.body ? `<div class="v-card__body">${esc(o.body)}</div>` : '') + (o.action ? `<div class="v-card__foot">${o.action}</div>` : '');
  return cardBase('treasure', { ...o, inner: body });
}

export function achievementCard(o = {}) {
  const body = cardHead(o, 'achievements') + (o.progress != null ? progressBar({ value: o.progress, rarity: o.rarity, label: o.title || 'Achievement' }) : '') + (o.body ? `<div class="v-card__body">${esc(o.body)}</div>` : '');
  return cardBase('achievement', { ...o, inner: body, role: o.unlocked ? 'status' : undefined });
}

export function bottomNavigation(o = {}) {
  const items = Array.isArray(o.items) ? o.items : [];
  const list = items.map((it) => {
    const cls = 'v-nav__item' + (it.active ? ' is-active' : '');
    return `<button type="button" class="${cls}" data-nav="${esc(it.id || '')}" aria-label="${esc(it.label || '')}"${it.active ? ' aria-current="page"' : ''}><span class="v-nav__icon">${icon(it.icon || 'home', 22)}</span><span class="v-nav__label">${esc(it.label || '')}</span></button>`;
  }).join('');
  return `<nav${attrs({ id: o.id, cls: 'v-nav' + (o.cls ? ' ' + o.cls : ''), ariaLabel: o.label || 'Main navigation' })}>${list}</nav>`;
}

export function modal(o = {}) {
  const open = o.open ? ' is-open' : '';
  const actions = o.actions ? `<div class="v-modal__actions">${o.actions}</div>` : '';
  const close = o.closable === false ? '' : `<button type="button" class="v-modal__close v-btn v-btn--icon" data-modal-close aria-label="Close">${icon('x', 20)}</button>`;
  return `<div${attrs({ id: o.id, cls: 'v-modal' + open + (o.cls ? ' ' + o.cls : ''), role: 'dialog' })} aria-modal="true"${o.open ? '' : ' hidden'}><div class="v-modal__panel"><div class="v-modal__head"><div class="v-modal__title">${esc(o.title || '')}</div>${close}</div>${o.body ? `<div class="v-modal__body">${esc(o.body)}</div>` : ''}${actions}</div></div>`;
}

export function toast(o = {}) {
  const text = typeof o === 'string' ? o : (o.text || '');
  const kind = (o && o.kind) || 'info';
  const open = o && o.open === false ? '' : ' is-open';
  return `<div class="v-toast v-toast--${esc(kind)}${open}" role="status" aria-live="polite">${icon((o && o.icon) || (kind === 'error' ? 'hazard' : 'tick'), 18)}<span class="v-toast__text">${esc(text)}</span></div>`;
}

export function emptyState(o = {}) {
  return `<div${attrs({ id: o.id, cls: 'v-empty' + (o.cls ? ' ' + o.cls : '') })}><span class="v-empty__icon">${icon(o.icon || 'chest', o.iconSize || 40)}</span><div class="v-empty__title">${esc(o.title || 'Nothing here yet')}</div>${o.body ? `<div class="v-empty__body">${esc(o.body)}</div>` : ''}${o.action ? `<div class="v-empty__action">${o.action}</div>` : ''}</div>`;
}

export function loadingState(o = {}) {
  return `<div${attrs({ id: o.id, cls: 'v-loading' + (o.cls ? ' ' + o.cls : ''), role: 'status' })}><span class="v-spinner v-spinner--lg" aria-hidden="true"></span><span class="v-loading__text">${esc(o.label || 'Loading...')}</span></div>`;
}

// Toggle the loading state of a kit button without re-rendering it.
export function setButtonLoading(el, on) {
  if (!el) return;
  el.classList.toggle('is-loading', !!on);
  if (on) el.setAttribute('aria-busy', 'true');
  else el.removeAttribute('aria-busy');
  if ('disabled' in el) el.disabled = !!on;
}

// Showcase markup used by `?kit=1` and by local checks. Not shown in normal play.
export function previewShowcase() {
  const nav = bottomNavigation({
    items: [
      { id: 'home', label: 'Home', icon: 'home', active: true },
      { id: 'mine', label: 'Mine', icon: 'pickaxe' },
      { id: 'collection', label: 'Collection', icon: 'collection' },
      { id: 'competition', label: 'Compete', icon: 'competition' },
    ],
  });
  return `
  <div class="v-kit__inner">
    ${sectionHeader({ title: 'VEIN 2.0 kit', subtitle: 'Tokens and components preview' })}
    <div class="v-kit__row">
      ${currencyDisplay({ kind: 'coins', amount: 1280, label: 'Coins' })}
      ${currencyDisplay({ kind: 'crystals', amount: 12, label: 'Crystals' })}
      ${currencyDisplay({ kind: 'xp', amount: 340, label: 'XP' })}
    </div>
    <div class="v-kit__row">
      ${primaryButton({ label: 'Primary', icon: 'pickaxe' })}
      ${secondaryButton({ label: 'Secondary', icon: 'settings' })}
      ${rewardButton({ label: 'Claim 50', icon: 'coin' })}
      ${dangerButton({ label: 'Danger', icon: 'hazard' })}
    </div>
    <div class="v-kit__row">
      ${iconButton({ icon: 'pause', label: 'Pause' })}
      ${iconButton({ icon: 'share', label: 'Share' })}
      ${primaryButton({ label: 'Disabled', disabled: true })}
      ${primaryButton({ label: 'Loading', loading: true })}
    </div>
    <div class="v-kit__row">
      ${progressBar({ value: 0.64, showValue: true, label: 'Dig progress' })}
      ${progressBar({ value: 0.3, rarity: 'epic', showValue: true, label: 'Epic progress' })}
    </div>
    ${rewardCard({ title: 'Daily reward', subtitle: 'Day 3 streak', amount: '+120 coins', rarity: 'rare', body: 'Claimed from the daily mine.' })}
    ${missionCard({ title: 'Dig 50 m', subtitle: 'Daily mission', progress: 0.6, body: 'Reach 50 m in one run.', rarity: 'uncommon' })}
    ${upgradeCard({ title: 'Lamp', subtitle: 'Brightness', level: 2, body: 'See one more row in the dark.', rarity: 'rare' })}
    ${treasureCard({ title: 'Crystal geode', subtitle: 'Rare find', body: 'A rare crystal cluster.', rarity: 'legendary' })}
    ${achievementCard({ title: 'Deep diver', subtitle: 'Achievement', progress: 0.4, unlocked: false, body: 'Reach 500 m.' })}
    <div class="v-kit__row">
      ${rarityBadge({ rarity: 'common', label: 'Common' })}
      ${rarityBadge({ rarity: 'uncommon', label: 'Uncommon' })}
      ${rarityBadge({ rarity: 'rare', label: 'Rare' })}
      ${rarityBadge({ rarity: 'epic', label: 'Epic' })}
      ${rarityBadge({ rarity: 'legendary', label: 'Legendary' })}
    </div>
    ${emptyState({ title: 'No missions yet', body: 'Missions open in a later update.' })}
    ${loadingState({ label: 'Loading your mine...' })}
    ${toast({ text: 'Saved', kind: 'success' })}
    ${nav}
  </div>`;
}

export function iconNames() {
  return [
    'pickaxe', 'battery', 'chest', 'gems', 'rocks', 'hazard', 'zone', 'coin', 'crystal',
    'upgrades', 'missions', 'achievements', 'settings', 'pause', 'share', 'home',
    'workshop', 'collection', 'competition',
  ];
}
