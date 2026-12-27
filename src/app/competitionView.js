// VEIN 2.0 Competition screen (3.15): Daily and Weekly tabs.
// Kit classes and tokens only. Every row comes from the server or the local save.
import { icon } from './icons.js';
import { currencyDisplay, loadingState, emptyState } from './components.js';
import { DAY_MS } from '../engine/weekly.js';

const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const COMPETITION_TABS = Object.freeze([{ id: 'daily', label: 'Daily' }, { id: 'weekly', label: 'Weekly' }]);

export function countdownText(ms) {
  const left = Math.max(0, Math.floor(Number(ms) || 0));
  if (left <= 0) return 'Week ended';
  const d = Math.floor(left / DAY_MS);
  const h = Math.floor((left % DAY_MS) / 3600000);
  const m = Math.floor((left % 3600000) / 60000);
  const s = Math.floor((left % 60000) / 1000);
  const hh = String(h).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return d > 0 ? `${d}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

function flagHtml(code) {
  const c = String(code || '').toUpperCase();
  if (/^[A-Z]{2}$/.test(c)) return `<img src="./flags/${c.toLowerCase()}.svg" width="22" height="15" alt="${esc(c)}" loading="lazy">`;
  return `<span class="cmpNoFlag" aria-hidden="true">${icon('flag', 16)}</span>`;
}

function rowHtml({ pos, flag, name, aux, score, me }) {
  return `<div class="cmpRow${me ? ' is-me' : ''}">
    <span class="cmpPos">${esc(pos == null ? '—' : pos)}</span>
    <span class="cmpWho">${flag}${name}</span>
    <span class="cmpNum cmpAux">${esc(aux)}</span>
    <span class="cmpNum">${esc(score == null ? '—' : score)}</span>
  </div>`;
}

function headRow(cols) {
  return `<div class="cmpRow is-head"><span class="cmpPos">${esc(cols[0])}</span><span class="cmpWho">${esc(cols[1])}</span><span class="cmpNum cmpAux">${esc(cols[2])}</span><span class="cmpNum">${esc(cols[3])}</span></div>`;
}

function dailyPanel(data) {
  const daily = (data && data.daily) || {};
  const status = daily.status || 'loading';
  const country = data.country || null;
  const localBest = Number(daily.localBest) || 0;
  let body = '';
  if (status === 'loading') {
    body = loadingState({ label: 'Loading the board...' });
  } else if (status === 'offline') {
    const rows = [];
    if (localBest > 0) {
      rows.push(rowHtml({
        pos: null,
        flag: flagHtml(country),
        name: `<span class="cmpWhoName">You${country ? ' · ' + esc(String(country).toUpperCase()) : ''}</span>`,
        aux: '—',
        score: localBest,
        me: true,
      }));
    } else {
      rows.push(emptyState({ title: 'No local score today yet', body: 'Your daily best is saved on this device after a run.', icon: 'pickaxe' }));
    }
    body = `<div class="cmpRows">${headRow(['#', 'Country', 'Wins', 'Score'])}${rows.join('')}</div>
      <div class="cmpState"><span class="cmpStateLine">Can't reach the board now.</span></div>`;
  } else if (!daily.countries || daily.countries.length === 0) {
    body = `${emptyState({ title: 'No one has played today yet', body: 'Be the first to submit today’s daily mine.', icon: 'chest' })}`;
  } else {
    const rows = daily.countries.map((c, i) => rowHtml({
      pos: i + 1,
      flag: flagHtml(c.c),
      name: `<span class="cmpWhoName">${esc(c.c)}</span>`,
      aux: String((daily.winsByCountry && daily.winsByCountry[c.c]) || 0),
      score: (Number(c.avg) || 0) > 0 ? Math.round(c.avg) : '—',
      me: !!country && c.c === country,
    }));
    body = `<div class="cmpRows">${headRow(['#', 'Country', 'Wins', 'Score'])}${rows.join('')}</div>`;
  }
  return `<section class="cmpCard" aria-label="Daily mine leaderboard">
    <div class="cmpCardHead">
      <div class="cmpCardTitle">Daily mine</div>
      <div class="cmpCardMeta">${esc(daily.date || '')}${status === 'ready' && daily.totalPlayers ? ' · ' + esc(daily.totalPlayers) + ' players' : ''}</div>
    </div>
    <div class="cmpNote">${esc(data.winsNote || 'Wins = multiplayer games won today')}</div>
    ${body}
  </section>`;
}

function chasePanel(data) {
  const chase = (data && data.chase) || { bestScore: 0, bestDepth: 0 };
  const best = Number(chase.bestScore) || 0;
  const country = data.country || null;
  const body = best > 0
    ? `<div class="cmpRows">${headRow(['#', 'Player', 'Depth', 'Score'])}${rowHtml({
        pos: 1,
        flag: flagHtml(country),
        name: `<span class="cmpWhoName">You${country ? ' · ' + esc(String(country).toUpperCase()) : ''}</span>`,
        aux: (Number(chase.bestDepth) || 0) > 0 ? Math.round(Number(chase.bestDepth)) + ' m' : '—',
        score: best,
        me: true,
      })}</div>`
    : emptyState({ title: 'No Chase score on this device yet', body: 'Play Chase from Home. Your best Chase score is kept locally.', icon: 'pickaxe' });
  return `<section class="cmpCard" aria-label="Chase local leaderboard">
    <div class="cmpCardHead">
      <div class="cmpCardTitle">Chase (lava)</div>
      <div class="cmpCardMeta">Local board · this device</div>
    </div>
    <div class="cmpNote">The Chase board lives on this device and shows your own best.</div>
    ${body}
  </section>`;
}

