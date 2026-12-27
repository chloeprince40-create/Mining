// VEIN 2.0 Profile and Achievements screen markup. Kit classes and tokens only.
import { icon } from './icons.js';
import { currencyDisplay, progressBar } from './components.js';
import { ACHIEVEMENT_TIER_LABEL } from '../engine/achievements.js';

const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function flagHtml(code) {
  const c = String(code || '').toUpperCase();
  if (/^[A-Z]{2}$/.test(c)) return `<img class="profFlag" src="./flags/${c.toLowerCase()}.svg" width="22" height="15" alt="${esc(c)}" loading="lazy">`;
  return '';
}

function rewardChips(reward) {
  const r = reward || {};
  const bits = [];
  if (r.coins) bits.push(`<span class="achRewardBit">${icon('coin', 14)}${esc(r.coins)}</span>`);
  if (r.xp) bits.push(`<span class="achRewardBit">${icon('star', 14)}${esc(r.xp)} XP</span>`);
  if (r.crystals) bits.push(`<span class="achRewardBit achRewardBit--crystal">${icon('crystal', 14)}${esc(r.crystals)}</span>`);
  return bits.join('');
}

function statCell(label, value, sub) {
  return `<div class="profStat">
    <div class="profStatLabel">${esc(label)}</div>
    <div class="profStatValue">${esc(value)}</div>
    ${sub ? `<div class="profStatSub">${esc(sub)}</div>` : ''}
  </div>`;
}

export function profileHtml(data) {
  const d = data || {};
  const stats = d.stats || {};
  const lvl = d.level || { level: 1, xpIntoLevel: 0, xpToNextLevel: 80, progress: 0, xp: 0 };
  const next = lvl.level + 1;
  const rw = d.nextReward || { coins: 0, crystals: 0 };
  const name = d.name || 'Miner';
  const joined = d.joined || '';
  const country = d.country ? String(d.country).toUpperCase() : '';
  const editing = !!d.editing;
  const nameBlock = editing
    ? `<div class="profNameEdit">
        <label class="profLabel" for="profileNameInput">Player name (2-16 characters, letters, numbers, spaces, _ - .)</label>
        <input id="profileNameInput" class="profNameInput" type="text" maxlength="16" autocomplete="off" spellcheck="false" value="${esc(name === 'Miner' && !d.hasName ? '' : name)}" aria-label="Player name">
        <div class="profNameActions">
          <button type="button" class="v-btn v-btn--primary" data-prof-action="save-name">${icon('tick', 18)}<span class="v-btn__label">Save name</span></button>
          <button type="button" class="v-btn v-btn--secondary" data-prof-action="cancel-name">${icon('x', 18)}<span class="v-btn__label">Cancel</span></button>
        </div>
        ${d.editError ? `<div class="profNameError" role="alert">${esc(d.editError)}</div>` : ''}
      </div>`
    : `<div class="profNameRow">
        <div class="profName" id="profileName">${esc(name)}</div>
        <button type="button" class="v-btn v-btn--secondary profEditBtn" data-prof-action="edit-name" aria-label="Edit player name">${icon('workshop', 18)}<span class="v-btn__label">Edit name</span></button>
      </div>`;

  const dateText = joined ? `Joined ${joined}` : 'Joined date saved on this device';
  return `<div class="profWrap v-screen">
    <div class="profHead">
      <button type="button" id="profileBack" class="v-btn v-btn--icon" aria-label="Back to Home">${icon('arrowLeft', 22)}</button>
      <div class="profHeadText">
        <div class="profTitle">PROFILE</div>
        <div class="profSub">${esc(dateText)}${country ? ` · ${esc(country)}` : ''}</div>
      </div>
      <div class="profBalances" aria-label="Your balance">
        ${currencyDisplay({ id: 'profCoins', kind: 'coins', amount: d.coins || 0 })}
        ${currencyDisplay({ id: 'profCrystals', kind: 'crystals', amount: d.crystals || 0 })}
      </div>
    </div>

    <section class="profCard" aria-label="Player">
      <div class="profIdentity">
        <div class="profBadge" id="profileLevelBadge">Lv ${esc(lvl.level)}</div>
        <div class="profIdentityText">
          ${nameBlock}
          <div class="profMeta">
            ${flagHtml(country)}
            <span>${country ? esc(country) : 'No country set'}</span>
            ${stats.streak ? `<span class="profMetaDot">·</span><span>${esc(stats.streak)}-day streak</span>` : ''}
          </div>
        </div>
      </div>
    </section>

    <section class="profCard" aria-label="Level and XP">
      <div class="profCardHead">
        <div class="profCardTitle">Level ${esc(lvl.level)}</div>
        <div class="profCardMeta">${esc(lvl.xpIntoLevel)} / ${esc(lvl.xpToNextLevel)} XP to Level ${esc(next)}</div>
      </div>
      ${progressBar({ value: lvl.progress || 0, showValue: false, label: 'XP to next level' })}
      <div class="profNote">Total XP: ${esc(lvl.xp != null ? lvl.xp : ((d.stats && d.stats.xp) || 0))} · Next reward at Level ${esc(next)}: +${esc(rw.coins)} coins${rw.crystals ? ' + 1 crystal' : ''}</div>
    </section>

    <section class="profCard" aria-label="Statistics">
      <div class="profCardHead"><div class="profCardTitle">Statistics</div><div class="profCardMeta">From this save</div></div>
      <div class="profStats">
        ${statCell('Best depth', (stats.bestDepth || 0) + ' m')}
        ${statCell('Best score', stats.bestScore || 0)}
        ${statCell('Runs finished', stats.runs || 0)}
        ${statCell('Expeditions finished', stats.expeditions || 0)}
        ${statCell('Gems', stats.gems || 0)}
        ${statCell('Rocks cracked', stats.rocks || 0)}
        ${statCell('Discoveries', `${stats.discoveries || 0} / ${stats.discoveriesTotal || 55}`)}
        ${statCell('Achievements', `${stats.achievements || 0} / ${stats.achievementsTotal || 0}`)}
        ${statCell('Weekly best', stats.weeklyBest || 0, stats.weeklyPeriod ? stats.weeklyPeriod : 'No weekly run yet')}
        ${statCell('Multiplayer wins', stats.mpWins || 0)}
        ${statCell('Coins earned', stats.coinsEarned || 0)}
        ${statCell('Day streak', stats.streak || 0)}
      </div>
    </section>

    <section class="profCard" aria-label="Links">
      <button type="button" class="profLink" data-prof-action="open-achievements" aria-label="Open Achievements">
        <span class="profLinkIcon">${icon('achievements', 20)}</span>
        <span class="profLinkText"><span class="profLinkTitle">Achievements</span><span class="profLinkSub">${esc(stats.achievements || 0)} / ${esc(stats.achievementsTotal || 0)} unlocked</span></span>
        <span class="profLinkChevron" aria-hidden="true">›</span>
      </button>
      <button type="button" class="profLink" data-prof-action="open-miner" aria-label="Change miner look">
        <span class="profLinkIcon">${icon('pickaxe', 20)}</span>
        <span class="profLinkText"><span class="profLinkTitle">Miner look</span><span class="profLinkSub">Colours and gear · same entry as Settings</span></span>
        <span class="profLinkChevron" aria-hidden="true">›</span>
      </button>
    </section>
  </div>`;
}

