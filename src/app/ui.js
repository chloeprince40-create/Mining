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
  const gems = $('chainGems');
  if (gems) {
    const colors = ['#E4572E', '#2E86DE', '#F5C518', '#2ECC71'];
    const color = colors[chainColor] || '#888';
    const n = Math.min(chainLen || 0, 12);
    let html = '';
    for (let i = 0; i < n; i++) {
      // shape by color: 0 tri, 1 circ, 2 sq, 3 dia
      const c = chainColor >= 0 ? chainColor : 0;
      if (c === 0) html += `<svg width="12" height="12" viewBox="0 0 12 12"><polygon points="6,1 11,11 1,11" fill="${color}" stroke="#fff" stroke-width="1"/></svg>`;
      else if (c === 1) html += `<svg width="12" height="12" viewBox="0 0 12 12"><circle cx="6" cy="6" r="5" fill="${color}" stroke="#fff" stroke-width="1"/></svg>`;
      else if (c === 2) html += `<svg width="12" height="12" viewBox="0 0 12 12"><rect x="1" y="1" width="10" height="10" fill="${color}" stroke="#fff" stroke-width="1"/></svg>`;
      else html += `<svg width="12" height="12" viewBox="0 0 12 12"><polygon points="6,1 11,6 6,11 1,6" fill="${color}" stroke="#fff" stroke-width="1"/></svg>`;
    }
    gems.innerHTML = html;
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
