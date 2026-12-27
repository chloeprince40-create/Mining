// DOM helpers. Static UI text is localized through i18n.js.
import * as i18n from './i18n.js';
import { icon } from './icons.js';

export { icon };

export function $(id) {
  return document.getElementById(id);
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
      if (sw) sw.style.background = (chainColor === 1) ? 'var(--v-crystal)' : 'var(--v-danger)';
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
