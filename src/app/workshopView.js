// VEIN 2.0 Workshop screen markup. Kit classes and tokens only.
import { icon } from './icons.js';
import { currencyDisplay } from './components.js';
import {
  UPGRADE_IDS, MAX_UPGRADE_LEVEL, UPGRADE_META, PRICE_TABLE,
  clampLevel, effectText, priceFor,
} from '../engine/upgrades.js';

const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function workshopCardHtml(id, levels, coins) {
  const meta = UPGRADE_META[id] || { name: id, icon: 'upgrades' };
  const level = clampLevel(levels && levels[id]);
  const maxed = level >= MAX_UPGRADE_LEVEL;
  const price = maxed ? 0 : priceFor(id, level);
  const afford = !maxed && Number(coins) >= price;
  const nowText = effectText(id, level);
  const nextText = maxed ? '' : effectText(id, level + 1);
  const badge = maxed ? '<span class="v-badge v-badge--legendary">MAXED</span>' : '';
  const effectRows = `<div class="wsEffectRow wsEffectNow"><span class="wsEffectLabel">Now</span><span class="wsEffectVal">${esc(nowText)}</span></div>`
    + (maxed ? '' : `<div class="wsEffectRow wsEffectNext"><span class="wsEffectLabel">Next</span><span class="wsEffectVal">${esc(nextText)}</span></div>`);
  const buyRow = maxed ? '' : `<div class="wsBuyRow">
      <span class="wsPrice${afford ? '' : ' is-poor'}" aria-label="Price ${price} coins">${icon('coin', 16)}<span>${price}</span></span>
      <button type="button" class="v-btn ${afford ? 'v-btn--primary' : 'v-btn--secondary'} wsBuyBtn${afford ? '' : ' is-poor'}" data-buy-upgrade="${esc(id)}" data-level="${level}"${afford ? '' : ' aria-disabled="true"'} aria-label="Upgrade ${esc(meta.name)} for ${price} coins">
        <span class="v-spinner" aria-hidden="true"></span>${icon('upgrades', 18)}<span class="v-btn__label">Upgrade</span>
      </button>
    </div>`;
  return `<div class="wsCard${maxed ? ' is-maxed' : ''}${afford ? ' is-afford' : ''}" data-upgrade-card="${esc(id)}">
    <div class="wsCardHead">
      <span class="wsCardIcon">${icon(meta.icon, 22)}</span>
      <div class="wsCardText">
        <div class="wsCardName">${esc(meta.name)}</div>
        <div class="wsCardLv">Level ${level} / ${MAX_UPGRADE_LEVEL}</div>
      </div>
      ${badge}
    </div>
    <div class="wsEffects">${effectRows}</div>
    ${buyRow}
  </div>`;
}

export function workshopHtml(data) {
  const { levels = {}, coins = 0, crystals = 0 } = data || {};
  const cards = UPGRADE_IDS.map((id) => workshopCardHtml(id, levels, coins)).join('');
  return `<div class="wsWrap v-screen">
    <div class="wsHead">
      <button type="button" id="workshopBack" class="v-btn v-btn--icon" aria-label="Back to Home">${icon('arrowLeft', 22)}</button>
      <div class="wsHeadText">
        <div class="wsTitle">WORKSHOP</div>
        <div class="wsSub">Upgrades boost your Expedition runs.</div>
      </div>
      <div class="wsBalances" aria-label="Your balance">
        ${currencyDisplay({ id: 'wsCoins', kind: 'coins', amount: coins })}
        ${currencyDisplay({ id: 'wsCrystals', kind: 'crystals', amount: crystals })}
      </div>
    </div>
    <div id="wsFloatSlot"></div>
    <div class="wsList">${cards}</div>
  </div>`;
}

export const WORKSHOP_PRICES = PRICE_TABLE;
