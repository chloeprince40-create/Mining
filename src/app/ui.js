// DOM helpers. Static UI text is localized through i18n.js.
import * as i18n from './i18n.js';

export function $(id) {
  return document.getElementById(id);
}

export function icon(name, size) {
  const s = size || 20;
  const svg = (inner) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  switch (name) {
    case 'play': return svg('<polygon points="7,5 19,12 7,19" fill="currentColor" stroke="none"/>');
    case 'practice': return svg('<polygon points="7,5 19,12 7,19" fill="currentColor" stroke="none"/><line x1="19" y1="5" x2="19" y2="19"/>');
    case 'country': return svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>');
    case 'sound': return svg('<path d="M3 9v6h4l5 5V4L7 9H3z"/><path d="M16 8a4 4 0 0 1 0 8"/>');
    case 'soundOff': return svg('<path d="M3 9v6h4l5 5V4L7 9H3z"/><line x1="18" y1="6" x2="23" y2="18"/>');
    case 'retry': return svg('<path d="M21 12a9 9 0 1 1-3-6.7"/><polyline points="21,3 21,9 15,9"/>');
    case 'share': return svg('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.6" y1="10.7" x2="15.4" y2="6.3"/><line x1="8.6" y1="13.3" x2="15.4" y2="17.7"/>');
    case 'globe': return svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>');
    case 'home': return svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>');
    case 'flag': return svg('<path d="M4 21V4"/><path d="M4 4h12l-2 4 2 4H4"/>');
    case 'battery': return svg('<rect x="2" y="7" width="16" height="10" rx="2"/><path d="M22 11v2"/>');
    case 'rock': return svg('<path d="M3 20l4-12 5 6 4-8 5 14z"/>');
    case 'rockfall': return svg('<path d="M3 20l4-12 5 6 4-8 5 14z"/><path d="M6 18l2-4"/>');
    case 'pickaxe': return svg('<path d="M4 20l8-8"/><path d="M12 12l6-6"/><path d="M14 4l6 6"/>');
    case 'energy': return svg('<path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z"/>');
    case 'depth': return svg('<path d="M12 3v18"/><path d="M8 17l4 4 4-4"/>');
    case 'streak': return svg('<path d="M12 2c3 4 6 7 6 11a6 6 0 0 1-12 0c0-2 1-4 2-6 1 2 2 3 3 3 0-3 0-5 1-8z"/>');
    case 'lock': return svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>');
    case 'gem': return svg('<polygon points="12,3 20,12 12,21 4,12"/>');
    default: return svg('<circle cx="12" cy="12" r="3"/>');
  }
}

export function showScreen(name) {
  for (const el of document.querySelectorAll('.screen')) el.classList.remove('active');
  const target = $(name);
  if (target) target.classList.add('active');
}

export function toast(text, ms = 1200) {
  const el = $('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), ms);
}

export function setHud({ score, energy, maxEnergy, flag, rank, chainLen, chainColor, depth }) {
  const scoreEl = $('score');
  if (scoreEl) scoreEl.textContent = String(score);
  const bar = $('energyBar');
  if (bar) {
    const pct = Math.max(0, Math.min(1, energy / maxEnergy));
    bar.style.width = pct * 100 + '%';
    bar.classList.toggle('low', energy <= 5);
  }
  const en = $('energyNum');
  if (en) en.textContent = String(Math.max(0, Math.floor(energy)));
  const fl = $('flag');
  if (fl) {
    fl.innerHTML = '';
    const c = String(flag || '').toUpperCase();
    if (/^[A-Z]{2}$/.test(c)) {
      const img = document.createElement('img');
      img.src = './flags/' + c.toLowerCase() + '.svg';
      img.width = 20;
      img.height = 14;
      img.alt = c;
      img.style.verticalAlign = 'middle';
      fl.appendChild(img);
    }
  }
  const rk = $('rank');
  if (rk) rk.textContent = rank != null ? '#' + rank : '';
  const dp = $('depthNum');
  if (dp) dp.textContent = depth != null ? depth + 'm' : '';
  const len = chainLen || 0;
  const hasColor = chainColor >= 0 && chainColor < 2;
  const name = hasColor ? i18n.t(chainColor === 0 ? 'color.red' : 'color.blue') : i18n.t('color.gem');
  let phrase = '';
  if (len === 0) {
    phrase = i18n.t(hasColor ? (chainColor === 0 ? 'chain.start.red' : 'chain.start.blue') : 'chain.start.gem');
  } else {
    let part = i18n.tn('chain.part', len, { color: name });
    if (len >= 10) part += i18n.t('chain.triple');
    else if (len >= 5) part += i18n.t('chain.double');
    let goal = '';
    if (len < 5) goal = i18n.t('chain.goal2', { n: 5 - len });
    else if (len < 10) goal = i18n.t('chain.goal3', { n: 10 - len });
    phrase = part + (goal ? ' · ' + goal : '');
  }
  const chainText = $('chainText');
  if (chainText) chainText.textContent = phrase;
  const strip = $('chainStrip');
  if (strip) {
    strip.textContent = phrase;
    strip.style.display = phrase ? 'block' : 'none';
  }
}

export function setAttemptDots(used) {
  const el = $('attempts');
  if (!el) return;
  el.innerHTML = '';
  const remaining = Math.max(0, 3 - (used || 0));
  for (let i = 0; i < 3; i++) {
    const d = document.createElement('span');
    d.className = 'pickaxe' + (i < remaining ? ' filled' : ' used');
    d.innerHTML = '<svg viewBox="0 0 24 24"><path d="M3.6 20.4 13.4 10.6" stroke="#8a6238" stroke-width="3" stroke-linecap="round"/><path d="M8.4 9.6C12.4 5 18 4 22 6.1C21 11 16.4 14.2 11 14.2C9.6 14.2 8.4 13.1 8.4 11.6C8.4 10.9 8.3 10.2 8.4 9.6Z" fill="#F5C518" stroke="#9a6a08" stroke-width="1.2" stroke-linejoin="round"/></svg>';
    el.appendChild(d);
  }
}

export function setStreak(n) {
  const el = $('streak');
  if (el) el.innerHTML = n > 0 ? icon('streak', 14) + ' ' + n : '';
}

export function setBest(best) {
  const el = $('best');
  if (el) el.textContent = best > 0 ? i18n.t('home.best', { n: best }) : '';
}

export function setCountdown(text) {
  const el = $('countdown');
  if (el) el.textContent = text;
}