function achievementCard(item) {
  const def = item.def;
  const pct = Math.max(0, Math.min(1, item.pct || 0));
  const tier = def.tier;
  const tierLabel = ACHIEVEMENT_TIER_LABEL[tier] || tier;
  const status = item.unlocked
    ? `<span class="v-badge achBadgeUnlocked">${icon('tick', 12)}Unlocked</span>`
    : `<span class="achStatus">${esc(item.value)} / ${esc(item.target)}</span>`;
  return `<div class="achCard${item.unlocked ? ' is-unlocked' : ''} t-${esc(tier)}" data-ach-id="${esc(def.id)}" data-ach-state="${item.unlocked ? 'unlocked' : item.done ? 'ready' : 'locked'}">
    <div class="achCardHead">
      <span class="achIcon" aria-hidden="true">${icon(def.icon, 22)}</span>
      <div class="achText">
        <div class="achNameRow"><span class="achName">${esc(def.name)}</span><span class="achTier t-${esc(tier)}">${esc(tierLabel)}</span></div>
        <div class="achLine">${esc(def.line)}</div>
      </div>
      ${status}
    </div>
    ${progressBar({ value: pct, rarity: item.unlocked ? 'uncommon' : undefined, showValue: false, label: def.name })}
    <div class="achCardFoot">
      <span class="achRewards" aria-label="Reward">${rewardChips(def.reward)}</span>
      <span class="achProgressText">${esc(item.value)} / ${esc(item.target)}</span>
    </div>
  </div>`;
}

export function achievementsHtml(data) {
  const d = data || {};
  const total = d.total || 0;
  const unlocked = d.unlockedCount || 0;
  const pct = total > 0 ? unlocked / total : 0;
  const groups = (d.groups || []).map((g) => {
    const cards = g.items.map(achievementCard).join('');
    return `<section class="achGroup" aria-label="${esc(g.label)}">
      <div class="achGroupHead"><div class="achGroupTitle">${esc(g.label)}</div><div class="achGroupMeta">${esc(g.unlocked)} / ${esc(g.total)} unlocked</div></div>
      <div class="achGrid">${cards}</div>
    </section>`;
  }).join('');
  return `<div class="achWrap v-screen">
    <div class="achHead">
      <button type="button" id="achievementsBack" class="v-btn v-btn--icon" aria-label="Back">${icon('arrowLeft', 22)}</button>
      <div class="achHeadText">
        <div class="achTitle">ACHIEVEMENTS</div>
        <div class="achSub">${esc(unlocked)} / ${esc(total)} unlocked</div>
      </div>
      <div class="achBalances" aria-label="Your balance">
        ${currencyDisplay({ id: 'achCoins', kind: 'coins', amount: d.coins || 0 })}
        ${currencyDisplay({ id: 'achCrystals', kind: 'crystals', amount: d.crystals || 0 })}
      </div>
    </div>
    <div class="achSummary">
      ${progressBar({ value: pct, showValue: false, label: 'Achievements progress' })}
      <div class="achNote">Progress counts automatically from real play and is kept in your save. Start with any goal below: every unlocked achievement pays its reward once. Gold, silver and bronze show how long the goal takes.</div>
      <div class="achLegend" aria-label="Tier legend">
        <span class="achTier t-bronze">Bronze</span>
        <span class="achTier t-silver">Silver</span>
        <span class="achTier t-gold">Gold</span>
      </div>
    </div>
    ${groups}
  </div>`;
}
