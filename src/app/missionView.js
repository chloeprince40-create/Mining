// VEIN 2.0 Daily Missions screen markup and bottom navigation.
// Uses the piece-1 kit and tokens only.
import { icon } from './icons.js';
import { currencyDisplay, progressBar, sectionHeader } from './components.js';
import { CALENDAR_REWARDS } from '../engine/missions.js';
import { RARITY } from './tokens.js';

const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Bottom navigation destinations. Only destinations whose screen exists are
// rendered. Workshop, Collection and Competition open in later pieces.
export const NAV_DESTINATIONS = Object.freeze([
  { id: 'home', label: 'Home', icon: 'home', ready: true },
  { id: 'workshop', label: 'Workshop', icon: 'workshop', ready: false },
  { id: 'collection', label: 'Collection', icon: 'collection', ready: false },
  { id: 'competition', label: 'Competition', icon: 'competition', ready: false },
]);

export function navItems() {
  return NAV_DESTINATIONS.filter((d) => d.ready).map((d) => ({ id: d.id, label: d.label, icon: d.icon }));
}

export function navHtml(active) {
  const items = navItems().map((it) => ({ ...it, active: it.id === active }));
  if (!items.length) return '';
  const cells = items.map((it) => `<button type="button" class="v-nav__item${it.active ? ' is-active' : ''}" data-nav="${esc(it.id)}" aria-label="${esc(it.label)}"${it.active ? ' aria-current="page"' : ''}><span class="v-nav__icon">${icon(it.icon, 22)}</span><span class="v-nav__label">${esc(it.label)}</span></button>`).join('');
  return `<nav class="v-nav" role="navigation" aria-label="Main navigation">${cells}</nav>`;
}

const KIND_ICON = {
  gems: 'gems',
  depth: 'depth',
  expedition: 'zone',
  treasure: 'chest',
  run: 'pickaxe',
  score: 'star',
  rocks: 'rocks',
};

function rewardHtml(reward) {
  const r = reward || {};
  const bits = [`<span class="expRewardBit">${icon('coin', 14)}${esc(r.coins || 0)}</span>`];
  if (r.xp) bits.push(`<span class="expRewardBit">${icon('star', 14)}${esc(r.xp)} XP</span>`);
  if (r.crystals) bits.push(`<span class="expRewardBit expRewardBit--crystal">${icon('crystal', 14)}${esc(r.crystals)}</span>`);
  return bits.join('');
}

export function prettyDay(day) {
  try {
    const d = new Date(String(day) + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return String(day);
    return d.toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  } catch { return String(day); }
}

function missionCard(m) {
  const done = !!m.completed;
  const claimed = !!m.claimed;
  const claimable = done && !claimed;
  const pct = Math.max(0, Math.min(1, (m.progress || 0) / Math.max(1, m.target || 1)));
  const statusBadge = claimed
    ? `<span class="v-badge v-badge--common">Claimed</span>`
    : claimable
      ? `<span class="v-badge v-badge--uncommon">Ready</span>`
      : '';
  const foot = claimed
    ? `<span class="msDoneText">${icon('tick', 14)} Reward claimed</span>`
    : claimable
      ? `<button type="button" class="v-btn v-btn--reward msClaimBtn" data-claim-mission="${esc(m.id)}">${icon('coin', 16)}<span class="v-btn__label">Claim +${esc(m.reward.coins)}</span></button>`
      : `<span class="msStatus">${esc(m.progress || 0)} / ${esc(m.target)}</span>`;
  return `<div class="msCard${done ? ' is-done' : ''}${claimable ? ' is-claimable' : ''}${claimed ? ' is-claimed' : ''}" data-mission="${esc(m.id)}">
    <div class="msCardHead">
      <span class="msCardIcon">${icon(KIND_ICON[m.type] || 'missions', 22)}</span>
      <div class="msCardText">
        <div class="msCardName">${esc(m.name)}</div>
        <div class="msCardReward">${rewardHtml(m.reward)}</div>
      </div>
      ${statusBadge}
    </div>
    ${progressBar({ value: pct, rarity: claimable ? 'uncommon' : done ? 'common' : undefined, label: m.name })}
    <div class="msCardFoot">${foot}</div>
  </div>`;
}

function calendarHtml(cal) {
  if (!cal || !Array.isArray(cal.days)) return '';
  const cells = cal.days.map((d) => {
    const r = d.reward || CALENDAR_REWARDS[d.index] || { coins: 0 };
    const cls = `msCalDay${d.current ? ' is-current' : ''}${d.claimed ? ' is-claimed' : ''}${d.claimable ? ' is-claimable' : ''}`;
    const inner = `<span class="msCalNum">Day ${d.index + 1}</span>
      <span class="msCalIcon">${icon(d.claimed ? 'tick' : d.index === 6 ? 'crystal' : 'coin', 18)}</span>
      <span class="msCalReward">${esc(r.coins || 0)}</span>
      ${r.crystals ? `<span class="msCalCrystal">${icon('crystal', 12)}</span>` : ''}`;
    return `<button type="button" class="${cls}" ${d.claimable ? `data-claim-day="${d.index}"` : 'disabled'} aria-label="Day ${d.index + 1}: ${esc(r.coins || 0)} coins${d.claimed ? ', claimed' : d.current ? ', today' : ''}">${inner}</button>`;
  }).join('');
  const today = cal.days[cal.todayIndex] || cal.days[0];
  const todayReward = today && today.reward ? today.reward : { coins: 0 };
  const claimed = today && today.claimed;
  return `<section class="msCalendar">
    ${sectionHeader({ title: '7-day calendar', subtitle: 'Claim today once. Missed days do not erase your claimed days.' })}
    <div class="msCalGrid">${cells}</div>
    <button type="button" id="msCalClaimBtn" class="v-btn v-btn--primary v-btn--block" ${claimed ? 'disabled' : ''}>
      ${icon(claimed ? 'tick' : 'chest', 18)}<span class="v-btn__label">${claimed ? 'Claimed today' : 'Claim today: +' + esc(todayReward.coins) + ' coins' + (todayReward.crystals ? ' + 1 crystal' : '')}</span>
    </button>
  </section>`;
}

export function missionsHtml(data) {
  const { day, list = [], calendar, coins = 0, crystals = 0, pop } = data || {};
  const doneCount = list.filter((m) => m.completed).length;
  const claimable = list.some((m) => m.completed && !m.claimed);
  return `<div class="msWrap v-screen">
    <div class="msHead">
      <button type="button" id="missionsBack" class="v-btn v-btn--icon" aria-label="Back to Home">${icon('arrowLeft', 22)}</button>
      <div class="msHeadText">
        <div class="msTitle">DAILY MISSIONS</div>
        <div class="msDate">${esc(prettyDay(day))}</div>
      </div>
      <div class="msBalances" aria-label="Your balance">
        ${currencyDisplay({ id: 'msCoins', kind: 'coins', amount: coins })}
        ${currencyDisplay({ id: 'msCrystals', kind: 'crystals', amount: crystals })}
      </div>
    </div>
    ${pop ? `<div class="msRewardFloat" role="status">${icon('coin', 18)}<span>${esc(pop)}</span></div>` : ''}
    ${sectionHeader({ title: 'Today’s missions', subtitle: `${doneCount} of ${list.length} complete${claimable ? ' · reward ready' : ''}` })}
    <div class="msList">${list.map(missionCard).join('')}</div>
    ${calendarHtml(calendar)}
  </div>`;
}

export { RARITY };
