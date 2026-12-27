// Expedition map and result markup. Uses the VEIN 2.0 kit and tokens only.
import { icon } from './icons.js';
import { currencyDisplay, progressBar, sectionHeader, rarityBadge } from './components.js';
import { ROUTES, routeChoices, routeDef } from '../engine/expeditionRoutes.js';
import { LEVEL_REWARD_BASE, levelReward } from '../engine/expeditionRewards.js';
import { EXPEDITION_LEVELS, levelTargetMeters, levelTargetRows } from '../engine/expeditionState.js';

const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function difficultyPips(n) {
  const m = Math.max(1, Math.min(3, Math.floor(Number(n) || 1)));
  let out = '<span class="expPips" aria-hidden="true">';
  for (let i = 0; i < 3; i++) out += `<span class="expPip${i < m ? ' is-on' : ''}"></span>`;
  return out + '</span>';
}

function rewardBits(reward) {
  const r = reward || {};
  const bits = [];
  bits.push(`<span class="expRewardBit">${icon('coin', 14)}${esc(r.coins || 0)}</span>`);
  bits.push(`<span class="expRewardBit">${icon('star', 14)}${esc(r.xp || 0)} XP</span>`);
  if (r.crystals) bits.push(`<span class="expRewardBit expRewardBit--crystal">${icon('crystal', 14)}${esc(r.crystals)}</span>`);
  return bits.join('');
}

export function routeCardHtml(choice) {
  const d = routeDef(choice.id);
  const reward = levelReward(choice.levelIndex || 0, choice.id);
  const treasure = d.treasure
    ? `<span class="expTreasure">${icon('crystal', 14)} Treasure inside</span>`
    : '';
  return `<button type="button" class="expRoute expRoute--${d.id}" data-route="${d.id}" aria-label="${esc(d.name)}: ${esc(d.risk)}">
    <span class="expRouteTop">
      <span class="expRouteIcon">${icon(d.id === 'safe' ? 'shield' : d.id === 'treasure' ? 'chest' : 'hazard', 22)}</span>
      <span class="expRouteName">${esc(d.name)}</span>
      ${rarityBadge({ rarity: d.rarity, label: d.difficultyLabel })}
    </span>
    <span class="expRouteMeta">
      <span class="expRouteDifficulty">Difficulty ${difficultyPips(d.difficulty)} <span>${esc(d.difficultyLabel)}</span></span>
      <span class="expRouteCategory">Reward: ${esc(d.rewardCategory)}</span>
    </span>
    ${treasure}
    <span class="expRouteRisk">${esc(d.risk)}</span>
    <span class="expRouteReward">${rewardBits(reward)}</span>
  </button>`;
}

function levelNodeHtml(exp, lvl) {
  const done = !!lvl.completed;
  const current = exp.status === 'active' && exp.levelIndex === lvl.index;
  const active = !!(exp.activeLevel && exp.activeLevel.index === lvl.index);
  const status = done ? 'done' : current ? 'current' : 'upcoming';
  const route = lvl.route ? routeDef(lvl.route) : null;
  const iconName = done ? 'tick' : current ? 'pickaxe' : 'lock';
  const meta = done
    ? `${route ? esc(route.name) : 'Level cleared'} · ${Math.round(lvl.depth)} m · ${lvl.rewarded ? `+${lvl.reward ? lvl.reward.coins : 0} coins` : 'reward pending'}`
    : active
      ? `In progress · ${route ? esc(route.name) : ''}`
      : current
        ? 'Current junction · choose a route below'
        : 'Upcoming';
  return `<div class="expNode expNode--${status}" data-level="${lvl.index}">
    <div class="expNodeDot" aria-hidden="true">${icon(iconName, 18)}</div>
    <div class="expNodeBody">
      <div class="expNodeTitle">Level ${lvl.index + 1} <span class="expNodeDepth">${levelTargetMeters(lvl.index)} m</span></div>
      <div class="expNodeMeta">${meta}</div>
    </div>
    ${done ? `<span class="expNodeCheck" aria-label="Completed">${icon('tick', 16)}</span>` : ''}
  </div>`;
}

