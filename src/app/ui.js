// DOM helpers. No readable UI text: icons, numbers, flags only.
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

export function setHud({ score, energy, maxEnergy, flag, rank, chainLen, chainColor }) {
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
  if (fl) fl.textContent = flag || '';
  const rk = $('rank');
  if (rk) rk.textContent = rank != null ? '#' + rank : '';
  const cb = $('chainBar');
  if (cb) {
    cb.style.width = Math.min(1, chainLen / 12) * 100 + '%';
    const colors = ['#E4572E', '#2E86DE', '#F5C518', '#2ECC71'];
    cb.style.background = colors[chainColor] || '#888';
  }
}

export function setAttemptDots(used) {
  const el = $('attempts');
  if (!el) return;
  el.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const d = document.createElement('span');
    d.className = 'dot' + (i < used ? ' used' : '');
    el.appendChild(d);
  }
}

export function setStreak(n) {
  const el = $('streak');
  if (el) el.textContent = n > 0 ? '🔥' + n : '';
}

export function setBest(best) {
  const el = $('best');
  if (el) el.textContent = best ? String(best) : '';
}

export function setCountdown(text) {
  const el = $('countdown');
  if (el) el.textContent = text;
}