function weeklyRow(entry, ownPid, isMe) {
  const mine = isMe || (ownPid && entry.pid === ownPid);
  const c = entry.country ? String(entry.country).toUpperCase() : '';
  const label = mine ? 'You' : (c || 'Player');
  return rowHtml({
    pos: entry.rank,
    flag: flagHtml(c),
    name: `<span class="cmpWhoName">${esc(label)}${mine && c ? ' · ' + esc(c) : ''}</span>`,
    aux: (Number(entry.depth) || 0) > 0 ? Math.round(Number(entry.depth)) + ' m' : '—',
    score: Number(entry.score) || 0,
    me: !!mine,
  });
}

function weeklyPanel(data) {
  const w = (data && data.weekly) || {};
  const status = w.status || 'loading';
  const period = w.period || '';
  const seed = w.seed || '';
  const local = w.local || { period: null, best: 0, depth: 0, longest: 0, rank: null };
  const localThisWeek = local.period && local.period === period && (Number(local.best) || 0) > 0;
  const played = status === 'ready' ? (!!w.me || localThisWeek) : localThisWeek;
  const remaining = w.remainingMs != null ? w.remainingMs : 0;
  const playLabel = played ? 'Play again this week' : 'Play this week';
  const playBtn = `<button type="button" class="v-btn ${played ? 'v-btn--secondary' : 'v-btn--primary'} v-btn--block cmpPlayBtn" data-comp-action="play-weekly">${icon('pickaxe', 18)}<span class="v-btn__label">${esc(playLabel)}</span></button>`;
  const meta = `<div class="cmpCard">
    <div class="cmpCountRow">
      <span class="cmpCountLabel">Week ends in</span>
      <span class="cmpCountVal" data-comp-countdown>${esc(countdownText(remaining))}</span>
    </div>
    <div class="cmpSeed" data-comp-period>Period ${esc(period)} · seed ${esc(seed)}</div>
    <div class="cmpNote">One mine for every player this week. One best verified score per player per week; ties go to the earlier submission.</div>
    ${playBtn}
    ${played ? `<button type="button" class="v-btn v-btn--secondary v-btn--block cmpPlayBtn" data-comp-share="1">${icon('share', 18) || ''}<span class="v-btn__label">Share week</span></button>` : ''}
  </div>`;

  let body = '';
  if (status === 'loading') {
    body = loadingState({ label: 'Loading this week’s board...' });
  } else if (status === 'offline') {
    const rows = [];
    if (localThisWeek) {
      rows.push(weeklyRow({ rank: local.rank || null, pid: data.pid, country: data.country, depth: local.depth, score: local.best }, data.pid, true));
    } else {
      rows.push(emptyState({ title: 'No weekly score saved yet', body: 'Play this week to submit a verified score.', icon: 'pickaxe' }));
    }
    body = `<div class="cmpRows">${headRow(['#', 'Player', 'Depth', 'Score'])}${rows.join('')}</div>
      <div class="cmpState"><span class="cmpStateLine">Can't reach the board now.</span></div>`;
  } else if (!w.entries || w.entries.length === 0) {
    body = `${emptyState({ title: 'No verified scores this week yet', body: 'The board is empty. Play this week to be the first.', icon: 'pickaxe' })}`;
  } else {
    const rows = w.entries.map((e) => weeklyRow(e, data.pid, !!(w.me && e.rank === w.me.rank)));
    const ownInList = w.me && w.entries.some((e) => e.rank === w.me.rank);
    if (w.me && !ownInList) {
      rows.push(weeklyRow({ rank: w.me.rank, pid: data.pid, country: w.me.country, depth: w.me.depth, score: w.me.best != null ? w.me.best : w.me.score }, data.pid, true));
    }
    body = `<div class="cmpRows">${headRow(['#', 'Player', 'Depth', 'Score'])}${rows.join('')}</div>`;
  }
  const total = status === 'ready' && w.total ? `${w.total} submitted` : '';
  return `<section class="cmpCard" aria-label="Weekly challenge">
    <div class="cmpCardHead">
      <div class="cmpCardTitle">Weekly challenge</div>
      <div class="cmpCardMeta">${esc(total)}</div>
    </div>
    ${meta}
    ${body}
  </section>`;
}

export function competitionHtml(data) {
  const d = data || {};
  const tab = d.tab === 'weekly' ? 'weekly' : 'daily';
  const tabs = COMPETITION_TABS.map((t) => {
    const active = t.id === tab;
    return `<button type="button" class="cmpTab${active ? ' is-active' : ''}" role="tab" data-comp-tab="${esc(t.id)}" aria-selected="${active ? 'true' : 'false'}">${esc(t.label)}</button>`;
  }).join('');
  const panel = tab === 'weekly' ? weeklyPanel(d) : `${dailyPanel(d)}${chasePanel(d)}`;
  return `<div class="cmpWrap v-screen">
    <div class="cmpHead">
      <button type="button" id="competitionBack" class="v-btn v-btn--icon" aria-label="Back to Home">${icon('arrowLeft', 22)}</button>
      <div class="cmpHeadText">
        <div class="cmpTitle">COMPETITION</div>
        <div class="cmpSub">Daily mine · Weekly challenge</div>
      </div>
      <div class="cmpBalances" aria-label="Your balance">
        ${currencyDisplay({ id: 'cmpCoins', kind: 'coins', amount: d.coins || 0 })}
        ${currencyDisplay({ id: 'cmpCrystals', kind: 'crystals', amount: d.crystals || 0 })}
      </div>
    </div>
    <div class="cmpTabs" role="tablist" aria-label="Competition tabs">${tabs}</div>
    <div class="cmpPanel" role="tabpanel">${panel}</div>
  </div>`;
}