function noticeHtml(notice) {
  if (!notice) return '';
  const r = notice.reward || { coins: 0, xp: 0, crystals: 0 };
  return `<div class="expNotice v-reveal" role="status">
    <div class="expNoticeIcon">${icon('chest', 24)}</div>
    <div class="expNoticeText">
      <div class="expNoticeTitle">Level ${notice.index + 1} complete</div>
      <div class="expNoticeSub">Reward claimed · ${rewardBits(r)}</div>
    </div>
  </div>`;
}

export function mapHtml(exp, opts = {}) {
  const status = exp.status;
  const earned = opts.earned || { coins: 0, xp: 0, crystals: 0 };
  const level = exp.levelIndex;
  const sub = status === 'complete'
    ? (exp.failed ? 'Run ended early' : 'Expedition complete')
    : `Level ${Math.min(level + 1, EXPEDITION_LEVELS)} of ${EXPEDITION_LEVELS}`;
  const nodes = exp.levels.map((l) => levelNodeHtml(exp, l)).join('');

  let junction = '';
  if (status === 'active' && !exp.activeLevel) {
    const cards = routeChoices().map((c) => routeCardHtml({ ...c, levelIndex: level })).join('');
    junction = `<section class="expJunction">
      ${sectionHeader({ title: 'Choose a route', subtitle: `Level ${level + 1} · target ${levelTargetMeters(level)} m` })}
      <div class="expRoutes">${cards}</div>
    </section>`;
  } else if (status === 'active' && exp.activeLevel) {
    const r = routeDef(exp.activeLevel.route);
    junction = `<section class="expJunction">
      ${sectionHeader({ title: 'Level in progress', subtitle: `Level ${exp.activeLevel.index + 1} · ${r.name}` })}
      <button type="button" id="expContinueBtn" class="v-btn v-btn--primary v-btn--block">${icon('pickaxe', 18)}<span class="v-btn__label">CONTINUE</span></button>
    </section>`;
  } else if (status === 'complete') {
    const fr = exp.finalReward || { coins: 0, xp: 0, crystals: 0 };
    const total = opts.earned || earned;
    junction = `<section class="expJunction">
      ${sectionHeader({ title: exp.failed ? 'Run ended' : 'Expedition complete', subtitle: exp.failed ? 'Completed levels are kept.' : 'All levels cleared.' })}
      <div class="v-card v-card--reward v-card--rarity" style="--rarity-color:var(--v-gold)">
        <div class="v-card__head">
          <span class="v-card__icon">${icon('chest', 22)}</span>
          <div class="v-card__text"><div class="v-card__title">Total earned</div><div class="v-card__sub">Level rewards + final reward</div></div>
        </div>
        <div class="expTotalRow">${rewardBits(total)}</div>
        <div class="v-card__body">Final reward: ${rewardBits(fr)}</div>
      </div>
      <button type="button" id="expPlayAgainBtn" class="v-btn v-btn--primary v-btn--block">${icon('retry', 18)}<span class="v-btn__label">PLAY AGAIN</span></button>
    </section>`;
  }

  // When a level is in progress, the CONTINUE block goes above the map and
  // the layout is compact, so CONTINUE is reachable without scrolling at 412 wide.
  const inProgress = status === 'active' && !!exp.activeLevel;
  const mapBlock = `<div class="expMap" aria-label="Expedition map">
      <div class="expPath" aria-hidden="true"></div>
      ${nodes}
    </div>`;
  return `<div class="expWrap v-screen${inProgress ? ' expCompact' : ''}">
    <div class="expHead">
      <button type="button" id="expBackBtn" class="v-btn v-btn--icon" aria-label="Home">${icon('home', 22)}</button>
      <div class="expHeadText">
        <div class="expTitle">Expedition</div>
        <div class="expSub">${esc(sub)}</div>
      </div>
      <div class="expCurrencies" aria-label="Your balance">
        ${currencyDisplay({ kind: 'coins', amount: opts.coins || 0 })}
        ${currencyDisplay({ kind: 'crystals', amount: opts.crystals || 0 })}
      </div>
    </div>
    ${noticeHtml(opts.notice)}
    ${inProgress ? junction : mapBlock}
    ${inProgress ? mapBlock : junction}
    <div class="expMapFoot">
      <button type="button" id="expHomeBtn" class="v-btn v-btn--secondary v-btn--block">${icon('home', 18)}<span class="v-btn__label">HOME</span></button>
    </div>
  </div>
  <div id="expConfirm" class="v-modal" role="dialog" aria-modal="true" aria-label="Confirm route"></div>`;
}

