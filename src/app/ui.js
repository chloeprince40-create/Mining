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
    case 'vibe': return svg('<path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>');
    case 'vibeOff': return svg('<path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/><line x1="4" y1="4" x2="20" y2="20"/>');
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
    case 'pause': return svg('<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>');
    case 'bomb': return svg('<circle cx="12" cy="13" r="7"/><path d="M12 6v-2"/><path d="M14 4c1 0 2-1 2-2"/><path d="M9 4c0 1 1 2 2 2"/>');
    case 'shield': return svg('<path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3z"/>');
    case 'magnet': return svg('<path d="M6 3v8a6 6 0 0 0 12 0V3"/><path d="M6 3H4M18 3h2"/><path d="M6 11h-2M18 11h2"/>');
    case 'speed': return svg('<path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z"/>');
    case 'ghost': return svg('<path d="M6 20v-8a6 6 0 0 1 12 0v8l-2-2-2 2-2-2-2 2-2-2-2 2z"/><circle cx="10" cy="11" r="1" fill="currentColor" stroke="none"/><circle cx="14" cy="11" r="1" fill="currentColor" stroke="none"/>');
    case 'crown': return svg('<path d="M3 18h18l-1-10-4 4-4-6-4 6-4-4-1 10z"/>');
    case 'trophy': return svg('<path d="M7 4h10v4a5 5 0 0 1-5 5 5 5 0 0 1-5-5V4z"/><path d="M7 6H4a2 2 0 0 0 0 4h3M17 6h3a2 2 0 0 0 0 4h-3"/><path d="M10 13v3M14 13v3M8 19h8"/>');
    case 'medal': return svg('<circle cx="12" cy="14" r="5"/><path d="M9 9l-2-6h10l-2 6"/>');
    case 'tick': return svg('<polyline points="4,12 10,18 20,6"/>');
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
  const ev2 = $('energyVal');
  if (ev2) ev2.textContent = String(Math.max(0, Math.floor(energy)));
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
  if (dp) dp.textContent = depth != null ? depth + ' m' : '';
  const dbar = $('depthBarFill');
  if (dbar && depth != null) {
    const zone = 50;
    dbar.style.width = Math.max(0, Math.min(100, ((depth % zone) / zone) * 100)) + '%';
  }
  const cm = $('chainMeter');
  if (cm) {
    const len = Math.max(0, chainLen || 0);
    if (len > 0) {
      cm.style.display = 'flex';
      const sw = $('chainSwatch');
      if (sw) sw.style.background = (chainColor === 1) ? '#2E86DE' : '#E4572E';
      const cl = $('chainLen');
      if (cl) cl.textContent = 'x' + len;
      const cmult = $('chainMult');
      if (cmult) cmult.textContent = len >= 10 ? 'x3' : (len >= 5 ? 'x2' : 'x1');
    } else {
      cm.style.display = 'none';
    }
  }
}

export function setGoalLine(text, progress) {
  const gl = $('goalLine');
  if (!gl) return;
  const gt = $('goalText');
  if (!text) {
    gl.style.display = 'none';
    if (gt) gt.textContent = '';
    const gf = $('goalFill');
    if (gf) gf.style.width = '0%';
    return;
  }
  gl.style.display = 'flex';
  if (gt) gt.textContent = String(text).replace(/\s*\(\d+\/\d+\)\s*$/, '');
  const gf = $('goalFill');
  if (gf) gf.style.width = Math.max(0, Math.min(100, (progress || 0) * 100)) + '%';
}

export function setAttemptDots(used) {
  const el = $('attempts');
  if (!el) return;
  el.innerHTML = '';
  const spent = Math.max(0, Math.min(3, used || 0));
  for (let i = 0; i < 3; i++) {
    const d = document.createElement('span');
    d.className = 'pip' + (i < spent ? ' filled' : '');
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
