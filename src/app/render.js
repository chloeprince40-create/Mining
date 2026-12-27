
import { CANVAS } from './tokens.js';

function hexToRgb(h) {
  if (!h) return null;
  h = h.replace('#','');
  if (h.length === 3) h = h.split('').map(c=>c+c).join('');
  const n = parseInt(h,16);
  return { r:(n>>16)&255, g:(n>>8)&255, b:n&255 };
}
function colorDist(a,b) {
  const ra=hexToRgb(a), rb=hexToRgb(b);
  if (!ra || !rb) return 999;
  return Math.sqrt((ra.r-rb.r)**2+(ra.g-rb.g)**2+(ra.b-rb.b)**2);
}
// ensure opponent readable: if their suit/helmet too close to ours, use cyan/magenta accent
export function pickContrastAccent(selfColors, oppColors) {
  const selfSuit = (selfColors && selfColors.suit) || '#4a74b8';
  const oppSuit = (oppColors && oppColors.suit) || '#4a74b8';
  const oppHelmet = (oppColors && oppColors.helmet) || '#ffe06a';
  const close = colorDist(selfSuit, oppSuit) < 90 || colorDist(selfSuit, oppHelmet) < 90;
  if (!close) return oppHelmet || '#ffe06a';
  // pick cyan or magenta whichever is farther from self suit
  const cyan = '#00e5ff', mag = '#ff4fd8';
  return colorDist(selfSuit, cyan) > colorDist(selfSuit, mag) ? cyan : mag;
}
import { T as TILE } from '../engine/gen.js';
import { CONFIG } from '../engine/config.js';
import { rockHpAt } from '../engine/engine.js';
// Canvas 2D renderer. Pure view: reads a game object and draws.
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    // track canvas save/restore depth so drawMiner can verify balance
    const _ctx = this.ctx;
    let _depth = 0;
    const _save = _ctx.save.bind(_ctx);
    const _restore = _ctx.restore.bind(_ctx);
    _ctx.save = () => { _depth++; return _save(); };
    _ctx.restore = () => { _depth--; return _restore(); };
    this._saveDepth = () => _depth;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.T = 32;
    this.cssW = 0;
    this.cssH = 0;
    this.camY = 0; // world px
    this.camTarget = 0;
    this.playerVisual = { row: 0, col: 3, t: 1 };
    this.moveAnim = null; // {fromRow,fromCol,toRow,toCol,start, dur:0.09}
    this.gems = []; // {x,y,t0}
    this.rockFalls = []; // {fromRow,toRow,col,start}
    this.lavaRow = null;    this.remotePlayers = []; // [{pid,country,row,col,alive,score}]
    this.minerColors = null;
    this.scorePops = [];
    this.floats = [];
    this.shake = 0;
    this.shakeT = 0;
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.particles = [];
    this.maxParticles = 40;
    this.rockDrops = [];
    this.hitFlash = null;
    this.blasts = [];
    this.milestoneFlash = 0;
    this.milestoneFlashStart = 0;
    this.shieldPop = null;
    this.dust = null;
    this.sprites = {};
    this.lastFrame = 0;
    this.camInitialized = false;
    this.frameTimes = [];
    this.lowDpr = false;
    this.soilImg = null;
    this.rockImg = null;
    this.texturesReady = false;
    this.texStarted = false;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.T = Math.floor(Math.min(w, 560) / 7);
    if (this.T < 40) this.T = 40;
    this.cssW = this.T * 7;
    // Reserve the bottom stack: HUD + chain row + MP room strip (about 132px total).
    this.cssH = Math.max(200, h - 132);
    this.canvas.style.width = this.cssW + 'px';
    this.canvas.style.height = this.cssH + 'px';
    this.canvas.style.left = (w - this.cssW) / 2 + 'px';
    this.canvas.style.top = '0px';
    this.dpr = this.lowDpr ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.cssW * this.dpr);
    this.canvas.height = Math.floor(this.cssH * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    try { this.ctx.imageSmoothingQuality = 'high'; } catch {}
    this.buildSprites();
  }

  buildSprites() {
    const T = this.T;
    const off = (w, h) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    };
    const rr = (x, r, x0, y0, w, h) => {
      x.beginPath();
      if (x.roundRect) x.roundRect(x0, y0, w, h, r);
      else x.rect(x0, y0, w, h);
    };
    // dirt: grain and pebble detail with a lit top and shaded base
    {
      const c = off(Math.round(T * this.dpr), Math.round(T * this.dpr));
      const x = c.getContext('2d'); x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const dg = x.createLinearGradient(0, 0, 0, T);
      dg.addColorStop(0, '#6b5a4a');
      dg.addColorStop(0.4, '#5a4a3e');
      dg.addColorStop(1, '#3a2e24');
      rr(x, 3, 1, 1, T - 2, T - 2);
      x.fillStyle = dg;
      x.fill();
      // grain
      for (let i = 0; i < 14; i++) {
        const px = (i * 13 + 3) % (T - 6) + 3;
        const py = (i * 17 + 5) % (T - 6) + 3;
        x.fillStyle = i % 2 ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.08)';
        x.fillRect(px, py, i % 3 === 0 ? 3 : 2, i % 3 === 0 ? 2 : 1);
      }
      // pebbles
      x.fillStyle = 'rgba(0,0,0,0.35)';
      x.beginPath(); x.arc(T*0.25, T*0.7, T*0.06, 0, Math.PI*2); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.12)';
      x.beginPath(); x.arc(T*0.7, T*0.3, T*0.05, 0, Math.PI*2); x.fill();
      // top light edge
      x.strokeStyle = 'rgba(255,255,255,0.18)';
      x.lineWidth = 1;
      x.beginPath(); x.moveTo(2, 2); x.lineTo(T-2, 2); x.stroke();
      // border
      rr(x, 3, 1, 1, T - 2, T - 2);
      x.strokeStyle = 'rgba(0,0,0,0.6)';
      x.lineWidth = 1.5;
      x.stroke();
      this.sprites['dirt0'] = c;
      this.sprites['dirt1'] = c;
      this.sprites['dirt2'] = c;
      this.sprites['dirt3'] = c;
    }
    // mined tunnel: dark tunnel with pick marks
    {
      const c = off(Math.round(T * this.dpr), Math.round(T * this.dpr));
      const x = c.getContext('2d'); x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const g = x.createLinearGradient(0, 0, T, T);
      g.addColorStop(0, '#1e1612');
      g.addColorStop(1, '#120c09');
      x.fillStyle = g;
      x.fillRect(0, 0, T, T);
      // tunnel texture: horizontal strata + small rubble dots
      x.strokeStyle = 'rgba(255,255,255,0.07)';
      x.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        x.beginPath();
        x.moveTo(1, 4 + i * (T / 4));
        x.lineTo(T - 1, 7 + i * (T / 4));
        x.stroke();
      }
      x.fillStyle = 'rgba(255,255,255,0.05)';
      for (let i = 0; i < 6; i++) {
        const px = (i * 13 + 3) % (T - 4);
        const py = (i * 17 + 5) % (T - 4);
        x.fillRect(px, py, 2, 2);
      }
      this.sprites.empty = c;
    }
    // rock: chipped stone with light top edge, shaded base, cracks
    for (let v = 0; v < 2; v++) {
      const c = off(Math.round(T * this.dpr), Math.round(T * this.dpr));
      const x = c.getContext('2d'); x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const g = x.createLinearGradient(0, 0, 0, T);
      g.addColorStop(0, v ? '#9a9690' : '#8a8680');
      g.addColorStop(0.5, v ? '#6e6a66' : '#64605c');
      g.addColorStop(1, v ? '#3e3a36' : '#34302c');
      rr(x, 4, 1, 1, T - 2, T - 2);
      x.fillStyle = g;
      x.fill();
      // top light edge
      x.strokeStyle = 'rgba(255,255,255,0.22)';
      x.lineWidth = 1.5;
      x.beginPath(); x.moveTo(3, 3); x.lineTo(T-3, 3); x.stroke();
      // base shadow
      x.fillStyle = 'rgba(0,0,0,0.35)';
      x.fillRect(2, T-6, T-4, 4);
      rr(x, 4, 1, 1, T - 2, T - 2);
      x.strokeStyle = 'rgba(0,0,0,0.75)';
      x.lineWidth = 1.5;
      x.stroke();
      // cracks
      x.strokeStyle = 'rgba(0,0,0,0.7)';
      x.lineWidth = 1;
      x.beginPath();
      x.moveTo(T * 0.22, T * 0.12);
      x.lineTo(T * 0.48, T * 0.48);
      x.lineTo(T * 0.28, T * 0.82);
      x.stroke();
      x.beginPath();
      x.moveTo(T * 0.62, T * 0.18);
      x.lineTo(T * 0.78, T * 0.55);
      x.stroke();
      // facet highlight
      x.fillStyle = 'rgba(255,255,255,0.14)';
      x.beginPath();
      x.moveTo(T * 0.18, T * 0.18);
      x.lineTo(T * 0.46, T * 0.14);
      x.lineTo(T * 0.36, T * 0.42);
      x.closePath();
      x.fill();
      // chips
      x.fillStyle = 'rgba(0,0,0,0.25)';
      x.beginPath(); x.arc(T*0.72, T*0.78, T*0.07, 0, Math.PI*2); x.fill();
      this.sprites['rock' + v] = c;
    }
    // hard rock: dark solid tile with a white cross
    {
      const c = off(Math.round(T * this.dpr), Math.round(T * this.dpr));
      const x = c.getContext('2d'); x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const g = x.createLinearGradient(0, 0, T, T);
      g.addColorStop(0, '#3a3a3a');
      g.addColorStop(1, '#1a1a1a');
      rr(x, 3, 1, 1, T - 2, T - 2);
      x.fillStyle = g;
      x.fill();
      rr(x, 3, 1, 1, T - 2, T - 2);
      x.strokeStyle = 'rgba(0,0,0,0.7)';
      x.lineWidth = 1.5;
      x.stroke();
      // crosshatch
      x.strokeStyle = 'rgba(255,255,255,0.18)';
      x.lineWidth = 1;
      x.beginPath();
      x.moveTo(3, 3); x.lineTo(T - 3, T - 3);
      x.moveTo(T - 3, 3); x.lineTo(3, T - 3);
      x.stroke();
      // white cross
      x.strokeStyle = 'rgba(255,255,255,0.7)';
      x.lineWidth = 2;
      x.beginPath();
      x.moveTo(T * 0.3, T * 0.3); x.lineTo(T * 0.7, T * 0.7);
      x.moveTo(T * 0.7, T * 0.3); x.lineTo(T * 0.3, T * 0.7);
      x.stroke();
      this.sprites.hardRock = c;
    }
    // rubble: three or four small angular dark-grey rocks in a low pile (~0.8 tile)
    {
      const c = off(Math.round(T * this.dpr), Math.round(T * this.dpr));
      const x = c.getContext('2d'); x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const rocks = [
        { cx: T * 0.35, cy: T * 0.72, r: T * 0.16, rot: 0.2 },
        { cx: T * 0.55, cy: T * 0.68, r: T * 0.14, rot: -0.4 },
        { cx: T * 0.45, cy: T * 0.55, r: T * 0.13, rot: 0.7 },
        { cx: T * 0.68, cy: T * 0.75, r: T * 0.12, rot: -0.1 },
      ];
      for (const rk of rocks) {
        const r = rk.r;
        const cx = rk.cx, cy = rk.cy;
        x.fillStyle = '#5a5a5a';
        x.strokeStyle = '#1a1a1a';
        x.lineWidth = 1;
        x.beginPath();
        x.moveTo(cx - r * 0.9, cy - r * 0.3);
        x.lineTo(cx - r * 0.2, cy - r * 0.9);
        x.lineTo(cx + r * 0.8, cy - r * 0.4);
        x.lineTo(cx + r * 0.6, cy + r * 0.7);
        x.lineTo(cx - r * 0.5, cy + r * 0.8);
        x.closePath();
        x.fill();
        x.stroke();
        // facet highlight
        x.fillStyle = 'rgba(255,255,255,0.12)';
        x.beginPath();
        x.moveTo(cx - r * 0.6, cy - r * 0.5);
        x.lineTo(cx + r * 0.1, cy - r * 0.7);
        x.lineTo(cx - r * 0.1, cy - r * 0.1);
        x.closePath();
        x.fill();
      }
      this.sprites.rubble = c;
    }
    // gems: juicy faceted jewels (distinct shapes + strong highlight)
    const gemDefs = CANVAS.gemShades;
    for (let i = 0; i < 2; i++) {
      const c = off(Math.round(T * this.dpr), Math.round(T * this.dpr));
      const x = c.getContext('2d'); x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const cx = T / 2, cy = T / 2;
      const g = gemDefs[i];
      // shape (no glow, solid gem)
      x.beginPath();
      if (g.shape === 'ruby') {
        for (let k = 0; k < 5; k++) {
          const a = (Math.PI * 2 / 5) * k - Math.PI / 2;
          const px = cx + T * 0.34 * Math.cos(a);
          const py = cy + T * 0.34 * Math.sin(a);
          if (k === 0) x.moveTo(px, py); else x.lineTo(px, py);
        }
      } else {
        // hexagon / round sapphire
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI / 3) * k - Math.PI / 2;
          const px = cx + T * 0.32 * Math.cos(a);
          const py = cy + T * 0.32 * Math.sin(a);
          if (k === 0) x.moveTo(px, py); else x.lineTo(px, py);
        }
      }
      x.closePath();
      const fill = x.createLinearGradient(cx - T * 0.2, cy - T * 0.28, cx + T * 0.2, cy + T * 0.3);
      fill.addColorStop(0, g.light);
      fill.addColorStop(0.55, g.fill);
      fill.addColorStop(1, g.dark);
      x.fillStyle = fill;
      x.fill();
      x.strokeStyle = 'rgba(255,255,255,0.55)';
      x.lineWidth = 1.2;
      x.stroke();
      // facets
      x.strokeStyle = 'rgba(255,255,255,0.35)';
      x.lineWidth = 1;
      x.beginPath(); x.moveTo(cx, cy - T * 0.28); x.lineTo(cx, cy + T * 0.28); x.stroke();
      x.beginPath(); x.moveTo(cx - T * 0.24, cy); x.lineTo(cx + T * 0.24, cy); x.stroke();
      x.beginPath(); x.moveTo(cx - T * 0.16, cy - T * 0.16); x.lineTo(cx + T * 0.16, cy + T * 0.16); x.stroke();
      // sparkle
      x.fillStyle = 'rgba(255,255,255,0.7)';
      x.beginPath(); x.arc(cx - T * 0.12, cy - T * 0.14, T * 0.04, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.45)';
      x.beginPath(); x.arc(cx + T * 0.1, cy - T * 0.04, T * 0.02, 0, Math.PI * 2); x.fill();
      this.sprites['gem' + i] = c;
    }
    // battery: battery shape with + terminal and charge level
    {
      const c = off(Math.round(T * this.dpr), Math.round(T * this.dpr));
      const x = c.getContext('2d'); x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      // body
      rr(x, 3, T * 0.18, T * 0.32, T * 0.6, T * 0.36);
      x.fillStyle = '#1e3a2a';
      x.fill();
      x.strokeStyle = CANVAS.highlight;
      x.lineWidth = 1.5;
      x.stroke();
      // charge level
      rr(x, 2, T * 0.22, T * 0.36, T * 0.52, T * 0.28);
      x.fillStyle = CANVAS.highlight;
      x.fill();
      // + terminal
      x.fillStyle = CANVAS.highlight;
      x.fillRect(T * 0.42, T * 0.2, T * 0.16, T * 0.14);
      x.fillStyle = '#fff';
      x.fillRect(T * 0.47, T * 0.22, T * 0.06, T * 0.1);
      x.fillRect(T * 0.44, T * 0.25, T * 0.12, T * 0.04);
      this.sprites.battery = c;
    }
    // item sprites: distinct silhouettes (not round gems)
    const make = (draw) => {
      const c = off(Math.round(T * this.dpr), Math.round(T * this.dpr));
      const x = c.getContext('2d'); x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      draw(x);
      return c;
    };

    this.sprites.speedPick = make((x) => {
      // lightning bolt
      x.fillStyle = CANVAS.gold;
      x.strokeStyle = '#7a5a00';
      x.lineWidth = Math.max(1.5, T * 0.06);
      x.beginPath();
      x.moveTo(T * 0.55, T * 0.08);
      x.lineTo(T * 0.35, T * 0.42);
      x.lineTo(T * 0.5, T * 0.42);
      x.lineTo(T * 0.4, T * 0.92);
      x.lineTo(T * 0.68, T * 0.5);
      x.lineTo(T * 0.52, T * 0.5);
      x.closePath();
      x.fill();
      x.stroke();
    });

    this.sprites.shield = make((x) => {
      // shield shape
      x.fillStyle = CANVAS.crystal;
      x.strokeStyle = '#ffffff';
      x.lineWidth = Math.max(2, T * 0.07);
      x.beginPath();
      x.moveTo(T * 0.5, T * 0.1);
      x.quadraticCurveTo(T * 0.85, T * 0.2, T * 0.85, T * 0.45);
      x.quadraticCurveTo(T * 0.85, T * 0.8, T * 0.5, T * 0.92);
      x.quadraticCurveTo(T * 0.15, T * 0.8, T * 0.15, T * 0.45);
      x.quadraticCurveTo(T * 0.15, T * 0.2, T * 0.5, T * 0.1);
      x.closePath();
      x.fill();
      x.stroke();
      x.strokeStyle = '#bfe7ff';
      x.lineWidth = Math.max(2, T * 0.06);
      x.beginPath();
      x.moveTo(T * 0.35, T * 0.5);
      x.lineTo(T * 0.47, T * 0.62);
      x.lineTo(T * 0.68, T * 0.38);
      x.stroke();
    });

    this.sprites.magnet = make((x) => {
      // horseshoe magnet
      x.strokeStyle = '#9b59b6';
      x.lineWidth = Math.max(4, T * 0.14);
      x.lineCap = 'round';
      x.beginPath();
      x.moveTo(T * 0.25, T * 0.2);
      x.lineTo(T * 0.25, T * 0.62);
      x.quadraticCurveTo(T * 0.25, T * 0.85, T * 0.5, T * 0.85);
      x.quadraticCurveTo(T * 0.75, T * 0.85, T * 0.75, T * 0.62);
      x.lineTo(T * 0.75, T * 0.2);
      x.stroke();
      // tips
      x.fillStyle = CANVAS.danger;
      x.fillRect(T * 0.18, T * 0.12, T * 0.14, T * 0.14);
      x.fillStyle = CANVAS.crystal;
      x.fillRect(T * 0.68, T * 0.12, T * 0.14, T * 0.14);
    });

    this.sprites.doubler = make((x) => {
      // diamond badge with x2
      x.fillStyle = CANVAS.danger;
      x.strokeStyle = '#ffffff';
      x.lineWidth = Math.max(2, T * 0.07);
      x.beginPath();
      x.moveTo(T * 0.5, T * 0.08);
      x.lineTo(T * 0.88, T * 0.5);
      x.lineTo(T * 0.5, T * 0.92);
      x.lineTo(T * 0.12, T * 0.5);
      x.closePath();
      x.fill();
      x.stroke();
      x.fillStyle = '#ffffff';
      x.font = 'bold ' + Math.floor(T * 0.34) + 'px system-ui';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText('2x', T * 0.5, T * 0.52);
    });

    this.sprites.bomb = make((x) => {
      // bomb with fuse
      x.fillStyle = '#333';
      x.strokeStyle = '#fff';
      x.lineWidth = Math.max(2, T * 0.07);
      x.beginPath();
      x.arc(T * 0.5, T * 0.58, T * 0.3, 0, Math.PI * 2);
      x.fill();
      x.stroke();
      // fuse
      x.strokeStyle = CANVAS.gold;
      x.lineWidth = Math.max(2, T * 0.08);
      x.beginPath();
      x.moveTo(T * 0.5, T * 0.28);
      x.quadraticCurveTo(T * 0.62, T * 0.12, T * 0.55, T * 0.06);
      x.stroke();
      x.fillStyle = CANVAS.danger;
      x.beginPath();
      x.arc(T * 0.55, T * 0.06, T * 0.06, 0, Math.PI * 2);
            x.fill();

    });

    this.sprites.ghost = make((x) => {
      // ghostly figure
      const g = x.createRadialGradient(T * 0.5, T * 0.45, T * 0.05, T * 0.5, T * 0.5, T * 0.45);
      g.addColorStop(0, 'rgba(220,240,255,0.95)');
      g.addColorStop(1, 'rgba(120,180,255,0.2)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(T * 0.5, T * 0.4, T * 0.3, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = 'rgba(180,220,255,0.35)';
      x.beginPath();
      if (x.ellipse) x.ellipse(T * 0.5, T * 0.72, T * 0.22, T * 0.14, 0, 0, Math.PI * 2);
      else x.arc(T * 0.5, T * 0.72, T * 0.18, 0, Math.PI * 2);
      x.fill();
    });

    this.sprites.geode = make((x) => {
      // cluster of small gems
      const pts = [[0.5,0.35],[0.32,0.55],[0.68,0.55],[0.42,0.78],[0.6,0.8]];
      for (const [px,py] of pts) {
        x.fillStyle = '#FFD700';
        x.strokeStyle = '#7a5a00';
        x.lineWidth = 1;
        x.beginPath();
        const cx = T * px, cy = T * py, r = T * 0.12;
        for (let k = 0; k < 8; k++) {
          const a = (Math.PI / 4) * k;
          const rr = k % 2 === 0 ? r : r * 0.6;
          const xx = cx + rr * Math.cos(a);
          const yy = cy + rr * Math.sin(a);
          if (k === 0) x.moveTo(xx, yy); else x.lineTo(xx, yy);
        }
        x.closePath();
        x.fill();
        x.stroke();
      }
    });

    this.sprites.candle = make((x) => {
      // candle body
      x.fillStyle = '#f5e6c8';
      x.fillRect(T * 0.4, T * 0.45, T * 0.2, T * 0.4);
      x.strokeStyle = '#7a5a00';
      x.lineWidth = 1;
      x.strokeRect(T * 0.4, T * 0.45, T * 0.2, T * 0.4);
      // flame
      const g = x.createRadialGradient(T * 0.5, T * 0.38, 1, T * 0.5, T * 0.38, T * 0.16);
      g.addColorStop(0, '#fff7c2');
      g.addColorStop(0.5, '#ff9f43');
      g.addColorStop(1, 'rgba(255,100,0,0)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(T * 0.5, T * 0.38, T * 0.16, 0, Math.PI * 2);
      x.fill();
      // wick
      x.strokeStyle = '#3a2e24';
      x.lineWidth = 1;
      x.beginPath();
      x.moveTo(T * 0.5, T * 0.45);
      x.lineTo(T * 0.5, T * 0.34);
      x.stroke();
    });

    // falling sand: warm mound in the roof, with a stream of golden grains.
    const c = off(Math.round(T * this.dpr), Math.round(T * this.dpr));
    const x = c.getContext('2d'); x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const cx = T * 0.5;
    const by = T * 0.04;
    const mound = x.createLinearGradient(cx, by + T * 0.02, cx, by + T * 0.42);
    mound.addColorStop(0, '#f7e7bc');
    mound.addColorStop(0.4, '#e3c17a');
    mound.addColorStop(1, '#8f6530');
    x.fillStyle = mound;
    x.beginPath();
    if (x.ellipse) x.ellipse(cx, by + T * 0.22, T * 0.38, T * 0.22, 0, 0, Math.PI * 2);
    else x.arc(cx, by + T * 0.22, T * 0.3, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = 'rgba(255,248,220,0.7)';
    x.beginPath();
    if (x.ellipse) x.ellipse(cx - T * 0.04, by + T * 0.14, T * 0.22, T * 0.08, -0.3, 0, Math.PI * 2);
    else x.arc(cx, by + T * 0.14, T * 0.14, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = 'rgba(95,60,25,0.6)';
    for (let i = 0; i < 10; i++) {
      const gx = cx + (((i * 37) % 9) / 9 - 0.5) * T * 0.62;
      const gy = by + (0.12 + ((i * 53) % 6) / 6 * 0.22) * T;
      x.fillRect(gx, gy, Math.max(1, T * 0.025), Math.max(1, T * 0.025));
    }
    x.strokeStyle = 'rgba(90,55,20,0.9)';
    x.lineWidth = Math.max(1, T * 0.02);
    x.beginPath();
    if (x.ellipse) x.ellipse(cx, by + T * 0.22, T * 0.38, T * 0.22, 0, 0, Math.PI * 2);
    else x.arc(cx, by + T * 0.22, T * 0.3, 0, Math.PI * 2);
    x.stroke();
    x.fillStyle = 'rgba(232,184,90,0.9)';
    for (let i = 0; i < 6; i++) {
      const gx = cx + (i % 3 - 1) * T * 0.06;
      const gy = by + (0.40 + (i / 6) * 0.45) * T;
      x.fillRect(gx, gy, Math.max(1, T * 0.03), Math.max(1, T * 0.03));
    }
    this.sprites['rockfall0'] = c;

  }

  loadTextures() {
    if (this.texStarted || typeof Image === 'undefined') return;
    this.texStarted = true;
    let loaded = 0;
    const check = () => { loaded++; if (loaded === 2) { this.texturesReady = true; this.buildSprites(); } };
    this.soilImg = new Image();
    this.soilImg.onload = check;
    this.soilImg.src = '/art/soil.jpg';
    this.rockImg = new Image();
    this.rockImg.onload = check;
    this.rockImg.src = '/art/rock.jpg';
  }

  setGame(game) {
    this.game = game;
    this.camInitialized = false;
    this.loadTextures();
    if (game && game.state) {
      this.playerVisual.row = game.state.row;
      this.playerVisual.col = game.state.col;
      this.playerVisual.t = 1;
    }
  }

  notifyMove(fromRow, fromCol, toRow, toCol) {
    this.playerAnim = { start: performance.now() };
    // dust puff behind the miner
    if (!this.reduced && this.particles.length < this.maxParticles) {
      const T = this.T;
      const cx = fromCol * T + T/2;
      const cy = fromRow * T + T*0.8;
      for (let i = 0; i < 6 && this.particles.length < this.maxParticles; i++) {
        this.particles.push({
          x: cx, y: cy,
          vx: (Math.random()-0.5)*60,
          vy: -20 - Math.random()*40,
          life: 0.35,
          t: performance.now(),
          color: 'rgba(180,150,110,0.8)',
        });
      }
    }
    if (this.reduced) {
      this.playerVisual.row = toRow;
      this.playerVisual.col = toCol;
      this.playerVisual.t = 1;
      return;
    }
    const speedActive = !!(this.game && this.game.state && this.game.state.fastUntil !== undefined && this.game.state.fastUntil > this.game.state.moves.length);
    this.moveAnim = { fromRow, fromCol, toRow, toCol, start: performance.now(), dur: speedActive ? 30 : 90 };
    this.playerVisual.row = fromRow;
    this.playerVisual.col = fromCol;
    this.playerVisual.t = 0;
  }

  notifyGem(row, col, color, chainLen) {
    const T = this.T;
    this.gems.push({ row, col, color, chainLen, start: performance.now() });
    // 3 to 5 rising sparkles in the gem's colour
    if (!this.reduced && this.particles.length < this.maxParticles) {
      const n = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n && this.particles.length < this.maxParticles; i++) {
        this.particles.push({
          x: col * T + T * (0.35 + Math.random() * 0.3),
          y: row * T + T * (0.45 + Math.random() * 0.25),
          vx: (Math.random() - 0.5) * 28,
          vy: -32 - Math.random() * 44,
          life: 0.4,
          t: performance.now(),
          color: [CANVAS.danger, CANVAS.crystal, CANVAS.gold, CANVAS.highlight][color],
        });
      }
    }
  }

  notifyShake() {
    this.shake = 8;
    this.shakeT = performance.now();
  }

  notifyShieldPop(row, col) {
    this.shieldPop = { row, col, start: performance.now() };
    this.shake = Math.max(this.shake, 6);
    this.shakeT = performance.now();
  }

  notifyBlast(row, col) {
    try {
      if (this.reduced) return;
      const now = performance.now();
      this.blasts.push({ row, col, start: now });
      const T = this.T;
      const cx = col * T + T / 2;
      const cy = row * T + T / 2;
      for (let i = 0; i < 12 && this.particles.length < this.maxParticles; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 60 + Math.random() * 120;
        this.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 30,
          life: 0.4,
          t: now,
          color: ['#ff8a3a', '#ffcf6a', '#fff', CANVAS.danger][i % 4],
        });
      }
    } catch {}
  }

  spawnDust(row, col, color, count) {
    if (this.reduced) return;
    const now = performance.now();
    const T = this.T;
    const cx = col * T + T / 2;
    const cy = row * T + T * 0.72;
    const n = count || 5;
    for (let i = 0; i < n && this.particles.length < this.maxParticles; i++) {
      this.particles.push({
        x: cx + (Math.random() - 0.5) * T * 0.4,
        y: cy + (Math.random() - 0.5) * T * 0.2,
        vx: (Math.random() - 0.5) * 36,
        vy: -12 - Math.random() * 26,
        life: 0.32,
        t: now,
        color: color || 'rgba(190,165,130,0.85)',
      });
    }
  }

  notifyHit(row, col, isBreak) {
    if (this.reduced) return;
    const now = performance.now();
    this.hitFlash = { row, col, start: now };
    const T = this.T;
    const cx = col * T + T / 2;
    const cy = row * T + T / 2;
    const n = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n && this.particles.length < this.maxParticles; i++) {
      const a = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.3;
      const sp = 42 + Math.random() * 52;
      this.particles.push({
        x: cx, y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 18,
        life: 0.26,
        t: now,
        color: isBreak ? ['#9a9690', '#6e6a66', '#c9c4bc'][i % 3] : ['#8a8680', '#6e6a66'][i % 2],
      });
    }
    if (isBreak) this.spawnDust(row, col, 'rgba(190,185,175,0.85)', 5);
  }

  notifyLand(row, col) {
    if (this.reduced) return;
    this.spawnDust(row, col, 'rgba(200,175,140,0.85)', 5);
    const st = this.game && this.game.state;
    if (st && Math.abs(st.row - row) + Math.abs(st.col - col) <= 2) {
      this.shake = Math.max(this.shake, 3);
      this.shakeT = performance.now();
    }
  }

  notifyMilestone() {
    if (this.reduced) return;
    this.milestoneFlash = 1;
    this.milestoneFlashStart = performance.now();
  }

  notifyScorePop(pts, row, col) {
    this.scorePops.push({ pts, row, col, start: performance.now() });
  }

  notifyFloat(text, row, col, color, dur) {
    try {
      let c = color;
      if (c === '#gold') c = '#ffd700';
      this.floats.push({ text: String(text), row: Number(row) || 0, col: Number(col) || 0, color: c || '#ffffff', start: performance.now(), dur: (dur && dur > 0) ? dur : 900 });
    } catch {}
  }

  notifyRockDrop(row, col) {
    if (this.reduced) return;
    try { this.rockDrops = this.rockDrops || []; this.rockDrops.push({ row, col, start: performance.now() }); } catch {}
    this.spawnDust(row, col, 'rgba(205,180,140,0.9)', 6);
    const st = this.game && this.game.state;
    if (st && Math.abs(st.row - row) + Math.abs(st.col - col) <= 2) {
      this.shake = Math.max(this.shake, 4);
      this.shakeT = performance.now();
    }
  }

  notifyRockFall(fromRow, toRow, col, durOverride) {
    const now = performance.now();
    this.rockDrops = this.rockDrops.filter(d => now - d.start < 260);
    let start = now;
    const recent = this.rockFalls.filter((r) => now - r.start < 200);
    if (recent.length) {
      const lastStart = Math.max.apply(null, recent.map((r) => r.start));
      start = lastStart + 140;
    }
    const clampedFrom = Math.max(0, fromRow);
    const dist = Math.max(1, toRow - clampedFrom + 1);
    fromRow = clampedFrom;
    // Miner-column falls (from the ceiling) resolve after the same duration plus a small buffer.
    const dur = (durOverride && durOverride > 0) ? durOverride : (Math.max(650, dist * 90) + (fromRow < 0 ? 100 : 0));
    this.rockFalls.push({ fromRow, toRow, col, start, dur, landed: false });
  }

  tick(now) {
    const dt = this.lastFrame ? (now - this.lastFrame) / 1000 : 0.016;
    this.lastFrame = now;
    // performance fallback
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 60) {
      const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
      if (avg > 0.02 && !this.lowDpr) {
        this.lowDpr = true;
        this.resize();
      }
      this.frameTimes = [];
    }

    if (this.moveAnim) {
      const el = now - this.moveAnim.start;
      const p = Math.min(1, el / this.moveAnim.dur);
      const e = 1 - Math.pow(1 - p, 3);
      this.playerVisual.row = this.moveAnim.fromRow + (this.moveAnim.toRow - this.moveAnim.fromRow) * e;
      this.playerVisual.col = this.moveAnim.fromCol + (this.moveAnim.toCol - this.moveAnim.fromCol) * e;
      this.playerVisual.t = p;
      if (p >= 1) {
        this.playerVisual.row = this.moveAnim.toRow;
        this.playerVisual.col = this.moveAnim.toCol;
        this.moveAnim = null;
      }
    }

    // camera: keep miner below the top HUD at row 0, follow when digging
    if (this.game && this.game.state) {
      const T = this.T;
      const minerY = this.playerVisual.row * T + T / 2;
      const reserve = 104; // message band + HUD
      const chase = !!(this.game && this.game.chase);
      // Chase: put the miner lower (about 64% of the canvas height, at least
      // 6.5 tiles from the top) so the lava edge stays on screen behind her.
      const desired = chase
        ? Math.max(64, this.cssH * 0.64, T * 6.5)
        : Math.max(64, (this.cssH - reserve) * 0.58);
      const minCam = chase ? -T * 2.5 + 10 : -T * 1.5 + 10;
      const target = Math.max(minerY - desired, minCam);
      this.camTarget = target;
      if (this.lastFrame === now) {
        // first frame: snap, no slide
      }
      const k = 1 - Math.exp(-dt * 12);
      if (!this.camInitialized) {
        this.camY = target - 18;
        this.camInitialized = true;
      } else {
        this.camY += (this.camTarget - this.camY) * k;
      }
    }
    if (this.shake > 0) {
      const el = now - this.shakeT;
      if (el > 150) this.shake = 0;
    }
  }

  biomeIndex(depthRow) {
    const r = depthRow || 0;
    if (r < 10) return 0;
    if (r < 25) return 1;
    if (r < 45) return 2;
    return 3;
  }

  draw(now) {
    const ctx = this.ctx;
    const T = this.T;
    const W = this.cssW;
    const H = this.cssH;
    ctx.clearRect(0, 0, W, H);
    const bi = this.biomeIndex(this.game && this.game.state ? this.game.state.depth : 0);
    const biomeBg = [
      ['#2a1e16', '#0e0906'],
      ['#1a2a2e', '#081214'],
      ['#2a1a12', '#120806'],
      ['#1a122a', '#080612'],
    ][bi];
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, biomeBg[0]);
    bg.addColorStop(1, biomeBg[1]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // parallax backdrop layers (slower than the mine)
    const cam = this.camY || 0;
    for (let layer = 0; layer < 2; layer++) {
      const speed = layer === 0 ? 0.15 : 0.35;
      const offset = (cam * speed) % (T * 4);
      ctx.globalAlpha = layer === 0 ? 0.12 : 0.08;
      ctx.fillStyle = layer === 0 ? '#3a2e24' : '#1a2a3a';
      for (let i = -1; i < W / (T * 2) + 2; i++) {
        const x = i * T * 2 - offset;
        const y = (i * 17 + layer * 31) % H;
        ctx.beginPath();
        ctx.arc(x, y, T * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // biome tint overlay
    const biomeTint = ['#00000000', 'rgba(40,120,140,0.18)', 'rgba(180,90,40,0.18)', 'rgba(80,60,160,0.20)'][bi];
    if (biomeTint !== '#00000000') {
      ctx.fillStyle = biomeTint;
      ctx.fillRect(0, 0, W, H);
    }
    // drifting dust motes
    if (!this.dust) {
      this.dust = [];
      for (let i = 0; i < 45; i++) this.dust.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.6 + 0.4, vx: (Math.random() - 0.5) * 0.15, vy: Math.random() * 0.25 + 0.05 });
    }
    for (const d of this.dust) {
      d.x += d.vx; d.y += d.vy;
      if (d.x < 0) d.x = W; if (d.x > W) d.x = 0;
      if (d.y > H) { d.y = 0; d.x = Math.random() * W; }
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#ffe9b0';
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // shake offset
    let sx = 0,
      sy = 0;
    if (this.shake > 0) {
      const el = now - this.shakeT;
      const a = 1 - el / 150;
      sx = (Math.random() - 0.5) * this.shake * a;
      sy = (Math.random() - 0.5) * this.shake * a;
    }
    ctx.save();
    ctx.translate(sx, sy);

    const game = this.game;
    if (!game || !game.state) {
      ctx.restore();
      return;
    }
    const state = game.state;
    const camY = this.camY;
    // subtle rock layers above the shaft top (quiet, integrated; depth is in HUD)
    if (camY < 0) {
      const topH = Math.min(H, -camY);
      const g = ctx.createLinearGradient(0, 0, 0, topH);
      g.addColorStop(0, '#15100d');
      g.addColorStop(1, '#241a14');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, topH);
      // subtle horizontal layers
      ctx.strokeStyle = 'rgba(90,70,50,0.18)';
      ctx.lineWidth = 1;
      for (let y = 0; y < topH; y += Math.max(10, T / 3)) {
        ctx.beginPath();
        ctx.moveTo(0, y + (y % 5));
        ctx.lineTo(W, y + (y % 5));
        ctx.stroke();
      }
      // soft bottom edge fade into the mine
      const fade = ctx.createLinearGradient(0, Math.max(0, topH - T * 0.6), 0, topH);
      fade.addColorStop(0, 'rgba(0,0,0,0)');
      fade.addColorStop(1, 'rgba(10,8,6,0.55)');
      ctx.fillStyle = fade;
      ctx.fillRect(0, Math.max(0, topH - T * 0.6), W, T * 0.6);
    }
    const firstRow = Math.max(0, Math.floor(camY / T));
    const lastRow = Math.floor((camY + H) / T);

    // previous tunnel faint line
    if (game.prevTunnel && game.prevTunnel.length) {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < game.prevTunnel.length; i++) {
        const p = game.prevTunnel[i];
        const x = p.col * T + T / 2;
        const y = p.row * T + T / 2 - camY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }


    const biomeOverlayColor = ['#00000000', 'rgba(40,160,180,0.22)', 'rgba(200,110,40,0.22)', 'rgba(100,80,200,0.24)'][bi];
    // draw tiles
    for (let row = firstRow; row <= lastRow; row++) {
      for (let col = 0; col < 7; col++) {
        const tile = state.tileAt(state.seed, row, col);
        const x = col * T;
        const y = row * T - camY;
        if (y + T < 0 || y > H) continue;
        let sprite = this.sprites.empty;
        if (tile === 0) sprite = this.sprites.empty;
        else if (tile === 1) sprite = this.sprites['dirt' + (((row * 7 + col) % 4) + 4) % 4];
        else if (tile === 2) sprite = this.sprites['rock' + (((row + col) % 2) + 2) % 2];
        else if (tile === 7) sprite = this.sprites.hardRock;
        else if (tile === 3) {
          // drawn directly below (boulder hanging from the roof), no flat sprite
          sprite = this.sprites.empty;
        }
        else if (tile === 4) sprite = this.sprites.battery;
        else if (tile === 5 || tile === 6) sprite = this.sprites['gem' + (tile - 5)];
        else if (tile === 8) sprite = this.sprites.speedPick;
        else if (tile === 9) sprite = this.sprites.shield;
        else if (tile === 10) sprite = this.sprites.magnet;
        else if (tile === 11) sprite = this.sprites.doubler;
        else if (tile === 12) sprite = this.sprites.bomb;
        else if (tile === 13) sprite = this.sprites.geode;
        else if (tile === 14) sprite = this.sprites.ghost;
        else if (tile === TILE.CANDLE) sprite = this.sprites.candle;
        // rubble from a cave-in fall stays as rock until dug
        if (state.rubble && state.rubble.has(row * 7 + col)) {
          sprite = this.sprites.rubble;
        } else if (state.mined && state.mined.has(row * 7 + col)) {
          sprite = this.sprites.empty;
        }
        if (!sprite) sprite = this.sprites.empty;
        // soft shadow under tile objects
        if (tile !== 0 && tile !== 1 && !(state.mined && state.mined.has(row * 7 + col))) {
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.beginPath();
          if (ctx.ellipse) ctx.ellipse(x + T / 2, y + T * 0.85, T * 0.32, T * 0.1, 0, 0, Math.PI * 2);
          else ctx.arc(x + T / 2, y + T * 0.85, T * 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
        let drawX = x, drawY = y;
        const magnetActive = !!(game && game.magnetUntil && now < game.magnetUntil);
        const chainColor = state && state.chain ? state.chain.color : -1;
        const gemColor = (tile === 5) ? 0 : (tile === 6) ? 1 : -1;
        if (magnetActive && (tile === 5 || tile === 6) && chainColor >= 0 && gemColor === chainColor && Math.abs(row - state.row) <= 1 && Math.abs(col - state.col) <= 1 && !(row === state.row && col === state.col)) {
          drawX += (state.col - col) * 3;
          drawY += (state.row - row) * 3;
        }
        // candle proximity pull: shift the candle toward the miner while being pulled
        if (tile === TILE.CANDLE && game && game.candlePull && game.candlePull.r === row && game.candlePull.c === col) {
          const cp = game.candlePull;
          const progress = Math.min(1, Math.max(0, (now - cp.start) / (cp.duration || 360)));
          const ease = progress * progress;
          drawX += (state.col - col) * T * 0.9 * ease;
          drawY += (state.row - row) * T * 0.9 * ease;
        }
        // texture base for soil/rock: the texture replaces the flat sprite, so the
        // grain is visible; edge light and cracks are painted on top of it.
        const isRubble = !!(state.rubble && state.rubble.has(row * 7 + col));
        const isMined = !!(state.mined && state.mined.has(row * 7 + col));
        const textured = this.texturesReady && !isRubble && !isMined && (tile === 1 || tile === 2 || tile === 7);
        if (textured) {
          const img = (tile === 1) ? this.soilImg : this.rockImg;
          const cropSize = Math.min(T * 2, img.width);
          const maxOffset = Math.max(0, img.width - cropSize);
          const ox = (row * 37 + col * 53) % (maxOffset + 1);
          const oy = (row * 61 + col * 29) % (maxOffset + 1);
          ctx.drawImage(img, ox, oy, cropSize, cropSize, drawX, drawY, T, T);
          const grade = ['rgba(30,18,10,0.10)', 'rgba(50,130,150,0.28)', 'rgba(190,100,35,0.28)', 'rgba(90,70,190,0.34)'][bi];
          ctx.fillStyle = grade;
          ctx.fillRect(drawX, drawY, T, T);
          if (tile === 1) {
            // soil: soft inner shadow and a few loose stones for grit
            ctx.fillStyle = 'rgba(0,0,0,0.22)';
            ctx.fillRect(drawX, drawY + T - T * 0.14, T, T * 0.14);
            ctx.fillStyle = 'rgba(0,0,0,0.16)';
            ctx.fillRect(drawX + T - T * 0.08, drawY, T * 0.08, T);
            ctx.fillStyle = 'rgba(255,225,170,0.10)';
            ctx.fillRect(drawX, drawY, T, T * 0.06);
          } else {
            // rock: lit top edge, dark base, two cracks
            ctx.fillStyle = 'rgba(255,230,180,0.16)';
            ctx.fillRect(drawX + T * 0.06, drawY + T * 0.04, T * 0.88, T * 0.10);
            ctx.fillStyle = 'rgba(0,0,0,0.30)';
            ctx.fillRect(drawX, drawY + T * 0.86, T, T * 0.14);
            ctx.strokeStyle = tile === 7 ? 'rgba(255,240,200,0.55)' : 'rgba(0,0,0,0.34)';
            ctx.lineWidth = tile === 7 ? 2 : 1;
            ctx.beginPath();
            ctx.moveTo(drawX + T * 0.2, drawY + T * 0.24);
            ctx.lineTo(drawX + T * 0.42, drawY + T * 0.52);
            ctx.lineTo(drawX + T * 0.30, drawY + T * 0.78);
            ctx.stroke();
            if (tile === 7) {
              ctx.beginPath();
              ctx.moveTo(drawX + T * 0.72, drawY + T * 0.18);
              ctx.lineTo(drawX + T * 0.62, drawY + T * 0.56);
              ctx.lineTo(drawX + T * 0.78, drawY + T * 0.82);
              ctx.stroke();
            }
          }
        }
        if (textured) sprite = null;
        // lit socket under items
        if (tile === 4 || tile === 8 || tile === 9 || tile === 10 || tile === 11 || tile === 12 || tile === 13 || tile === 14 || tile === TILE.CANDLE) {
          const g = ctx.createRadialGradient(drawX + T/2, drawY + T/2, 2, drawX + T/2, drawY + T/2, T*0.45);
          g.addColorStop(0, 'rgba(255,240,180,0.35)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(drawX, drawY, T, T);
        }
        // dug shaft: dark textured tunnel instead of a flat empty box
        if (this.texturesReady && (tile === 0 || isMined)) {
          const img = this.rockImg;
          const cropSize = Math.min(T * 2, img.width);
          const maxOffset = Math.max(0, img.width - cropSize);
          const ox = (row * 23 + col * 41) % (maxOffset + 1);
          const oy = (row * 47 + col * 17) % (maxOffset + 1);
          ctx.globalAlpha = 0.55;
          ctx.drawImage(img, ox, oy, cropSize, cropSize, drawX, drawY, T, T);
          ctx.globalAlpha = 1;
          ctx.fillStyle = 'rgba(8,5,3,0.66)';
          ctx.fillRect(drawX, drawY, T, T);
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.fillRect(drawX, drawY, T, T * 0.12);
          sprite = null;
        }
        if (sprite) ctx.drawImage(sprite, drawX, drawY, T, T);
        // gem chain flash
        const gemColorFlash = (tile === 5) ? 0 : (tile === 6) ? 1 : -1;
        if ((tile === 5 || tile === 6) && chainColor >= 0 && gemColorFlash === chainColor && !(state.mined && state.mined.has(row*7+col))) {
          const cx = drawX + T/2, cy = drawY + T/2;
          const pulse = 0.5 + 0.5*Math.sin(now*0.012);
          const gl = ctx.createRadialGradient(cx, cy, 2, cx, cy, T*0.4);
          gl.addColorStop(0, 'rgba(255,255,255,' + (0.18*pulse) + ')');
          gl.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = gl;
          ctx.fillRect(drawX, drawY, T, T);
        }
        // item glow
        const isItem = (tile === 4 || tile === 8 || tile === 9 || tile === 10 || tile === 11 || tile === 12 || tile === 13 || tile === 14 || tile === TILE.CANDLE);
        if (isItem && !(state.mined && state.mined.has(row * 7 + col))) {
          const cx = drawX + T/2, cy = drawY + T/2;
          const flicker = tile === TILE.CANDLE ? (0.25 + 0.15*Math.abs(Math.sin(now*0.07))) : 0.35;
          const gl = ctx.createRadialGradient(cx, cy, 2, cx, cy, T*0.55);
          gl.addColorStop(0, 'rgba(255,230,150,' + flicker + ')');
          gl.addColorStop(1, 'rgba(255,230,150,0)');
          ctx.fillStyle = gl;
          ctx.fillRect(drawX, drawY, T, T);
        }
        // depth darkening
        const depthAlpha = Math.min(0.32, row * 0.004 + 0.02);
        ctx.fillStyle = 'rgba(0,0,0,' + depthAlpha + ')';
        ctx.fillRect(drawX, drawY, T, T);
        // dim side walls on edge columns
        if (col === 0 || col === 6) {
          const wg = ctx.createLinearGradient(col === 0 ? drawX : drawX + T, 0, col === 0 ? drawX + T*0.6 : drawX + T*0.4, 0);
          wg.addColorStop(0, 'rgba(0,0,0,0.45)');
          wg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = wg;
          ctx.fillRect(drawX, drawY, T, T);
        }
        // top surface light on first two rows
        if (row <= 1) {
          ctx.fillStyle = 'rgba(255,244,190,0.08)';
          ctx.fillRect(drawX, drawY, T, T * 0.35);
        }
        // bevel/depth on tiles
        if (tile !== 0 && !(state.mined && state.mined.has(row * 7 + col))) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.12)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
          const sh = ctx.createLinearGradient(x, y, x, y + T);
          sh.addColorStop(0, 'rgba(0,0,0,0)');
          sh.addColorStop(1, 'rgba(0,0,0,0.35)');
          ctx.fillStyle = sh;
          ctx.fillRect(x, y, T, T);
          ctx.restore();
        }
        // Falling rock: a jagged boulder hanging from the mine roof, dust below it,
        // and the shadow of where it will land. No glow, no fire colours.
        if (tile === TILE.ROCKFALL && !(state.mined && state.mined.has(row * 7 + col)) && !(state.rubble && state.rubble.has(row * 7 + col))) {
          ctx.save();
          const minerRow = (game && game.state) ? game.state.row : -99;
          const minerCol = (game && game.state) ? game.state.col : -99;
          const adjacent = Math.abs(minerRow - row) + Math.abs(minerCol - col) === 1;
          const trembleAmt = adjacent ? Math.max(1.4, T * 0.04) : Math.max(0.7, T * 0.02);
          const tremble = Math.sin(now / (adjacent ? 80 : 150) + row * 1.3 + col * 2.1) * trembleAmt;
          // drop animation
          let dropY = 0;
          let puff = 0;
          const drop = this.rockDrops.find((d) => d.row === row && d.col === col);
          if (drop) {
            const prog = Math.min(1, (now - drop.start) / 250);
            dropY = prog * T * 0.9;
            puff = prog;
          }
          // roof band the boulder hangs from
          ctx.fillStyle = '#241b14';
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + T, y);
          ctx.lineTo(x + T, y + T * 0.1);
          ctx.lineTo(x + T * 0.8, y + T * 0.13);
          ctx.lineTo(x + T * 0.55, y + T * 0.09);
          ctx.lineTo(x + T * 0.3, y + T * 0.14);
          ctx.lineTo(x, y + T * 0.09);
          ctx.closePath();
          ctx.fill();
          // shadow on the cell floor: the boulder will land here
          ctx.fillStyle = 'rgba(0,0,0,0.55)';
          ctx.beginPath();
          if (ctx.ellipse) ctx.ellipse(x + T * 0.5 + tremble, y + T * 0.93, T * 0.31, T * 0.065, 0, 0, Math.PI * 2);
          else ctx.arc(x + T * 0.5 + tremble, y + T * 0.93, T * 0.16, 0, Math.PI * 2);
          ctx.fill();
          // dust falling from the boulder
          const dustCount = adjacent ? 7 : 5;
          for (let i = 0; i < dustCount; i++) {
            const phase = ((now / 460) + i * 0.21 + col * 0.13) % 1;
            const dx = x + T * (0.34 + 0.32 * ((i % 3) / 2)) + tremble + Math.sin(i * 2.1 + col) * T * 0.05;
            const dy = y + T * (0.52 + phase * 0.4);
            ctx.fillStyle = 'rgba(212,170,100,' + (0.7 * (1 - phase)).toFixed(3) + ')';
            ctx.fillRect(dx, dy, Math.max(1, T * 0.03), Math.max(1, T * 0.03));
          }
          ctx.save();
          ctx.translate(0, dropY);
          const cx = x + T * 0.5 + tremble;
          const by = y;
          // round sand mound: warm yellow-tan dune, light on top, shaded base
          const moundGrad = ctx.createLinearGradient(cx, by + T * 0.02, cx, by + T * 0.48);
          moundGrad.addColorStop(0, '#f7e7bc');
          moundGrad.addColorStop(0.35, '#e3c17a');
          moundGrad.addColorStop(0.75, '#c99652');
          moundGrad.addColorStop(1, '#8f6530');
          ctx.fillStyle = moundGrad;
          ctx.beginPath();
          if (ctx.ellipse) ctx.ellipse(cx, by + T * 0.26, T * 0.42, T * 0.24, 0, 0, Math.PI * 2);
          else ctx.arc(cx, by + T * 0.26, T * 0.34, 0, Math.PI * 2);
          ctx.fill();
          // light crest
          ctx.fillStyle = 'rgba(255,248,220,0.75)';
          ctx.beginPath();
          if (ctx.ellipse) ctx.ellipse(cx - T * 0.04, by + T * 0.16, T * 0.26, T * 0.10, -0.3, 0, Math.PI * 2);
          else ctx.arc(cx, by + T * 0.16, T * 0.16, 0, Math.PI * 2);
          ctx.fill();
          // shaded base
          ctx.fillStyle = 'rgba(70,45,18,0.45)';
          ctx.beginPath();
          if (ctx.ellipse) ctx.ellipse(cx, by + T * 0.40, T * 0.34, T * 0.10, 0, 0, Math.PI * 2);
          else ctx.arc(cx, by + T * 0.40, T * 0.2, 0, Math.PI * 2);
          ctx.fill();
          // grain speckles
          ctx.fillStyle = 'rgba(95,60,25,0.65)';
          for (let i = 0; i < 14; i++) {
            const gx = cx + T * (((i * 37) % 9) / 9 - 0.5) * 0.72;
            const gy = by + T * (0.12 + ((i * 53) % 7) / 7 * 0.28);
            ctx.fillRect(gx, gy, Math.max(1, T * 0.025), Math.max(1, T * 0.025));
          }
          ctx.fillStyle = 'rgba(255,240,200,0.55)';
          for (let i = 0; i < 6; i++) {
            const gx = cx + T * (((i * 29) % 7) / 7 - 0.5) * 0.5;
            const gy = by + T * (0.10 + ((i * 41) % 5) / 5 * 0.18);
            ctx.fillRect(gx, gy, Math.max(1, T * 0.02), Math.max(1, T * 0.02));
          }
          // outline (warm brown, not grey)
          ctx.strokeStyle = 'rgba(90,55,20,0.95)';
          ctx.lineWidth = Math.max(1, T * 0.02);
          ctx.beginPath();
          if (ctx.ellipse) ctx.ellipse(cx, by + T * 0.26, T * 0.42, T * 0.24, 0, 0, Math.PI * 2);
          else ctx.arc(cx, by + T * 0.26, T * 0.34, 0, Math.PI * 2);
          ctx.stroke();
          // steady stream of golden grains pouring from the underside
          for (let i = 0; i < 8; i++) {
            const phase = ((now / 320) + i * 0.13) % 1;
            const gx = cx + Math.sin(i * 1.7 + now / 500) * T * 0.08;
            const gy = by + T * (0.46 + phase * 0.46);
            const alpha = 0.85 * (1 - phase * 0.35);
            ctx.fillStyle = 'rgba(232,184,90,' + alpha.toFixed(3) + ')';
            ctx.fillRect(gx, gy, Math.max(1, T * 0.03), Math.max(1, T * 0.03));
          }
          ctx.restore();
          // dust puff on landing
          if (puff >= 0.95) {
            ctx.fillStyle = 'rgba(212,170,100,0.65)';
            ctx.beginPath();
            if (ctx.ellipse) ctx.ellipse(x + T * 0.5 + tremble, y + T * 0.95, T * 0.35, T * 0.12, 0, 0, Math.PI * 2);
            else ctx.arc(x + T * 0.5 + tremble, y + T * 0.95, T * 0.2, 0, Math.PI * 2);
            ctx.fill();
          }
          // quiet danger pulse on the cell edge (dust red, never fire)
          const pulse = 0.2 + 0.12 * Math.sin(now / 300 + row + col);
          ctx.strokeStyle = 'rgba(222,110,80,' + pulse.toFixed(3) + ')';
          ctx.lineWidth = Math.max(1.5, T * 0.045);
          ctx.strokeRect(x + 2, y + 2, T - 4, T - 4);
          // landing cell: where the rock will drop
          ctx.strokeStyle = 'rgba(255,90,90,0.55)';
          ctx.lineWidth = Math.max(2, T * 0.06);
          ctx.strokeRect(x, y + T + 1, T - 1, T - 2);
          ctx.restore();
        }
        // Rock damage cracks (2-4 hits total). More hits = more cracks/chips.
        const isRock = (tile === TILE.ROCK || tile === TILE.HARDROCK) && !(state.mined && state.mined.has(row * 7 + col));
        const rh = (isRock && state.rockHits && state.rockHits.get(row * 7 + col)) || 0;
        if (isRock && rh > 0) {
          let hp = 3;
        try { hp = rockHpAt(state.seed, row, col) + (tile === TILE.HARDROCK ? 2 : 0); } catch {}
          ctx.save();
          ctx.strokeStyle = 'rgba(20,15,10,0.92)';
          ctx.lineWidth = Math.max(2, T * 0.06);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x + T * 0.30, y + T * 0.18);
          ctx.lineTo(x + T * 0.52, y + T * 0.45);
          ctx.lineTo(x + T * 0.36, y + T * 0.84);
          ctx.stroke();
          if (rh >= 2) {
            ctx.beginPath();
            ctx.moveTo(x + T * 0.52, y + T * 0.45);
            ctx.lineTo(x + T * 0.82, y + T * 0.30);
            ctx.moveTo(x + T * 0.52, y + T * 0.45);
            ctx.lineTo(x + T * 0.78, y + T * 0.72);
            ctx.stroke();
          }
          if (rh >= 3) {
            ctx.beginPath();
            ctx.moveTo(x + T * 0.18, y + T * 0.58);
            ctx.lineTo(x + T * 0.44, y + T * 0.62);
            ctx.lineTo(x + T * 0.62, y + T * 0.84);
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          for (let i = 0; i < rh; i++) {
            ctx.fillRect(x + T * (0.2 + i * 0.14), y + T * (0.72 - i * 0.08), T * 0.08, T * 0.06);
          }
          const badge = rh + '/' + hp;
          ctx.font = 'bold ' + Math.max(10, Math.floor(T * 0.28)) + 'px system-ui';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = 'rgba(20,15,10,0.78)';
          const bw = (ctx.measureText ? ctx.measureText(badge).width : badge.length * 7) + 6;
          ctx.fillRect(x + T - bw - 3, y + T - Math.max(14, T * 0.32) - 2, bw, Math.max(14, T * 0.3));
          ctx.strokeStyle = 'rgba(90,74,62,0.9)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + T - bw - 3, y + T - Math.max(14, T * 0.32) - 2, bw, Math.max(14, T * 0.3));
          ctx.fillStyle = '#e8d8b0';
          ctx.fillText(badge, x + T - 5, y + T - 3);
          ctx.restore();
        }
        // crack overlay: only tiles 2 moves (or fewer) from falling are marked
        const crack = (state.cracks || []).find((c) => c.row === row && c.col === col);
        // never draw cracks on the surface row or before 2 rows deep
        let marked = false;
        let aboutToFall = false;
        let sagY = 0;
        let shakeX = 0;
        let remaining = 0;
        if (crack && row !== 0 && (state.depth || 0) >= 2) {
          const age = (state.moves ? state.moves.length : 0) - (crack.move || 0);
          remaining = (crack.k || 1) - age;
          // marked only when 1 or 2 moves from falling
          marked = remaining >= 1 && remaining <= 2;
          aboutToFall = remaining === 1;
        }
        if (marked && crack && !(state.mined && state.mined.has(row * 7 + col))) {
          const age = (state.moves ? state.moves.length : 0) - (crack.move || 0);
          const k = crack.k || 1;
          const ratio = Math.max(0, Math.min(1, age / k)); // grows as countdown runs
          const h1 = ((row * 37 + col * 17) % 100) / 100;
          const h2 = ((row * 53 + col * 29) % 100) / 100;
          const h3 = ((row * 71 + col * 43) % 100) / 100;
          if (aboutToFall) {
            sagY = T * 0.1;
            shakeX = Math.sin(age * 2.1) * 1.2;
          }
          // opening amount: crack widens as countdown runs
          const open = 0.4 + 0.6 * ratio;
          // one short irregular dark crack
          ctx.strokeStyle = 'rgba(30,25,20,' + (0.75 + 0.2 * ratio) + ')';
          ctx.lineWidth = aboutToFall ? 2 : 1.2;
          ctx.beginPath();
          ctx.moveTo(x + shakeX + 3 + h1 * 3, y + sagY + 3);
          ctx.lineTo(x + shakeX + T * (0.25 + 0.15 * open) + h2 * 4, y + sagY + T * (0.4 + 0.1 * ratio));
          ctx.lineTo(x + shakeX + 4 + h3 * 4, y + sagY + T - 5);
          ctx.stroke();
          // falling grains at lower edge
          ctx.fillStyle = 'rgba(180,175,165,' + (0.5 + 0.4 * ratio) + ')';
          for (let i = 0; i < 4; i++) {
            const gx = x + 4 + Math.floor(h1 * 9 + i * 4) % (T - 8);
            const gy = y + sagY + T - 6 + (i % 2);
            ctx.fillRect(gx + shakeX, gy, 1, 2);
          }
          // darker sag shadow at bottom when about to fall
          if (aboutToFall) {
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.fillRect(x, y + sagY + T - 3, T, 3);
          }
          // dust trickle on the tile below (tunnel) when about to fall
          if (aboutToFall) {
            const belowY = (row + 1) * T - camY;
            ctx.fillStyle = 'rgba(210,205,195,0.55)';
            for (let i = 0; i < 5; i++) {
              const px = col * T + 3 + Math.floor(h2 * 7 + i * 3) % (T - 6);
              const py = belowY + 2 + Math.floor(h1 * 5 + i * 2) % (T * 0.4);
              ctx.fillRect(px, py, 1, 2);
            }
          }
        }
        // highlight gems that match the current chain
        if (game && game.state && game.state.chain && game.state.chain.color >= 0 && !state.mined.has(row * 7 + col)) {
          const targetTile = TILE.GEM0 + game.state.chain.color;
          if (tile === targetTile) {
            const pulse = 0.5 + 0.5 * Math.sin(now / 180);
            ctx.strokeStyle = 'rgba(180,220,255,' + (0.2 + 0.15 * pulse) + ')';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(x + 2, y + 2, T - 4, T - 4);
          }
        }
        // depth shading
        const shade = Math.min(0.32, Math.max(0, row) * 0.004);
        if (shade > 0) {
          ctx.fillStyle = 'rgba(0,0,0,' + shade + ')';
          ctx.fillRect(x, y, T, T);
        }
        // battery value is shown as a short float, not a tile badge, so it never covers nearby gems.
      }
    }


    // struck tile flash (about 80 ms)
    if (this.hitFlash) {
      const el = now - this.hitFlash.start;
      if (el >= 80) {
        this.hitFlash = null;
      } else {
        const a = 0.5 * (1 - el / 80);
        ctx.fillStyle = 'rgba(255,245,210,' + a.toFixed(3) + ')';
        ctx.fillRect(this.hitFlash.col * T, this.hitFlash.row * T - camY, T, T);
      }
    }

    // bomb blast rings (about 350 ms)
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      const el = now - b.start;
      if (el >= 350) { this.blasts.splice(i, 1); continue; }
      const p = el / 350;
      const cx = b.col * T + T / 2;
      const cy = b.row * T + T / 2 - camY;
      const rad = T * (0.3 + 1.5 * p);
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = '#ffd27a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fff6d8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1, rad * 0.72), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // gold milestone border flash
    if (this.milestoneFlash > 0) {
      const el = now - this.milestoneFlashStart;
      const dur = 280;
      if (el >= dur) {
        this.milestoneFlash = 0;
      } else {
        const a = 1 - el / dur;
        ctx.strokeStyle = 'rgba(245,197,24,' + (0.85 * a).toFixed(3) + ')';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, W - 4, H - 4);
      }
    }

    // gem fly animations
    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      const el = now - g.start;
      const p = Math.min(1, el / 220);
      if (p >= 1) {
        this.gems.splice(i, 1);
        continue;
      }
      const e = 1 - Math.pow(1 - p, 3);
      const sx = g.col * T + T / 2;
      const sy = g.row * T + T / 2 - camY;
      const tx = W / 2;
      const ty = this.cssH - 48; // bottom HUD area
      const x = sx + (tx - sx) * e;
      const y = sy + (ty - sy) * e;
      const spr = this.sprites['gem' + g.color];
      if (!spr) continue;
      const size = T * (1 - 0.6 * e);
      ctx.drawImage(spr, x - size / 2, y - size / 2, size, size);
    }

    // particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      const el = (now - p.t) / 1000;
      if (el >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      const a = 1 - el / p.life;
      p.x += p.vx * 0.016;
      p.y += p.vy * 0.016;
      p.vy += 120 * 0.016;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 1.5, p.y - camY - 1.5, 3, 3);
    }
    ctx.globalAlpha = 1;

    // neighbor tile pulse outlines
    if (game && game.state && !game.state.over) {
      const st = game.state;
      const neighbors = [];
      for (const d of [0, 1, 2]) {
        let nr = st.row, nc = st.col;
        if (d === 0) nc--;
        else if (d === 1) nc++;
        else nr++;
        if (nc < 0 || nc >= 7) continue;
        neighbors.push({ nr, nc });
      }
      const pulse = 0.5 + 0.5 * Math.sin(now / 200);
      for (const { nr, nc } of neighbors) {
        const x = nc * T;
        const y = nr * T - camY;
        const tile = state.mined.has(nr * 7 + nc) ? 0 : state.tileAt(state.seed, nr, nc);
        let edgeColor = `rgba(255,255,255,${0.25 + 0.25 * pulse})`;
        if (tile === 3) edgeColor = 'rgba(230,57,70,0.85)';
        else if (tile === 2) edgeColor = 'rgba(150,150,150,0.85)';
        ctx.strokeStyle = edgeColor;
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, T - 2, T - 2);
      }
    }

    // score pops
    for (let i = this.scorePops.length - 1; i >= 0; i--) {
      const sp = this.scorePops[i];
      const el = now - sp.start;
      if (el > 700) { this.scorePops.splice(i, 1); continue; }
      const p = el / 700;
      const alpha = 1 - p;
      const rise = -30 * p;
      const x = sp.col * T + T / 2;
      const y = sp.row * T + T / 2 - camY + rise;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = CANVAS.gold;
      ctx.font = 'bold 16px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('+' + sp.pts, x, y);
      ctx.globalAlpha = 1;
    }

    // floating text over tiles (rising + fading)
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      const el = now - f.start;
      if (el > f.dur) { this.floats.splice(i, 1); continue; }
      const p = el / f.dur;
      const alpha = 1 - p;
      const rise = -40 * p;
      const x = f.col * T + T / 2;
      const y = f.row * T + T / 2 - camY + rise;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = f.color;
      ctx.font = 'bold 14px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      try { ctx.fillText(f.text, x, y); } catch {}
      ctx.globalAlpha = 1;
    }
    // depth atmosphere (progression feel)
    if (game && game.state) {
      const depthM = (game.state.depth || 0) * (CONFIG.metersPerRow || 5);
      let topTint = null, botTint = null, alpha = 0;
      if (depthM < 60) {
        topTint = 'rgba(90,60,30,0)'; botTint = 'rgba(40,25,12,0.10)'; alpha = 1;
      } else if (depthM < 140) {
        const t = Math.min(1, (depthM - 60) / 80);
        topTint = 'rgba(30,40,70,' + (0.06 * t).toFixed(3) + ')';
        botTint = 'rgba(10,18,40,' + (0.18 * t).toFixed(3) + ')';
        alpha = 1;
      } else {
        const t = Math.min(1, (depthM - 140) / 120);
        topTint = 'rgba(70,20,30,' + (0.08 + 0.06 * t).toFixed(3) + ')';
        botTint = 'rgba(45,10,10,' + (0.16 + 0.10 * t).toFixed(3) + ')';
        alpha = 1;
      }
      if (alpha > 0) {
        const dg = ctx.createLinearGradient(0, 0, 0, H);
        dg.addColorStop(0, topTint); dg.addColorStop(1, botTint);
        ctx.fillStyle = dg;
        ctx.fillRect(0, 0, W, H);
      }
    }

    // vignette
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    // Darkness overlay (dark mode). Red danger marks are drawn after this so they stay visible.
    if (game && game.darkUntil && now < game.darkUntil) {
      const remaining = game.darkUntil - now;
      const dur = game.darkDurationMs || (CONFIG.darkMaxMs || 45000);
      // lift slightly as it ends: fade in last 5 seconds
      let alpha = 0.82;
      if (remaining < 5000) alpha = 0.82 * (remaining / 5000);
      if (alpha > 0) {
        ctx.save();
        // candle light or the upgraded Expedition lamp: draw darkness as a radial
        // gradient that is transparent at the miner and dark at the radius.
        // lampTiles comes only from Expedition upgrade mods; other modes have 0.
        const lampTiles = Number(game.lampTiles) || 0;
        const candleLit = !!(game.lightUntil && now < game.lightUntil);
        if (candleLit || lampTiles > 0) {
          const pv = this.playerVisual || { row: 0, col: 3 };
          const cx = (pv.col != null ? pv.col : (game.state.col || 0)) * T + T / 2;
          const cy = (pv.row != null ? pv.row : (game.state.row || 0)) * T + T / 2 - camY;
          const flicker = 1 + 0.06 * Math.sin(now / 90) + 0.03 * Math.sin(now / 157);
          const candleR = candleLit ? Math.max(T * 4.5, 180) : 0;
          const lampR = lampTiles > 0 ? T * lampTiles : 0;
          const r = Math.max(candleR, lampR, T * 2) * flicker;
          const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(0.55, 'rgba(0,0,0,0)');
          grad.addColorStop(0.82, 'rgba(0,0,0,' + (alpha * 0.35).toFixed(3) + ')');
          grad.addColorStop(1, 'rgba(0,0,0,' + alpha.toFixed(3) + ')');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, W, H);
          // warm tint over the lit area
          const warm = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.9);
          warm.addColorStop(0, 'rgba(255,200,110,0.14)');
          warm.addColorStop(1, 'rgba(255,200,110,0)');
          ctx.fillStyle = warm;
          ctx.fillRect(0, 0, W, H);
          // soft golden edge glow
          const gr = r * 1.06;
          const edgeAlpha = 0.16 + 0.05 * Math.sin(now / 110);
          const g2 = ctx.createRadialGradient(cx, cy, r * 0.88, cx, cy, gr);
          g2.addColorStop(0, 'rgba(0,0,0,0)');
          g2.addColorStop(1, 'rgba(255,200,110,' + edgeAlpha.toFixed(3) + ')');
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = g2;
          ctx.fillRect(cx - gr, cy - gr, gr * 2, gr * 2);
          ctx.restore();
        } else {
          ctx.fillStyle = 'rgba(0,0,0,' + alpha.toFixed(3) + ')';
          ctx.fillRect(0, 0, W, H);
        }
        ctx.restore();
      }
      // small remaining-time cue bar at top
      const frac = Math.max(0, Math.min(1, remaining / dur));
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(0, 0, W, 3);
      ctx.fillStyle = 'rgba(255,120,90,0.85)';
      ctx.fillRect(0, 0, W * frac, 3);
      ctx.restore();
    }
    // redraw red danger outlines for falling rocks so they stay above darkness
    if (game && game.darkUntil && now < game.darkUntil && game.state) {
      const st = game.state;
      for (let row = firstRow; row <= lastRow; row++) {
        for (let col = 0; col < 7; col++) {
          const t = st.tileAt(st.seed, row, col);
          if (t !== TILE.ROCKFALL) continue;
          if (st.mined && st.mined.has(row * 7 + col)) continue;
          const x = col * T;
          const y = row * T - camY;
          ctx.save();
          ctx.strokeStyle = 'rgba(255,90,90,0.9)';
          ctx.lineWidth = Math.max(2, T * 0.06);
          ctx.strokeRect(x, y, T - 1, T - 1);
          ctx.restore();
        }
      }
    }

    // falling-rock warning columns
    if (game && Array.isArray(game.rockWarnings) && game.rockWarnings.length && !game.state.over) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 120);
      for (const rw of game.rockWarnings) {
        if (!rw) continue;
        const col = rw.col;
        const x = col * T;
        ctx.fillStyle = 'rgba(230,57,70,' + (0.12 + 0.12 * pulse) + ')';
        ctx.fillRect(x, 0, T, H);
        ctx.strokeStyle = 'rgba(230,57,70,' + (0.6 + 0.3 * pulse) + ')';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 1, 0, T - 2, H);
        ctx.fillStyle = CANVAS.danger;
        ctx.font = 'bold 18px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('!', x + T / 2, 4);
      }
    }

    // remote players (multiplayer): small flag markers
    if (this.remotePlayers && this.remotePlayers.length) {
      for (const rp of this.remotePlayers) {
        if (!rp || !rp.alive) continue;
        const rr = rp.row, cc = rp.col;
        if (rr < firstRow || rr > lastRow) continue;
        const x = cc * T + T / 2;
        const y = rr * T + T / 2 - camY;
        const code = String(rp.country || '').toUpperCase();
        // small flag badge in the tile corner, thin outline, does not cover tile
        const badgeSize = Math.max(9, Math.floor(T * 0.36));
        const bx = cc * T + 2;
        const by = rr * T + 2 - camY;
        ctx.fillStyle = 'rgba(20,14,10,0.7)';
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx, by, badgeSize, Math.floor(badgeSize * 0.7), 2);
        else ctx.rect(bx, by, badgeSize, Math.floor(badgeSize * 0.7));
        ctx.fill();
        ctx.stroke();
        if (/^[A-Z]{2}$/.test(code)) {
          const flag = String.fromCodePoint(...[...code].map((ch) => 127397 + ch.charCodeAt(0)));
          ctx.font = Math.floor(badgeSize * 0.7) + 'px system-ui, Apple Color Emoji, Segoe UI Emoji';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = '#fff';
          ctx.fillText(flag, bx + 2, by + 1);
        }
        ctx.font = 'bold ' + Math.max(8, Math.floor(T * 0.28)) + 'px system-ui';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = CANVAS.gold;
        ctx.fillText(code.slice(0, 2), bx + 2, by + Math.floor(badgeSize * 0.7) + 1);
      }
    }

    // opponent miners (multiplayer): drawn behind self
    if (this.remotePlayers && this.remotePlayers.length) {
      for (const rp of this.remotePlayers) {
        if (!rp || !rp.alive) continue;
        const rr = rp.row, cc = rp.col;
        if (rr < 0 || cc < 0) continue;
        // contrast accent
        const accent = pickContrastAccent(this.minerColors, rp.colors);
        const cols = rp.colors || {};
        const close = colorDist((this.minerColors && this.minerColors.suit) || '#4a74b8', cols.suit || '#4a74b8') < 90;
        const merged = { skin: cols.skin, suit: cols.suit, suitDark: cols.suitDark, helmet: cols.helmet, helmetDark: cols.helmetDark, lamp: cols.lamp, lampCore: cols.lampCore, hatStyle: cols.hatStyle, pickaxe: cols.pickaxe };
        // fill defaults
        if (!merged.skin) merged.skin = '#f2d6b3';
        if (!merged.suit) merged.suit = '#4a74b8';
        if (!merged.suitDark) merged.suitDark = '#24457a';
        if (!merged.helmet) merged.helmet = '#ffe06a';
        if (!merged.helmetDark) merged.helmetDark = '#e0a800';
        if (!merged.lamp) merged.lamp = '#fff9d6';
        if (!merged.lampCore) merged.lampCore = '#ffde5c';
        if (!merged.hatStyle) merged.hatStyle = 'hardhat';
        if (!merged.pickaxe) merged.pickaxe = 'iron';
        this.drawMiner(rr, cc, merged, now, { isOpponent: true, opacity: 0.75, ringColor: accent, digging: false, speedActive: false, ghostActive: !!rp.ghost });
      }
    }
    // light falloff around the miner's lamp
    if (!this.reduced) {
      const pv = this.playerVisual;
      const cx = (pv.col + 0.5) * T;
      const cy = (pv.row + 0.5) * T - camY;
      const grad = ctx.createRadialGradient(cx, cy, T * 0.8, cx, cy, Math.max(W, H) * 0.65);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.38)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }
    // darker frame around the mine
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, W - 6, H - 6);
    // self miner
    this.drawMiner(this.playerVisual.row, this.playerVisual.col, this.minerColors, now, { isOpponent: false, opacity: 1, digging: this.playerAnim && (now - this.playerAnim.start < ( (this.game && this.game.state && this.game.state.fastUntil !== undefined && this.game.state.fastUntil > this.game.state.moves.length) ? 45 : 140)), speedActive: !!(this.game && this.game.state && this.game.state.fastUntil !== undefined && this.game.state.fastUntil > this.game.state.moves.length) });
    // low-energy pulse indicator handled by DOM; nothing here.
    // soft blackout vignette at screen edges
    {
      const vg = ctx.createRadialGradient(this.cssW/2, this.cssH/2, this.cssH*0.35, this.cssW/2, this.cssH/2, this.cssH*0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.35)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, this.cssW, this.cssH);
    }

    // Compact surface edge: dark rock ceiling with wooden mine entrance beam + lamp.
    // Scrolls away as the miner digs down.
    if (camY < T * 2.5) {
      const surfY = -camY; // world row 0 top
      const edgeH = Math.max(0, Math.min(surfY, T * 1.1));
      if (edgeH > 0) {
        // dark rock ceiling
        const rock = ctx.createLinearGradient(0, 0, 0, edgeH);
        rock.addColorStop(0, CANVAS.cave);
        rock.addColorStop(1, '#2a1e16');
        ctx.fillStyle = rock;
        ctx.fillRect(0, 0, W, edgeH);
        // subtle rock texture
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        for (let i = 0; i < 18; i++) {
          const x = (i * 37 + 11) % W;
          const y = (i * 23 + 5) % Math.max(4, edgeH - 2);
          ctx.fillRect(x, y, 2, 2);
        }
        // wooden mine entrance beam
        const beamY = Math.max(4, edgeH - 8);
        ctx.fillStyle = '#6b4a2a';
        ctx.fillRect(0, beamY, W, 6);
        ctx.fillStyle = '#4a3218';
        ctx.fillRect(0, beamY + 5, W, 2);
        // small lamp on the beam
        const lampX = W / 2;
        const lampY = beamY - 2;
        ctx.fillStyle = '#f5e6c8';
        ctx.beginPath();
        ctx.arc(lampX, lampY, 4, 0, Math.PI * 2);
        ctx.fill();
        const glow = ctx.createRadialGradient(lampX, lampY, 0, lampX, lampY, T * 0.9);
        glow.addColorStop(0, 'rgba(245,197,24,0.35)');
        glow.addColorStop(1, 'rgba(245,197,24,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(lampX - T, lampY - T, T * 2, T * 2);
      }
    }

    // falling rocks (cave-in): heavy angular dark-grey chunk
    for (let i = this.rockFalls.length - 1; i >= 0; i--) {
      const rf = this.rockFalls[i];
      const el = now - rf.start;
      const dur = rf.dur || Math.max(650, Math.max(1, rf.toRow - rf.fromRow + 1) * 90);
      const HOLD = 450;
      if (el >= dur + HOLD) {
        this.rockFalls.splice(i, 1);
        continue;
      }
      const p = Math.min(1, Math.max(0, el / dur));
      const landed = p >= 1;
      if (landed && !rf.landed) {
        rf.landed = true;
        this.notifyLand(rf.toRow, rf.col);
      }
      // ease-in: slow start, faster at the end
      const e = p * p;
      const fromY = rf.fromRow < 0 ? -T : (rf.fromRow * T + T / 2 - camY);
      const toY = rf.toRow * T + T / 2 - camY;
      const y = fromY + (toY - fromY) * e;
      const x = rf.col * T + T / 2;
      const size = T * 0.9;
      const impact = p > 0.85 || landed;
      // stronger shadow under the fall
      ctx.globalAlpha = 0.35 + 0.55 * p;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(x, toY + T * 0.35, T * 0.45 * (0.5 + 0.5 * p), T * 0.16 * (0.5 + 0.5 * p), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      // dust trail behind (above)
      ctx.fillStyle = 'rgba(210,205,195,0.35)';
      for (let d = 1; d <= 3; d++) {
        ctx.beginPath();
        ctx.arc(x, y - T * 0.25 * d, T * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
      const angle = p * (25 * Math.PI / 180);
      let sxScale = 1, syScale = 1;
      if (impact) {
        if (landed) {
          sxScale = 1.22;
          syScale = 0.72;
        } else {
          const q = (p - 0.85) / 0.15;
          sxScale = 1 + 0.12 * Math.sin(q * Math.PI);
          syScale = 1 - 0.18 * Math.sin(q * Math.PI);
        }
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(sxScale, syScale);
      ctx.fillStyle = '#5a5a5a';
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 2;
      ctx.shadowColor = 'rgba(255,255,255,0.18)';
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(-size * 0.45, -size * 0.15);
      ctx.lineTo(-size * 0.15, -size * 0.45);
      ctx.lineTo(size * 0.35, -size * 0.35);
      ctx.lineTo(size * 0.45, size * 0.1);
      ctx.lineTo(size * 0.1, size * 0.45);
      ctx.lineTo(-size * 0.4, size * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // light rim for contrast on dark dirt
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-size * 0.2, -size * 0.1);
      ctx.lineTo(size * 0.15, size * 0.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(size * 0.1, -size * 0.25);
      ctx.lineTo(size * 0.3, size * 0.05);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.moveTo(-size * 0.3, -size * 0.2);
      ctx.lineTo(size * 0.05, -size * 0.35);
      ctx.lineTo(-size * 0.05, -size * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      if (impact) {
        let q = (p - 0.85) / 0.15;
        if (landed) q = 0;
        const a = landed ? 0.7 : (1 - q);
        ctx.globalAlpha = a * 0.7;
        ctx.fillStyle = 'rgba(210,205,195,0.85)';
        ctx.beginPath();
        ctx.arc(x, toY, T * 0.6 * (landed ? 1.3 : (1 + q * 0.5)), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }


    // Vignette for depth.
    const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);


    // Visual tutorial: dim the board and show three large cues.
    if (game && game.tutorial && !game.state.over) {
      try {
        const st = game.state;
        const TT = this.T;
        const WW = this.cssW;
        const HH = this.cssH;
        const camYY = this.camY;
        const elapsed = Math.max(0, now - (game.tutorialStart || now));
        const dur = game.tutorialDuration || 6000;
        if (elapsed < dur) {
          const fadeIn = Math.min(1, elapsed / 250);
          const fadeOut = elapsed > dur - 400 ? Math.max(0, (dur - elapsed) / 400) : 1;
          const al = Math.min(fadeIn, fadeOut);
          const minerX = st.col * TT + TT / 2;
          const minerY = st.row * TT + TT / 2 - camYY;
          const chainColor = (st.chain && st.chain.color === 1) ? '#6bcfff' : '#ff6b6b';
          const mined = (st.mined && typeof st.mined.has === 'function') ? st.mined : null;
          const firstRow = Math.max(0, Math.floor(camYY / TT));
          const lastRow = Math.floor((camYY + HH) / TT);
          const tileAt = (r, c) => { try { return st.tileAt(st.seed, r, c); } catch (e) { return -1; } };
          const isFree = (r, c) => !mined || !mined.has(r * 7 + c);

          // dim the board behind the cues
          ctx.save();
          ctx.globalAlpha = al;
          ctx.fillStyle = 'rgba(0,0,0,0.5)';
          ctx.fillRect(0, 0, WW, HH);
          ctx.restore();

          // cue 1 (0.2s to 2.6s): a big white hand swipes left and right over the miner
          if (elapsed >= 200 && elapsed < 2600) {
            const p = (elapsed - 200) / 2400;
            const swing = Math.sin(p * Math.PI * 2) * 1.0;
            const hx = Math.max(TT * 0.6, Math.min(WW - TT * 0.6, minerX + swing * TT * 1.7));
            const hy = Math.min(HH - TT * 0.7, Math.max(TT * 0.9, minerY + TT * 0.95));
            ctx.save();
            ctx.globalAlpha = al;
            ctx.translate(hx, hy);
            ctx.lineWidth = 5;
            ctx.strokeStyle = 'rgba(0,0,0,0.8)';
            ctx.fillStyle = '#ffffff';
            ctx.lineJoin = 'round';
            const rr = (x0, y0, w, h, r) => {
              ctx.beginPath();
              if (ctx.roundRect) ctx.roundRect(x0, y0, w, h, r);
              else ctx.rect(x0, y0, w, h);
            };
            for (let i = 0; i < 4; i++) { rr(-21 + i * 11, -36, 9, 30, 4.5); ctx.fill(); ctx.stroke(); }
            rr(-25, -16, 50, 36, 13); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(-27, 0, 9, 14, -0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.restore();
          }

          // cue 2 (2.6s to 4.4s): two matching gems glow, a thick chain line joins them, +energy pops
          if (elapsed >= 2600 && elapsed < 4400) {
            let gems = [];
            for (let r = firstRow; r <= lastRow && r < 200 && gems.length < 2; r++) {
              for (let c = 0; c < 7 && gems.length < 2; c++) {
                const tl = tileAt(r, c);
                if ((tl === TILE.GEM0 || tl === TILE.GEM1) && isFree(r, c)) gems.push({ r, c });
              }
            }
            if (gems.length >= 2) {
              const p = (elapsed - 2600) / 1800;
              const pulse = 0.75 + 0.25 * Math.sin(elapsed / 120);
              const pts = gems.map(g => ({ x: g.c * TT + TT / 2, y: g.r * TT + TT / 2 - camYY }));
              ctx.save();
              ctx.globalAlpha = al * pulse;
              ctx.strokeStyle = chainColor;
              ctx.lineWidth = 8;
              ctx.beginPath();
              ctx.moveTo(pts[0].x, pts[0].y);
              ctx.lineTo(pts[1].x, pts[1].y);
              ctx.stroke();
              for (const pt of pts) {
                const rad = TT * 0.4;
                ctx.globalAlpha = al * 0.45 * pulse;
                ctx.fillStyle = chainColor;
                ctx.beginPath(); ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2); ctx.fill();
                ctx.globalAlpha = al * pulse;
                ctx.lineWidth = 5;
                ctx.beginPath(); ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2); ctx.stroke();
              }
              ctx.globalAlpha = al;
              ctx.fillStyle = '#ffffff';
              ctx.font = 'bold 30px system-ui, sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.strokeStyle = 'rgba(0,0,0,0.85)';
              ctx.lineWidth = 5;
              const px = pts[0].x;
              const py = pts[0].y - TT * (1.0 + p * 1.6);
              const txt = '+' + (CONFIG.batteryGain || 30);
              ctx.strokeText(txt, px, py);
              ctx.fillText(txt, px, py);
              ctx.restore();
            }
          }

          // cue 3 (4.4s to 6s): a rock in front of the miner cracks, chips fly
          if (elapsed >= 4400 && elapsed < 6000) {
            let rr0 = -1, cc0 = -1;
            for (let r = firstRow; r <= lastRow && r < 200 && rr0 < 0; r++) {
              for (let c = 0; c < 7; c++) {
                const tl = tileAt(r, c);
                if ((tl === TILE.ROCK || tl === TILE.HARDROCK) && isFree(r, c)) { rr0 = r; cc0 = c; break; }
              }
            }
            if (rr0 >= 0) {
              const p = Math.min(1, (elapsed - 4400) / 1600);
              const shake = p < 0.6 ? Math.sin(elapsed / 30) * 5 : 0;
              const x = cc0 * TT - camYY * 0;
              const y = rr0 * TT - camYY;
              ctx.save();
              ctx.globalAlpha = al;
              ctx.translate(shake, shake * 0.5);
              ctx.fillStyle = 'rgba(255,255,255,0.10)';
              ctx.fillRect(x, y, TT, TT);
              ctx.strokeStyle = 'rgba(255,255,255,0.35)';
              ctx.lineWidth = 12;
              ctx.beginPath();
              ctx.moveTo(x + TT * 0.2, y + TT * 0.15);
              ctx.lineTo(x + TT * 0.5, y + TT * 0.45);
              ctx.lineTo(x + TT * 0.38, y + TT * 0.8);
              ctx.moveTo(x + TT * 0.5, y + TT * 0.45);
              ctx.lineTo(x + TT * 0.82, y + TT * 0.6);
              ctx.stroke();
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 6;
              ctx.beginPath();
              ctx.moveTo(x + TT * 0.2, y + TT * 0.15);
              ctx.lineTo(x + TT * 0.5, y + TT * 0.45);
              ctx.lineTo(x + TT * 0.38, y + TT * 0.8);
              ctx.moveTo(x + TT * 0.5, y + TT * 0.45);
              ctx.lineTo(x + TT * 0.82, y + TT * 0.6);
              ctx.stroke();
              ctx.fillStyle = '#e8e2d8';
              for (let i = 0; i < 5; i++) {
                const ang = (-Math.PI / 2) + (i - 2) * 0.5;
                const d = TT * (0.35 + p * 0.9);
                ctx.beginPath();
                ctx.arc(x + TT / 2 + Math.cos(ang) * d, y + TT / 2 + Math.sin(ang) * d, 3, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.restore();
            }
          }
        }
      } catch (e) {}
    }

    // Chase-mode lava wall: fills every row from the top of the mine down to the lava row.
    if (this.game && this.game.chase && Number.isFinite(this.lavaRow)) {
      const lr = this.lavaRow;
      const W = this.cssW;
      const topY = -this.camY;
      const bottomY = (lr + 1) * this.T - this.camY;
      const grad = this.ctx.createLinearGradient(0, topY, 0, bottomY);
      grad.addColorStop(0, 'rgba(255,90,60,0.85)');
      grad.addColorStop(0.6, 'rgba(255,120,60,0.75)');
      grad.addColorStop(1, 'rgba(255,200,80,0.95)');
      this.ctx.fillStyle = grad;
      this.ctx.fillRect(0, topY, W, Math.max(0, bottomY - topY));
      // hot edge
      this.ctx.fillStyle = '#ffe07a';
      this.ctx.fillRect(0, bottomY - 4, W, 6);
      // glow
      this.ctx.globalAlpha = 0.25;
      this.ctx.fillStyle = CANVAS.danger;
      this.ctx.fillRect(0, bottomY - this.T, W, this.T * 2);
      this.ctx.globalAlpha = 1;
    }

    ctx.restore();
  }
  drawMiner(row, col, _colors, now, opts) {
    opts = opts || {};
    if (_colors && !opts.colors) opts.colors = _colors;
    // player (miner): cartoon miner with helmet lamp, pickaxe swing, idle bob
    const ctx = this.ctx;
    const _depthBefore = this._saveDepth ? this._saveDepth() : 0;
    ctx.save();
    const ghostActive = (opts && opts.isOpponent) ? !!(opts.ghostActive) : !!(this.game && this.game.state && this.game.state.ghostUntil && this.game.state.ghostUntil > this.game.state.moves.length);
    const _op = (opts && opts.opacity != null) ? opts.opacity : 1;
    const _finalOp = ghostActive ? Math.min(_op, 0.6) : _op;
    if (_finalOp !== 1) ctx.globalAlpha = _finalOp;
    const T = this.T;
    const camY = this.camY;
    const pr = row;
    const pc = col;
    const colors = opts && opts.colors ? opts.colors : (this.minerColors || { skin:'#f2d6b3', suit:'#4a74b8', suitDark:'#24457a', helmet:'#ffe06a', helmetDark:'#e0a800', lamp:'#fff9d6', lampCore:'#ffde5c' });
    const skin = ghostActive ? '#e8f4ff' : (colors.skin || '#f2d6b3');
    const suit = ghostActive ? '#bfe7ff' : (colors.suit || '#4a74b8');
    const suitDark = ghostActive ? '#7fb8ff' : (colors.suitDark || '#24457a');
    const helmet = ghostActive ? '#dcecff' : (colors.helmet || '#ffe06a');
    const helmetDark = ghostActive ? '#a8cfff' : (colors.helmetDark || '#e0a800');
    const lamp = ghostActive ? '#ffffff' : (colors.lamp || '#fff9d6');
    const lampCore = ghostActive ? '#bfe7ff' : (colors.lampCore || '#ffde5c');
    const pickaxe = (colors && colors.pickaxe) ? colors.pickaxe : 'iron';
    const m = T * 0.44;
    const pxRaw = pc * T + T / 2;
    // keep the miner (and his pickaxe) fully inside the board at edge columns
    const px = Math.max(m * 1.1, Math.min(this.cssW - m * 1.1, pxRaw));
    const py = pr * T + T / 2 - camY;
    const falling = (opts && opts.isOpponent) ? false : !!(this.game && this.game.state && (this.game.state.caveIn || (this.game.state.pendingCaveIns && this.game.state.pendingCaveIns.length)));
    const speedActive = (opts && opts.isOpponent) ? false : !!(this.game && this.game.state && this.game.state.fastUntil !== undefined && this.game.state.fastUntil > this.game.state.moves.length);
    const digDur = speedActive ? 45 : 140;
    const digging = (opts && opts.isOpponent) ? false : !!(this.playerAnim && now - this.playerAnim.start < digDur);
    const digT = digging ? (now - this.playerAnim.start) / digDur : 0;
    const bob = falling ? 0 : Math.sin(now / 220) * (T * 0.035);
    const squash = digging ? 1 + Math.sin(digT * Math.PI) * 0.06 : 1;
    const bodyY = py + bob + (ghostActive ? Math.sin(now / 260) * (T * 0.14) : 0);
    // magnet pull curve
    if (this.game && this.game.magnetUntil && now < this.game.magnetUntil) {
      ctx.save();
      ctx.strokeStyle = 'rgba(191,231,255,0.9)';
      ctx.lineWidth = Math.max(2, T * 0.05);
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const r = m * 0.7 + Math.sin(a * 3 + now * 0.01) * m * 0.15;
        const x = px + Math.cos(a) * r;
        const y = bodyY + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    // shield ring
    if (this.game && this.game.state && (this.game.state.shield || 0) > 0) {
      ctx.strokeStyle = 'rgba(120,220,255,0.9)';
      ctx.lineWidth = Math.max(2, T * 0.06);
      ctx.beginPath();
      if (ctx.ellipse) ctx.ellipse(px, bodyY, m * 0.95, m * 0.95, 0, 0, Math.PI * 2);
      else ctx.arc(px, bodyY, m * 0.95, 0, Math.PI * 2);
      ctx.stroke();
    }
    // shield pop flash
    if (this.shieldPop) {
      const el = now - this.shieldPop.start;
      if (el > 600) this.shieldPop = null;
      else {
        const p = el / 600;
        const rad = m * (0.95 + p * 1.4);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = '#bfe7ff';
        ctx.lineWidth = Math.max(2, T * 0.08);
        ctx.beginPath();
        if (ctx.ellipse) ctx.ellipse(px, bodyY, rad, rad, 0, 0, Math.PI * 2);
        else ctx.arc(px, bodyY, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    // speed pick lightning indicator
    if (this.game && this.game.state && this.game.state.fastUntil !== undefined && this.game.state.fastUntil > this.game.state.moves.length) {
      ctx.save();
      ctx.strokeStyle = '#bfe7ff';
      ctx.lineWidth = Math.max(2, T * 0.06);
      ctx.beginPath();
      ctx.moveTo(px + m * 0.9, bodyY - m * 0.6);
      ctx.lineTo(px + m * 1.15, bodyY - m * 0.2);
      ctx.lineTo(px + m * 0.95, bodyY - m * 0.2);
      ctx.lineTo(px + m * 1.2, bodyY + m * 0.2);
      ctx.stroke();
      ctx.restore();
      // remaining taps count
      try {
        const taps = Math.floor((this.game.state.fastUntil - this.game.state.moves.length) / 2);
        ctx.save();
        ctx.fillStyle = '#bfe7ff';
        ctx.font = 'bold ' + Math.max(10, Math.floor(T * 0.32)) + 'px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(taps), px + m * 1.25, bodyY);
        ctx.restore();
      } catch (e) {}
    }
    // ghost trail + countdown ring
    if (ghostActive) {
      ctx.save();
      for (let i = 1; i <= 4; i++) {
        ctx.globalAlpha = Math.max(0, 0.32 - i * 0.07);
        ctx.fillStyle = 'rgba(191,231,255,0.7)';
        ctx.beginPath();
        ctx.arc(px, bodyY + i * T * 0.22, Math.max(2, m * (0.32 - i * 0.05)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      // countdown ring
      if (this.game && this.game.state) {
        const total = (CONFIG && CONFIG.ghostMoves) ? CONFIG.ghostMoves : 12;
        const rem = Math.max(0, this.game.state.ghostUntil - this.game.state.moves.length);
        const frac = Math.max(0, Math.min(1, rem / total));
        ctx.save();
        ctx.strokeStyle = 'rgba(191,231,255,0.95)';
        ctx.lineWidth = Math.max(2, T * 0.06);
        ctx.beginPath();
        ctx.arc(px, bodyY, m * 1.22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.stroke();
        ctx.restore();
      }
    }
    // ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    if (ctx.ellipse) ctx.ellipse(px, py + m * 0.78, m * 0.55, m * 0.18, 0, 0, Math.PI * 2);
    else ctx.arc(px, py + m * 0.78, m * 0.35, 0, Math.PI * 2);
    ctx.fill();
    // lamp glow
    const lampGlow = ctx.createRadialGradient(px, bodyY - m * 0.2, T * 0.1, px, bodyY - m * 0.1, T * 0.95);
    lampGlow.addColorStop(0, 'rgba(255,244,190,0.22)');
    lampGlow.addColorStop(1, 'rgba(255,244,190,0)');
    ctx.fillStyle = lampGlow;
    ctx.fillRect(px - T, bodyY - T, T * 2, T * 2);
    ctx.save();
    ctx.translate(px, bodyY);
    if (ctx.scale) ctx.scale(1 / squash, squash);
    const br = (x,y,w,h,r)=>{ctx.beginPath(); if(ctx.roundRect) ctx.roundRect(x,y,w,h,r); else ctx.rect(x,y,w,h); ctx.fill();};
    // boots
    ctx.fillStyle = '#2a1a10';
    br(-m*0.52, m*0.5, m*0.42, m*0.24, 3);
    br(m*0.1, m*0.5, m*0.42, m*0.24, 3);
    // legs
    ctx.fillStyle = suit;
    br(-m*0.42, m*0.18, m*0.3, m*0.38, 3);
    br(m*0.12, m*0.18, m*0.3, m*0.38, 3);
    // backpack (optional)
    if (colors && colors.backpack) {
      const bc = colors.backpackColor || '#3a2e24';
      ctx.fillStyle = bc;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-m*0.85, -m*0.15, m*0.32, m*0.55, 4); else ctx.rect(-m*0.85, -m*0.15, m*0.32, m*0.55); ctx.fill();
      ctx.strokeStyle = 'rgba(20,12,8,0.92)'; ctx.lineWidth = Math.max(1.2, T*0.03); ctx.stroke();
      // straps
      ctx.strokeStyle = bc; ctx.lineWidth = Math.max(1.5, T*0.04);
      ctx.beginPath(); ctx.moveTo(-m*0.62, -m*0.05); ctx.lineTo(-m*0.56, m*0.15); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-m*0.62, m*0.25); ctx.lineTo(-m*0.56, m*0.4); ctx.stroke();
    }
    // body / overalls
    const bodyGrad = ctx.createLinearGradient(-m*0.55, -m*0.15, m*0.55, m*0.55);
    bodyGrad.addColorStop(0, suit); bodyGrad.addColorStop(1, suitDark);
    ctx.fillStyle = bodyGrad;
    br(-m*0.56, -m*0.05, m*1.12, m*0.72, 7);
    ctx.strokeStyle = 'rgba(20,12,8,0.92)'; ctx.lineWidth = Math.max(1.8, T * 0.05); ctx.stroke();
    // straps
    ctx.fillStyle = suit;
    br(-m*0.34, -m*0.12, m*0.16, m*0.34, 2);
    br(m*0.18, -m*0.12, m*0.16, m*0.34, 2);
    // belt
    ctx.fillStyle = '#7a4a22';
    br(-m*0.56, m*0.38, m*1.12, m*0.14, 2);
    ctx.fillStyle = CANVAS.gold;
    br(-m*0.1, m*0.36, m*0.2, m*0.18, 2);
    // arms
    const armSwing = digging ? Math.sin(digT * Math.PI) * (m * 0.35) : 0;
    ctx.fillStyle = suit;
    ctx.save(); ctx.translate(-m*0.62, m*0.05); ctx.rotate(falling ? -0.9 : 0.15);
    br(-m*0.1, 0, m*0.22, m*0.46, 4); ctx.restore();
    ctx.save(); ctx.translate(m*0.62, m*0.05 - armSwing*0.3); ctx.rotate(falling ? 0.9 : -0.15 - armSwing*0.02);
    br(-m*0.12, -armSwing*0.2, m*0.22, m*0.46 + armSwing*0.3, 4); ctx.restore();
    // hands
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(-m*0.7, m*0.5 + (falling?-m*0.2:0), m*0.12, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(m*0.7, m*0.5 - armSwing*0.5 + (falling?-m*0.2:0), m*0.12, 0, Math.PI*2); ctx.fill();
    // head
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(0, -m*0.44, m*0.42, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = 'rgba(20,12,8,0.92)'; ctx.lineWidth = Math.max(1.5, T * 0.04); ctx.stroke();
    // eyes (idle blink)
    const blink = (now % 4200) < 160;
    if (blink) {
      ctx.strokeStyle = '#1a120e'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-m*0.22, -m*0.48); ctx.lineTo(-m*0.08, -m*0.48); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(m*0.08, -m*0.48); ctx.lineTo(m*0.22, -m*0.48); ctx.stroke();
    } else {
      ctx.fillStyle = '#1a120e';
      ctx.beginPath(); ctx.arc(-m*0.15, -m*0.48, m*0.075, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(m*0.15, -m*0.48, m*0.075, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-m*0.12, -m*0.51, m*0.025, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(m*0.18, -m*0.51, m*0.025, 0, Math.PI*2); ctx.fill();
    }
    // smile
    ctx.strokeStyle = '#5a2e1a'; ctx.lineWidth = 1.4; ctx.lineCap='round';
    ctx.beginPath(); ctx.arc(0, -m*0.36, m*0.16, 0.15*Math.PI, 0.85*Math.PI); ctx.stroke();
    // cheeks
    ctx.fillStyle = 'rgba(235,120,120,0.28)';
    ctx.beginPath(); ctx.arc(-m*0.28, -m*0.38, m*0.09, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(m*0.28, -m*0.38, m*0.09, 0, Math.PI*2); ctx.fill();
    // hat / helmet style
    const hatStyle = (colors && colors.hatStyle) ? colors.hatStyle : 'hardhat';
    if (hatStyle === 'beanie') {
      const bg = ctx.createLinearGradient(-m*0.4, -m*0.95, m*0.4, -m*0.5);
      bg.addColorStop(0, helmet); bg.addColorStop(1, helmetDark);
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(0, -m*0.74, m*0.42, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = helmetDark;
      br(-m*0.46, -m*0.78, m*0.92, m*0.14, 4);
      ctx.strokeStyle = 'rgba(20,12,8,0.92)'; ctx.lineWidth = Math.max(1.5, T*0.04); ctx.stroke();
    } else if (hatStyle === 'cap') {
      const bg = ctx.createLinearGradient(-m*0.4, -m*0.95, m*0.4, -m*0.5);
      bg.addColorStop(0, helmet); bg.addColorStop(1, helmetDark);
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(0, -m*0.74, m*0.4, Math.PI, Math.PI*0.15); ctx.closePath(); ctx.fill();
      ctx.fillStyle = helmet;
      br(-m*0.62, -m*0.78, m*1.24, m*0.16, 4);
      ctx.strokeStyle = 'rgba(20,12,8,0.92)'; ctx.lineWidth = Math.max(1.5, T*0.04); ctx.stroke();
    } else if (hatStyle === 'bandana') {
      // Tied bandana: triangle over hair + knot + two short tails.
      const bg = ctx.createLinearGradient(-m*0.5, -m*0.9, m*0.5, -m*0.5);
      bg.addColorStop(0, helmet); bg.addColorStop(1, helmetDark);
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(-m*0.5, -m*0.6);
      ctx.lineTo(0, -m*0.9);
      ctx.lineTo(m*0.3, -m*0.6);
      ctx.closePath();
      ctx.fill();
      // knot
      ctx.fillStyle = helmetDark;
      ctx.beginPath(); ctx.arc(m*0.28, -m*0.62, m*0.1, 0, Math.PI*2); ctx.fill();
      // tails
      ctx.strokeStyle = helmetDark; ctx.lineWidth = Math.max(2, T*0.05); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(m*0.32, -m*0.58); ctx.lineTo(m*0.46, -m*0.42); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(m*0.3, -m*0.55); ctx.lineTo(m*0.44, -m*0.35); ctx.stroke();
      ctx.strokeStyle = 'rgba(20,12,8,0.92)'; ctx.lineWidth = Math.max(1.2, T*0.03);
      ctx.beginPath(); ctx.moveTo(-m*0.5, -m*0.6); ctx.lineTo(m*0.3, -m*0.6); ctx.stroke();
    } else if (hatStyle === 'fullhat') {
      const bg = ctx.createLinearGradient(-m*0.45, -m*0.95, m*0.45, -m*0.5);
      bg.addColorStop(0, helmet); bg.addColorStop(1, helmetDark);
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(0, -m*0.74, m*0.46, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = helmet;
      ctx.fillRect(-m*0.54, -m*0.76, m*1.08, m*0.18);
      ctx.strokeStyle = 'rgba(20,12,8,0.92)'; ctx.lineWidth = Math.max(1.8, T*0.05);
      ctx.strokeRect(-m*0.54, -m*0.76, m*1.08, m*0.18);
      // lamp
      ctx.fillStyle = lampCore;
      ctx.beginPath(); ctx.arc(0, -m*0.74, m*0.12, 0, Math.PI*2); ctx.fill();
    } else if (hatStyle === 'visor') {
      const bg = ctx.createLinearGradient(-m*0.4, -m*0.9, m*0.4, -m*0.5);
      bg.addColorStop(0, helmet); bg.addColorStop(1, helmetDark);
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(0, -m*0.74, m*0.4, Math.PI, Math.PI*0.2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = helmet;
      ctx.fillRect(-m*0.6, -m*0.78, m*1.2, m*0.14);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(-m*0.55, -m*0.62, m*1.1, m*0.12);
      ctx.strokeStyle = 'rgba(20,12,8,0.92)'; ctx.lineWidth = Math.max(1.5, T*0.04);
      ctx.strokeRect(-m*0.6, -m*0.78, m*1.2, m*0.14);
    } else {
      const hg = ctx.createLinearGradient(-m*0.4, -m*0.95, m*0.4, -m*0.5);
      hg.addColorStop(0,helmet); hg.addColorStop(1,helmetDark);
      ctx.fillStyle = hg;
      ctx.beginPath(); ctx.arc(0, -m*0.74, m*0.46, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = helmet;
      br(-m*0.54, -m*0.76, m*1.08, m*0.16, 4);
      ctx.strokeStyle = 'rgba(20,12,8,0.92)'; ctx.lineWidth = Math.max(1.8, T * 0.05);
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(-m*0.54, -m*0.76, m*1.08, m*0.16, 4); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(20,12,8,0.92)'; ctx.lineWidth = Math.max(1.8, T * 0.05);
      ctx.beginPath(); ctx.arc(0, -m*0.74, m*0.46, Math.PI, 0); ctx.stroke();
      ctx.strokeStyle = helmetDark; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(0, -m*0.74, m*0.46, Math.PI, 0); ctx.stroke();
    }
    // lamp
    ctx.shadowColor = 'rgba(255,247,214,0.95)'; ctx.shadowBlur = T * 0.5;
    ctx.fillStyle = lamp; ctx.beginPath(); ctx.arc(0, -m*0.9, m*0.13, 0, Math.PI*2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = lampCore; ctx.beginPath(); ctx.arc(0, -m*0.9, m*0.08, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = helmetDark; ctx.lineWidth = 1; ctx.stroke();
    // helmet lamp beam (dark mode)
    ctx.save();
    ctx.globalAlpha = 0.16;
    const beam = ctx.createLinearGradient(0, -m*0.9, 0, m*1.9);
    beam.addColorStop(0, 'rgba(255,244,190,0.7)');
    beam.addColorStop(1, 'rgba(255,244,190,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(-m*0.12, -m*0.9);
    ctx.lineTo(m*0.12, -m*0.9);
    ctx.lineTo(m*0.9, m*1.9);
    ctx.lineTo(-m*0.9, m*1.9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // pickaxe - kept fully inside the miner's tile, behind the body when needed
    const pickAngle = digging ? -0.7 + digT * 1.2 : -0.3;
    ctx.save();
    ctx.translate(m*0.72, m*0.22 - armSwing*0.2);
    ctx.rotate(pickAngle);
    ctx.strokeStyle = '#7a5630'; ctx.lineWidth = 3; ctx.lineCap='round';
    ctx.beginPath(); ctx.moveTo(0, m*0.12); ctx.lineTo(m*0.04, -m*0.5); ctx.stroke();
    const pickHeadColor = pickaxe === 'gold' ? '#ffd700' : pickaxe === 'crystal' ? '#bfe7ff' : pickaxe === 'copper' ? '#d4845a' : pickaxe === 'emerald' ? '#5fd38d' : pickaxe === 'neon' ? '#39ff14' : pickaxe === 'void' ? '#9b59b6' : pickaxe === 'sunset' ? '#ff8c00' : '#d8d8d8';
    const pStyle = (colors && colors.pickaxeStyle) ? colors.pickaxeStyle : 'classic';
    ctx.fillStyle = pickHeadColor;
    ctx.beginPath();
    if (pStyle === 'wide') {
      ctx.moveTo(-m*0.3, -m*0.52); ctx.lineTo(m*0.34, -m*0.52); ctx.lineTo(m*0.4, -m*0.4); ctx.lineTo(m*0.08, -m*0.3); ctx.lineTo(-m*0.08, -m*0.3); ctx.lineTo(-m*0.36, -m*0.4); ctx.closePath();
    } else if (pStyle === 'pointed') {
      ctx.moveTo(-m*0.2, -m*0.52); ctx.lineTo(m*0.24, -m*0.52); ctx.lineTo(m*0.3, -m*0.42); ctx.lineTo(m*0.06, -m*0.28); ctx.lineTo(-m*0.06, -m*0.28); ctx.lineTo(-m*0.26, -m*0.42); ctx.closePath();
    } else if (pStyle === 'axe') {
      ctx.rect(m*0.02, -m*0.56, m*0.3, m*0.22);
    } else {
      ctx.moveTo(-m*0.22, -m*0.54); ctx.lineTo(m*0.26, -m*0.54); ctx.lineTo(m*0.32, -m*0.42); ctx.lineTo(m*0.05, -m*0.34); ctx.lineTo(-m*0.05, -m*0.34); ctx.lineTo(-m*0.28, -m*0.42); ctx.closePath();
    }
    ctx.fill();
    ctx.strokeStyle = '#666'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
    ctx.restore();
    ctx.restore();

  }
}