export function confirmHtml(routeId, reward) {
  const d = ROUTES[routeId] || ROUTES.safe;
  const r = reward || levelReward(0, routeId);
  const extra = d.treasure ? ' A treasure is hidden in this level.' : '';
  return `<div class="v-modal__panel expConfirmPanel expRoute--${d.id}">
    <div class="v-modal__head">
      <div class="v-modal__title">${esc(d.name)}</div>
      ${rarityBadge({ rarity: d.rarity, label: d.difficultyLabel })}
    </div>
    <div class="expConfirmBlock">
      <div class="expConfirmLabel">Risks</div>
      <div class="v-modal__body">${esc(d.risk)}${extra} Difficulty: ${esc(d.difficultyLabel)}.</div>
    </div>
    <div class="expConfirmBlock">
      <div class="expConfirmLabel">Rewards</div>
      <div class="expConfirmReward">${rewardBits(r)}</div>
      <div class="v-modal__body">${esc(d.rewardCategory)} on level clear.</div>
    </div>
    <div class="v-modal__actions">
      <button type="button" id="expCancelBtn" class="v-btn v-btn--secondary">Cancel</button>
      <button type="button" id="expStartBtn" class="v-btn v-btn--primary" data-confirm-route="${d.id}">${icon('pickaxe', 18)}<span class="v-btn__label">Start level</span></button>
    </div>
  </div>`;
}

export function resultHtml(exp, earned) {
  const e = earned || { coins: 0, xp: 0, crystals: 0 };
  const s = exp.stats || { score: 0, depth: 0, gems: 0, treasures: 0 };
  const stat = (label, value, iconName) => `<div class="expStatCard">
    <span class="expStatIcon">${icon(iconName, 20)}</span>
    <span class="expStatValue">${esc(value)}</span>
    <span class="expStatLabel">${esc(label)}</span>
  </div>`;
  const levelsDone = exp.levels.filter((l) => l.completed).length;
  const title = exp.failed ? 'Expedition ended' : 'Expedition complete';
  const sub = exp.failed ? `You cleared ${levelsDone} of ${exp.levels.length} levels` : `All ${exp.levels.length} levels cleared`;
  return `<div class="expWrap expResultWrap v-screen">
    <div class="expResultHero">
      <div class="expResultBadge" aria-hidden="true">${icon(exp.failed ? 'hazard' : 'trophy', 34)}</div>
      <div class="expTitle">${title}</div>
      <div class="expSub">${esc(sub)}</div>
    </div>
    <div class="expResultScore">
      <div class="expScoreLabel">Final score</div>
      <div class="expScoreValue">${esc(s.score || 0)}</div>
    </div>
    <div class="expStatsGrid">
      ${stat('Depth reached', `${s.depth || 0} m`, 'depth')}
      ${stat('Gems collected', s.gems || 0, 'gems')}
      ${stat('Treasures found', s.treasures || 0, 'chest')}
      ${stat('XP earned', e.xp || 0, 'star')}
      ${stat('Coins earned', e.coins || 0, 'coin')}
      ${stat('Crystals earned', e.crystals || 0, 'crystal')}
    </div>
    <div class="expActions">
      <button type="button" id="expPlayAgainBtn" class="v-btn v-btn--primary v-btn--block">${icon('pickaxe', 20)}<span class="v-btn__label">PLAY AGAIN</span></button>
      <button type="button" id="expResultHomeBtn" class="v-btn v-btn--secondary v-btn--block">${icon('home', 18)}<span class="v-btn__label">HOME</span></button>
    </div>
  </div>`;
}

export { levelTargetRows, LEVEL_REWARD_BASE };
