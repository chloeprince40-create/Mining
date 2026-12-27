// VEIN 2.0 Collection screen (3.18). Kit classes and tokens only.
import { icon } from './icons.js';
import { currencyDisplay, progressBar } from './components.js';
import {
  DISCOVERIES, DISCOVERY_BY_ID, DISCOVERY_TOTAL, DISCOVERY_CATEGORIES, RARITY_LABEL,
} from '../engine/discoveries.js';

const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const COLLECTION_FILTERS = Object.freeze([{ id: 'all', label: 'All' }, ...DISCOVERY_CATEGORIES]);

function filterDefs(filter) {
  if (!filter || filter === 'all') return DISCOVERIES;
  return DISCOVERIES.filter((d) => d.category === filter);
}

function tileHtml(def, found) {
  const r = def.rarity;
  const known = !!found;
  const label = RARITY_LABEL[r] || r;
  const aria = known ? `${def.name}, ${label}` : `Undiscovered ${label} find`;
  return `<button type="button" class="colTile r-${esc(r)} ${known ? 'is-found' : 'is-locked'}${r === 'legendary' ? ' is-legendary' : ''}" data-col-tile="${esc(def.id)}" aria-label="${esc(aria)}">
    <span class="colTileArt" aria-hidden="true">${icon(def.icon, 28)}</span>
    ${known ? `<span class="colTileName">${esc(def.name)}</span>` : '<span class="colTileName colTileNoName" aria-hidden="true"></span>'}
    <span class="colTileRarity">${esc(label)}</span>
    ${known && found.count > 1 ? `<span class="colTileCount">×${esc(found.count)}</span>` : ''}
  </button>`;
}

function detailHtml(def, found) {
  const r = def.rarity;
  const label = RARITY_LABEL[r] || r;
  if (!found) {
    return `<div class="colDetailBackdrop" id="colDetail" data-col-backdrop>
      <div class="colDetailPanel r-${esc(r)} is-locked" role="dialog" aria-modal="true" aria-label="Undiscovered find">
        <button type="button" class="v-btn v-btn--icon colDetailClose" data-col-close aria-label="Close">${icon('x', 20)}</button>
        <div class="colDetailArt" aria-hidden="true">${icon(def.icon, 44)}</div>
        <div class="colDetailBadges"><span class="colDetailRarity">${esc(label)}</span></div>
        <div class="colDetailName">Undiscovered</div>
        <p class="colDetailHint">${icon('lock', 14)}<span>${esc(def.hint)}</span></p>
      </div>
    </div>`;
  }
  const when = found.first ? `First found ${esc(found.first)}` : 'First found';
  const times = found.count > 1 ? ` · ×${esc(found.count)}` : '';
  return `<div class="colDetailBackdrop" id="colDetail" data-col-backdrop>
    <div class="colDetailPanel r-${esc(r)} is-found${r === 'legendary' ? ' is-legendary' : ''}" role="dialog" aria-modal="true" aria-label="${esc(def.name)}">
      <button type="button" class="v-btn v-btn--icon colDetailClose" data-col-close aria-label="Close">${icon('x', 20)}</button>
      <div class="colDetailArt" aria-hidden="true">${icon(def.icon, 44)}</div>
      <div class="colDetailBadges"><span class="colDetailRarity">${esc(label)}</span></div>
      <div class="colDetailName">${esc(def.name)}</div>
      <p class="colDetailDesc">${esc(def.desc)}</p>
      <div class="colDetailMeta">${icon('tick', 14)}<span>${when}${times}</span></div>
    </div>
  </div>`;
}

export function collectionHtml(data) {
  const { found = {}, filter = 'all', selected = null, coins = 0, crystals = 0 } = data || {};
  const total = DISCOVERY_TOTAL;
  const foundN = DISCOVERIES.reduce((n, d) => n + (found[d.id] ? 1 : 0), 0);
  const filters = COLLECTION_FILTERS.map((f) => {
    const defs = filterDefs(f.id);
    const n = defs.reduce((a, d) => a + (found[d.id] ? 1 : 0), 0);
    const active = f.id === filter;
    return `<button type="button" class="colChip${active ? ' is-active' : ''}" data-col-filter="${esc(f.id)}" aria-pressed="${active ? 'true' : 'false'}">
      <span class="colChipLabel">${esc(f.label)}</span><span class="colChipCount">${n}/${defs.length}</span>
    </button>`;
  }).join('');
  const defs = filterDefs(filter);
  const tiles = defs.map((d) => tileHtml(d, found[d.id])).join('');
  const selDef = selected ? DISCOVERY_BY_ID[selected] : null;
  const detail = selDef ? detailHtml(selDef, found[selDef.id]) : '';
  return `<div class="colWrap v-screen">
    <div class="colHead">
      <button type="button" id="collectionBack" class="v-btn v-btn--icon" aria-label="Back to Home">${icon('arrowLeft', 22)}</button>
      <div class="colHeadText">
        <div class="colTitle">COLLECTION</div>
        <div class="colFound" id="colFoundCount">${foundN} / ${total} found</div>
      </div>
      <div class="colBalances" aria-label="Your balance">
        ${currencyDisplay({ id: 'colCoins', kind: 'coins', amount: coins })}
        ${currencyDisplay({ id: 'colCrystals', kind: 'crystals', amount: crystals })}
      </div>
    </div>
    <div id="colProgress" class="colProgress">${progressBar({ value: total ? foundN / total : 0, showValue: false, label: 'Collection progress' })}</div>
    <div class="colFilters" role="group" aria-label="Filter discoveries">${filters}</div>
    <div class="colGrid" role="list">${tiles}</div>
  </div>${detail}`;
}

export const COLLECTION_TOTAL = DISCOVERY_TOTAL;
