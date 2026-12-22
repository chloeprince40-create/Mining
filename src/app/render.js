import { T } from '../engine/gen.js';
import { CONFIG } from '../engine/config.js';
// Canvas 2D renderer. Pure view: reads a game object and draws.
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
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
    this.remotePlayers = []; // [{pid,country,row,col,alive,score}]
    this.scorePops = [];
    this.shake = 0;
    this.shakeT = 0;
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.particles = [];
    this.maxParticles = 80;
    this.dust = null;
    this.sprites = {};
    this.lastFrame = 0;
    this.camInitialized = false;
    this.frameTimes = [];
    this.lowDpr = false;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.T = Math.floor(Math.min(w, 560) / 7);
    if (this.T < 40) this.T = 40;
    this.cssW = this.T * 7;
    // Reserve the bottom stack: HUD (72px) + the Bank/message row (60px).
    this.cssH = Math.max(200, h - 132);
    this.canvas.style.width = this.cssW + 'px';
    this.canvas.style.height = this.cssH + 'px';
    this.canvas.style.left = (w - this.cssW) / 2 + 'px';
    this.canvas.style.top = '0px';
    this.dpr = this.lowDpr ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.cssW * this.dpr);
    this.canvas.height = Math.floor(this.cssH * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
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
    // dirt: one calm, consistent tone with subtle texture and a clear border
    {
      const c = off(T, T);
      const x = c.getContext('2d');
      const dg = x.createLinearGradient(0, 0, T, T);
      dg.addColorStop(0, '#6b4a30');
      dg.addColorStop(1, '#4a3220');
      rr(x, 3, 1, 1, T - 2, T - 2);
      x.fillStyle = dg;
      x.fill();
      // texture
      for (let i = 0; i < 8; i++) {
        const px = (i * 13 + 3) % (T - 6) + 3;
        const py = (i * 17 + 5) % (T - 6) + 3;
        x.fillStyle = i % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.07)';
        x.fillRect(px, py, 2, 2);
      }
      // clear tile border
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
      const c = off(T, T);
      const x = c.getContext('2d');
      x.fillStyle = '#1a120e';
      x.fillRect(0, 0, T, T);
      x.strokeStyle = 'rgba(255,255,255,0.06)';
      x.lineWidth = 1;
      x.strokeRect(0.5, 0.5, T - 1, T - 1);
      x.strokeStyle = 'rgba(255,255,255,0.08)';
      x.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        x.beginPath();
        x.moveTo(2, 3 + i * (T / 4));
        x.lineTo(T - 2, 6 + i * (T / 4));
        x.stroke();
      }
      this.sprites.empty = c;
    }
    // rock: grey boulder with facets/cracks
    for (let v = 0; v < 2; v++) {
      const c = off(T, T);
      const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, T, T);
      g.addColorStop(0, v ? '#7a7a7a' : '#6e6e6e');
      g.addColorStop(1, v ? '#4a4a4a' : '#444444');
      rr(x, 4, 1, 1, T - 2, T - 2);
      x.fillStyle = g;
      x.fill();
      rr(x, 4, 1, 1, T - 2, T - 2);
      x.strokeStyle = 'rgba(0,0,0,0.75)';
      x.lineWidth = 1.5;
      x.stroke();
      x.strokeStyle = 'rgba(0,0,0,0.6)';
      x.lineWidth = 1;
      x.beginPath();
      x.moveTo(T * 0.25, T * 0.15);
      x.lineTo(T * 0.55, T * 0.5);
      x.lineTo(T * 0.3, T * 0.85);
      x.stroke();
      x.beginPath();
      x.moveTo(T * 0.6, T * 0.2);
      x.lineTo(T * 0.8, T * 0.6);
      x.stroke();
      // facet highlight
      x.fillStyle = 'rgba(255,255,255,0.12)';
      x.beginPath();
      x.moveTo(T * 0.2, T * 0.2);
      x.lineTo(T * 0.5, T * 0.15);
      x.lineTo(T * 0.4, T * 0.45);
      x.closePath();
      x.fill();
      this.sprites['rock' + v] = c;
    }
    // hard rock: dark solid tile with a white cross
    {
      const c = off(T, T);
      const x = c.getContext('2d');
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
      const c = off(T, T);
      const x = c.getContext('2d');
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
    const gemDefs = [
      { fill: '#E4572E', light: '#ff8a6a', dark: '#a82f14', glow: 'rgba(255,120,90,0.55)', shape: 'ruby' },
      { fill: '#2E86DE', light: '#7dc0ff', dark: '#145a9e', glow: 'rgba(90,170,255,0.55)', shape: 'sapphire' },
    ];
    for (let i = 0; i < 2; i++) {
      const c = off(T, T);
      const x = c.getContext('2d');
      const cx = T / 2, cy = T / 2;
      const g = gemDefs[i];
      // glow
      const glow = x.createRadialGradient(cx, cy, T * 0.1, cx, cy, T * 0.52);
      glow.addColorStop(0, g.glow);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = glow;
      x.fillRect(0, 0, T, T);
      // shape
      x.beginPath();
      if (g.shape === 'ruby') {
        const r = T * 0.34, r2 = T * 0.17;
        for (let k = 0; k < 10; k++) {
          const rr = k % 2 === 0 ? r : r2;
          const a = (Math.PI / 5) * k - Math.PI / 2;
          const px = cx + rr * Math.cos(a);
          const py = cy + rr * Math.sin(a);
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
      x.strokeStyle = 'rgba(255,255,255,0.9)';
      x.lineWidth = 1.6;
      x.stroke();
      // facets
      x.strokeStyle = 'rgba(255,255,255,0.35)';
      x.lineWidth = 1;
      x.beginPath(); x.moveTo(cx, cy - T * 0.28); x.lineTo(cx, cy + T * 0.28); x.stroke();
      x.beginPath(); x.moveTo(cx - T * 0.24, cy); x.lineTo(cx + T * 0.24, cy); x.stroke();
      x.beginPath(); x.moveTo(cx - T * 0.16, cy - T * 0.16); x.lineTo(cx + T * 0.16, cy + T * 0.16); x.stroke();
      // sparkle
      x.fillStyle = 'rgba(255,255,255,0.95)';
      x.beginPath(); x.arc(cx - T * 0.12, cy - T * 0.14, T * 0.055, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.75)';
      x.beginPath(); x.arc(cx + T * 0.1, cy - T * 0.04, T * 0.03, 0, Math.PI * 2); x.fill();
      this.sprites['gem' + i] = c;
    }
    // battery: battery shape with + terminal and charge level
    {
      const c = off(T, T);
      const x = c.getContext('2d');
      // body
      rr(x, 3, T * 0.18, T * 0.32, T * 0.6, T * 0.36);
      x.fillStyle = '#1e3a2a';
      x.fill();
      x.strokeStyle = '#2ECC71';
      x.lineWidth = 1.5;
      x.stroke();
      // charge level
      rr(x, 2, T * 0.22, T * 0.36, T * 0.52, T * 0.28);
      x.fillStyle = '#2ECC71';
      x.fill();
      // + terminal
      x.fillStyle = '#2ECC71';
      x.fillRect(T * 0.42, T * 0.2, T * 0.16, T * 0.14);
      x.fillStyle = '#fff';
      x.fillRect(T * 0.47, T * 0.22, T * 0.06, T * 0.1);
      x.fillRect(T * 0.44, T * 0.25, T * 0.12, T * 0.04);
      this.sprites.battery = c;
    }
    // boost sprites
    const boostDefs = [
      { key: 'speedPick', color: '#F5C518', sym: '⚡' },
      { key: 'shield', color: '#2E86DE', sym: '🛡' },
      { key: 'magnet', color: '#9b59b6', sym: '🧲' },
      { key: 'doubler', color: '#E4572E', sym: '×2' },
      { key: 'bomb', color: '#555', sym: '💣' },
    { key: 'geode', color: '#FFD700', sym: '◇' },
    ];
    for (const bd of boostDefs) {
      const c = off(T, T);
      const x = c.getContext('2d');
      x.fillStyle = bd.color;
      x.beginPath();
      x.arc(T / 2, T / 2, T * 0.38, 0, Math.PI * 2);
      x.fill();
      x.strokeStyle = '#111';
      x.lineWidth = 1.5;
      x.stroke();
      x.fillStyle = '#fff';
      x.font = 'bold ' + Math.floor(T * 0.4) + 'px system-ui';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(bd.sym, T / 2, T / 2 + 1);
      this.sprites[bd.key] = c;
    }
    // lava: molten pool built from layered glow blobs, dark crust plates,
    // glowing cracks and popping bubbles. 6 frames drift slowly.
    const lavaFrames = 6;
    for (let f = 0; f < lavaFrames; f++) {
      const c = off(T, T);
      const x = c.getContext('2d');
      // dark rock bed underneath the flow
      const bed = x.createLinearGradient(0, 0, T, T);
      bed.addColorStop(0, '#1a0402');
      bed.addColorStop(1, '#0a0101');
      x.fillStyle = bed;
      x.fillRect(0, 0, T, T);
      // swirling molten blobs
      const blobs = [
        { cx: 0.35, cy: 0.4, r: 0.45, color: '#b22222' },
        { cx: 0.65, cy: 0.6, r: 0.4, color: '#ff6a00' },
        { cx: 0.5, cy: 0.25, r: 0.35, color: '#ff8c00' },
        { cx: 0.25, cy: 0.7, r: 0.3, color: '#ffc300' },
      ];
      x.globalCompositeOperation = 'lighter';
      for (let i = 0; i < blobs.length; i++) {
        const b = blobs[i];
        const t = (f / lavaFrames) * Math.PI * 2 + i * 1.1;
        const bx = (b.cx + 0.08 * Math.cos(t)) * T;
        const by = (b.cy + 0.08 * Math.sin(t)) * T;
        const br = b.r * T;
        const g = x.createRadialGradient(bx, by, 0, bx, by, br);
        g.addColorStop(0, b.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, T, T);
      }
      // hot yellow-white core drifting slowly
      const a = (f / lavaFrames) * Math.PI * 2;
      const hx = (0.5 + 0.12 * Math.cos(a)) * T;
      const hy = (0.5 + 0.12 * Math.sin(a)) * T;
      const core = x.createRadialGradient(hx, hy, 0, hx, hy, T * 0.32);
      core.addColorStop(0, 'rgba(255,255,230,0.95)');
      core.addColorStop(0.4, 'rgba(255,200,60,0.85)');
      core.addColorStop(1, 'rgba(255,120,0,0)');
      x.fillStyle = core;
      x.fillRect(0, 0, T, T);
      x.globalCompositeOperation = 'source-over';
      // cooled crust plates (irregular polygons, slowly drifting)
      const plates = [
        { cx: 0.18, cy: 0.2, size: 0.22, rot: 0.3 },
        { cx: 0.78, cy: 0.25, size: 0.2, rot: -0.5 },
        { cx: 0.25, cy: 0.75, size: 0.24, rot: 0.8 },
        { cx: 0.72, cy: 0.72, size: 0.2, rot: -0.2 },
        { cx: 0.5, cy: 0.5, size: 0.18, rot: 1 },
      ];
      for (let i = 0; i < plates.length; i++) {
        const pl = plates[i];
        const drift = (f / lavaFrames) * Math.PI * 2;
        const px = (pl.cx + 0.04 * Math.cos(drift + i)) * T;
        const py = (pl.cy + 0.04 * Math.sin(drift + i)) * T;
        const pr = pl.size * T;
        x.fillStyle = '#1a0a06';
        x.beginPath();
        const nv = 7;
        for (let v = 0; v < nv; v++) {
          const ang = (v / nv) * Math.PI * 2 + pl.rot;
          const rad = pr * (0.7 + 0.3 * Math.sin(v * 2.1 + i));
          const vx = px + Math.cos(ang) * rad;
          const vy = py + Math.sin(ang) * rad;
          if (v === 0) x.moveTo(vx, vy);
          else x.lineTo(vx, vy);
        }
        x.closePath();
        x.fill();
      }
      // glowing cracks between the crust
      x.strokeStyle = '#ff9f1c';
      x.lineWidth = 1.6;
      x.shadowColor = '#ff6a00';
      x.shadowBlur = T * 0.18;
      const cracks = [
        [0.1, 0.3, 0.45, 0.5],
        [0.45, 0.5, 0.85, 0.25],
        [0.2, 0.6, 0.5, 0.55],
        [0.5, 0.55, 0.8, 0.75],
        [0.3, 0.15, 0.5, 0.5],
      ];
      for (const cr of cracks) {
        x.beginPath();
        x.moveTo(cr[0] * T, cr[1] * T);
        x.lineTo(cr[2] * T, cr[3] * T);
        x.stroke();
      }
      x.shadowBlur = 0;
      // bubbles swelling and popping
      const bubbles = [
        { cx: 0.3, cy: 0.35, phase: 0 },
        { cx: 0.62, cy: 0.45, phase: 1.2 },
        { cx: 0.45, cy: 0.72, phase: 2.4 },
        { cx: 0.78, cy: 0.68, phase: 3.6 },
      ];
      for (const bb of bubbles) {
        const pz = (f / lavaFrames) * Math.PI * 2 + bb.phase;
        const grow = 0.5 + 0.5 * Math.sin(pz);
        if (grow < 0.15) continue;
        const br = 1.2 + 2.6 * grow;
        const bx = bb.cx * T;
        const by = bb.cy * T;
        const bg = x.createRadialGradient(bx, by, 0, bx, by, br * 1.6);
        bg.addColorStop(0, 'rgba(255,250,200,0.95)');
        bg.addColorStop(0.5, 'rgba(255,180,60,0.9)');
        bg.addColorStop(1, 'rgba(255,100,0,0)');
        x.fillStyle = bg;
        x.beginPath();
        x.arc(bx, by, br, 0, Math.PI * 2);
        x.fill();
      }
      // warm rim so the tile feels hot, with no hard outline
      const rim = x.createRadialGradient(T / 2, T / 2, T * 0.35, T / 2, T / 2, T * 0.72);
      rim.addColorStop(0, 'rgba(0,0,0,0)');
      rim.addColorStop(1, 'rgba(255,100,0,0.18)');
      x.fillStyle = rim;
      x.fillRect(0, 0, T, T);
      this.sprites['lava' + f] = c;
    }
  }

  setGame(game) {
    this.game = game;
    this.camInitialized = false;
    if (game && game.state) {
      this.playerVisual.row = game.state.row;
      this.playerVisual.col = game.state.col;
      this.playerVisual.t = 1;
    }
  }

  notifyMove(fromRow, fromCol, toRow, toCol) {
    this.playerAnim = { start: performance.now() };
    if (this.reduced) {
      this.playerVisual.row = toRow;
      this.playerVisual.col = toCol;
      this.playerVisual.t = 1;
      return;
    }
    this.moveAnim = { fromRow, fromCol, toRow, toCol, start: performance.now(), dur: 90 };
    this.playerVisual.row = fromRow;
    this.playerVisual.col = fromCol;
    this.playerVisual.t = 0;
  }

  notifyGem(row, col, color, chainLen) {
    const T = this.T;
    this.gems.push({ row, col, color, chainLen, start: performance.now() });
    // particle
    if (!this.reduced && this.particles.length < this.maxParticles) {
      for (let i = 0; i < Math.min(8, 12 - this.particles.length) && this.particles.length < this.maxParticles; i++) {
        this.particles.push({
          x: col * T + T / 2,
          y: row * T + T / 2,
          vx: (Math.random() - 0.5) * 80,
          vy: (Math.random() - 0.5) * 80 - 40,
          life: 0.4,
          t: performance.now(),
          color: ['#E4572E', '#2E86DE', '#F5C518', '#2ECC71'][color],
        });
      }
    }
  }

  notifyShake() {
    this.shake = 8;
    this.shakeT = performance.now();
  }

  notifyScorePop(pts, row, col) {
    this.scorePops.push({ pts, row, col, start: performance.now() });
  }

  notifyRockFall(fromRow, toRow, col) {
    const now = performance.now();
    let start = now;
    const recent = this.rockFalls.filter((r) => now - r.start < 200);
    if (recent.length) {
      const lastStart = Math.max.apply(null, recent.map((r) => r.start));
      start = lastStart + 140;
    }
    const dist = Math.max(1, toRow - fromRow + 1);
    // Miner-column falls (from the ceiling) resolve after the same duration plus a small buffer.
    const dur = Math.max(650, dist * 90) + (fromRow < 0 ? 100 : 0);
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
      const desired = Math.max(64, (this.cssH - reserve) * 0.58);
      const target = Math.max(minerY - desired, -T * 1.5);
      this.camTarget = target;
      if (this.lastFrame === now) {
        // first frame: snap, no slide
      }
      const k = 1 - Math.exp(-dt * 12);
      if (!this.camInitialized) {
        this.camY = target;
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

  draw(now) {
    const ctx = this.ctx;
    const T = this.T;
    const W = this.cssW;
    const H = this.cssH;
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#2a1e16');
    bg.addColorStop(1, '#0e0906');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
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
    const firstRow = Math.ceil((camY + 130) / T);
    const lastRow = firstRow + Math.ceil((H - 130 - 150) / T);
    const lavaBase = Math.floor(now / 300) % 6;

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
          const lf = (lavaBase + (row * 3 + col * 2)) % 6;
          sprite = this.sprites['lava' + lf] || this.sprites.lava0;
        }
        else if (tile === 4) sprite = this.sprites.battery;
        else if (tile === 5 || tile === 6) sprite = this.sprites['gem' + (tile - 5)];
        else if (tile === 8) sprite = this.sprites.speedPick;
        else if (tile === 9) sprite = this.sprites.shield;
        else if (tile === 10) sprite = this.sprites.magnet;
        else if (tile === 11) sprite = this.sprites.doubler;
        else if (tile === 12) sprite = this.sprites.bomb;
        else if (tile === 13) sprite = this.sprites.geode;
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
        if (sprite) ctx.drawImage(sprite, x, y, T, T);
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
        if (tile === 3 && !(state.mined && state.mined.has(row * 7 + col))) {
          ctx.save();
          const cx = x + T / 2; const cy = y + T * 0.5;
          const g = ctx.createRadialGradient(cx, cy, T * 0.05, cx, cy, T * 0.7);
          g.addColorStop(0, 'rgba(255,220,120,0.9)');
          g.addColorStop(0.4, 'rgba(255,90,20,0.75)');
          g.addColorStop(1, 'rgba(160,30,0,0.9)');
          ctx.fillStyle = g;
          ctx.fillRect(x, y, T, T);
          ctx.strokeStyle = 'rgba(255,200,100,0.85)';
          ctx.lineWidth = Math.max(1.5, T * 0.05);
          ctx.beginPath();
          for (let xx = 0; xx <= T; xx += 4) {
            const yy = y + T * 0.35 + Math.sin((now + (x + xx) * 3) / 180) * (T * 0.08);
            if (xx === 0) ctx.moveTo(x + xx, yy); else ctx.lineTo(x + xx, yy);
          }
          ctx.stroke();
          // bubbles
          ctx.fillStyle = 'rgba(255,240,180,0.7)';
          for (let b = 0; b < 3; b++) {
            const bx = x + T * (0.25 + b * 0.25);
            const by = y + T * (0.6 + Math.sin((now + b * 90) / 200) * 0.12);
            ctx.beginPath(); ctx.arc(bx, by, Math.max(1, T * 0.04), 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }
        // Lava glow pulse (makes danger obvious)
        if (tile === T.LAVA && !(state.mined && state.mined.has(row * 7 + col)) && !(state.rubble && state.rubble.has(row * 7 + col))) {
          const pulse = 0.45 + 0.25 * Math.sin(now / 180 + col * 0.7 + row * 0.3);
          ctx.save();
          ctx.globalAlpha = pulse;
          const lg = ctx.createRadialGradient(x + T / 2, y + T / 2, T * 0.1, x + T / 2, y + T / 2, T * 0.95);
          lg.addColorStop(0, 'rgba(255,220,120,0.55)');
          lg.addColorStop(0.5, 'rgba(255,90,20,0.25)');
          lg.addColorStop(1, 'rgba(255,40,0,0)');
          ctx.fillStyle = lg;
          ctx.fillRect(x - T * 0.2, y - T * 0.2, T * 1.4, T * 1.4);
          ctx.restore();
        }
        // Rock damage cracks (2-4 hits total). More hits = more cracks/chips.
        const rh = (tile === T.ROCK && state.rockHits && state.rockHits.get(row * 7 + col)) || 0;
        if (tile === T.ROCK && rh > 0) {
          const hp = rockHpAt(state.seed, row, col);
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
          ctx.fillStyle = 'rgba(0,0,0,0.55)';
          const bw = (ctx.measureText ? ctx.measureText(badge).width : badge.length * 7) + 6;
          ctx.fillRect(x + T - bw - 3, y + T - Math.max(14, T * 0.32) - 2, bw, Math.max(14, T * 0.3));
          ctx.fillStyle = '#ffd86a';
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
        if (marked && crack) {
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
          const targetTile = T.GEM0 + game.state.chain.color;
          if (tile === targetTile) {
            const pulse = 0.5 + 0.5 * Math.sin(now / 180);
            ctx.strokeStyle = 'rgba(255,255,255,' + (0.55 + 0.35 * pulse) + ')';
            ctx.lineWidth = 3;
            ctx.strokeRect(x + 1.5, y + 1.5, T - 3, T - 3);
            ctx.strokeStyle = 'rgba(245,197,24,' + (0.6 + 0.4 * pulse) + ')';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x + 4, y + 4, T - 8, T - 8);
          }
        }
        // depth shading
        const shade = Math.min(0.32, Math.max(0, row) * 0.004);
        if (shade > 0) {
          ctx.fillStyle = 'rgba(0,0,0,' + shade + ')';
          ctx.fillRect(x, y, T, T);
        }
        // battery keeps its +20 badge; other tiles stay clean icons only
        const mined = state.mined && state.mined.has(row * 7 + col);
        if (!mined && tile === 4) {
          const badgeFont = Math.max(11, Math.floor(T / 3.5));
          ctx.font = 'bold ' + badgeFont + 'px system-ui';
          const badge = '+20';
          const bw = Math.ceil(badge.length * (badgeFont * 0.6)) + 4;
          const bh = badgeFont + 3;
          ctx.fillStyle = 'rgba(0,0,0,0.6)';
          ctx.fillRect(x + T - bw - 2, y + T - bh - 2, bw, bh);
          ctx.fillStyle = '#F5C518';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'bottom';
          ctx.fillText(badge, x + T - 4, y + T - 3);
        }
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
        let edgeColor = `rgba(245,197,24,${0.4 + 0.4 * pulse})`;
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
      ctx.fillStyle = '#F5C518';
      ctx.font = 'bold 16px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('+' + sp.pts, x, y);
      ctx.globalAlpha = 1;
    }

    // tutorial highlight for the tile to tap
    if (game && game.tutorial && !game.state.over) {
      const st = game.state;
      const dir = game.tutorialExpected;
      let tr = st.row, tc = st.col;
      if (dir === 0) tc--;
      else if (dir === 1) tc++;
      else if (dir === 2) tr++;
      if (tc >= 0 && tc < 7) {
        const x = tc * T;
        const y = tr * T - camY;
        const pulse = 0.5 + 0.5 * Math.sin(now / 150);
        ctx.strokeStyle = 'rgba(245,197,24,' + (0.8 + 0.2 * pulse) + ')';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 1, y + 1, T - 2, T - 2);
        ctx.strokeStyle = 'rgba(245,197,24,' + (0.25 + 0.25 * pulse) + ')';
        ctx.lineWidth = 6;
        ctx.strokeRect(x - 2, y - 2, T + 4, T + 4);
      }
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
        const badgeSize = Math.max(10, Math.floor(T * 0.42));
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
        ctx.fillStyle = '#F5C518';
        ctx.fillText(code.slice(0, 2), bx + 2, by + Math.floor(badgeSize * 0.7) + 1);
      }
    }

    // player (miner): cartoon miner with helmet lamp, pickaxe swing, idle bob
    const pr = this.playerVisual.row;
    const pc = this.playerVisual.col;
    const px = pc * T + T / 2;
    const py = pr * T + T / 2 - camY;
    const m = T * 0.44;
    const falling = !!(this.game && this.game.state && (this.game.state.caveIn || (this.game.state.pendingCaveIns && this.game.state.pendingCaveIns.length)));
    const digDur = (game && game.state && (game.state.speedPick || 0) > 0) ? 90 : 140;
    const digging = this.playerAnim && now - this.playerAnim.start < digDur;
    const digT = digging ? (now - this.playerAnim.start) / digDur : 0;
    const bob = falling ? 0 : Math.sin(now / 220) * (T * 0.035);
    const squash = digging ? 1 + Math.sin(digT * Math.PI) * 0.06 : 1;
    const bodyY = py + bob;
    // magnet pull curve
    if (game && game.state && (game.state.magnetMoves || 0) > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,220,80,0.8)';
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
    if (game && game.state && (game.state.shield || 0) > 0) {
      ctx.strokeStyle = 'rgba(120,220,255,0.9)';
      ctx.lineWidth = Math.max(2, T * 0.06);
      ctx.beginPath();
      if (ctx.ellipse) ctx.ellipse(px, bodyY, m * 0.95, m * 0.95, 0, 0, Math.PI * 2);
      else ctx.arc(px, bodyY, m * 0.95, 0, Math.PI * 2);
      ctx.stroke();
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
    ctx.fillStyle = '#314f86';
    br(-m*0.42, m*0.18, m*0.3, m*0.38, 3);
    br(m*0.12, m*0.18, m*0.3, m*0.38, 3);
    // body / overalls
    const bodyGrad = ctx.createLinearGradient(-m*0.55, -m*0.15, m*0.55, m*0.55);
    bodyGrad.addColorStop(0, '#4a74b8'); bodyGrad.addColorStop(1, '#24457a');
    ctx.fillStyle = bodyGrad;
    br(-m*0.56, -m*0.05, m*1.12, m*0.72, 7);
    ctx.strokeStyle = '#162a4a'; ctx.lineWidth = 1.6; ctx.stroke();
    // straps
    ctx.fillStyle = '#3b649f';
    br(-m*0.34, -m*0.12, m*0.16, m*0.34, 2);
    br(m*0.18, -m*0.12, m*0.16, m*0.34, 2);
    // belt
    ctx.fillStyle = '#7a4a22';
    br(-m*0.56, m*0.38, m*1.12, m*0.14, 2);
    ctx.fillStyle = '#F5C518';
    br(-m*0.1, m*0.36, m*0.2, m*0.18, 2);
    // arms
    const armSwing = digging ? Math.sin(digT * Math.PI) * (m * 0.35) : 0;
    ctx.fillStyle = '#3d67a8';
    ctx.save(); ctx.translate(-m*0.62, m*0.05); ctx.rotate(falling ? -0.9 : 0.15);
    br(-m*0.1, 0, m*0.22, m*0.46, 4); ctx.restore();
    ctx.save(); ctx.translate(m*0.62, m*0.05 - armSwing*0.3); ctx.rotate(falling ? 0.9 : -0.15 - armSwing*0.02);
    br(-m*0.12, -armSwing*0.2, m*0.22, m*0.46 + armSwing*0.3, 4); ctx.restore();
    // hands
    ctx.fillStyle = '#f2d6b3';
    ctx.beginPath(); ctx.arc(-m*0.7, m*0.5 + (falling?-m*0.2:0), m*0.12, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(m*0.7, m*0.5 - armSwing*0.5 + (falling?-m*0.2:0), m*0.12, 0, Math.PI*2); ctx.fill();
    // head
    ctx.fillStyle = '#f2d6b3';
    ctx.beginPath(); ctx.arc(0, -m*0.44, m*0.42, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = '#8a5a3a'; ctx.lineWidth = 1.2; ctx.stroke();
    // eyes
    ctx.fillStyle = '#1a120e';
    ctx.beginPath(); ctx.arc(-m*0.15, -m*0.48, m*0.075, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(m*0.15, -m*0.48, m*0.075, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-m*0.12, -m*0.51, m*0.025, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(m*0.18, -m*0.51, m*0.025, 0, Math.PI*2); ctx.fill();
    // smile
    ctx.strokeStyle = '#5a2e1a'; ctx.lineWidth = 1.4; ctx.lineCap='round';
    ctx.beginPath(); ctx.arc(0, -m*0.36, m*0.16, 0.15*Math.PI, 0.85*Math.PI); ctx.stroke();
    // cheeks
    ctx.fillStyle = 'rgba(235,120,120,0.28)';
    ctx.beginPath(); ctx.arc(-m*0.28, -m*0.38, m*0.09, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(m*0.28, -m*0.38, m*0.09, 0, Math.PI*2); ctx.fill();
    // helmet
    const hg = ctx.createLinearGradient(-m*0.4, -m*0.95, m*0.4, -m*0.5);
    hg.addColorStop(0,'#ffe06a'); hg.addColorStop(1,'#e0a800');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(0, -m*0.74, m*0.46, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f5c518';
    br(-m*0.54, -m*0.76, m*1.08, m*0.16, 4);
    ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, -m*0.74, m*0.46, Math.PI, 0); ctx.stroke();
    // lamp
    ctx.shadowColor = 'rgba(255,247,214,0.95)'; ctx.shadowBlur = T * 0.5;
    ctx.fillStyle = '#fff9d6'; ctx.beginPath(); ctx.arc(0, -m*0.9, m*0.13, 0, Math.PI*2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffde5c'; ctx.beginPath(); ctx.arc(0, -m*0.9, m*0.08, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 1; ctx.stroke();
    // pickaxe - positioned below head to avoid face overlap
    const pickAngle = digging ? -1.0 + digT * 1.7 : -0.45;
    ctx.save();
    ctx.translate(m*0.58, m*0.18 - armSwing*0.2);  // shifted down 0.13T to clear the head
    ctx.rotate(pickAngle);
    ctx.strokeStyle = '#7a5630'; ctx.lineWidth = 3; ctx.lineCap='round';
    ctx.beginPath(); ctx.moveTo(0, m*0.15); ctx.lineTo(m*0.05, -m*0.66); ctx.stroke();
    ctx.fillStyle = '#d8d8d8';
    ctx.beginPath();
    ctx.moveTo(-m*0.28, -m*0.72); ctx.lineTo(m*0.34, -m*0.72); ctx.lineTo(m*0.42, -m*0.56); ctx.lineTo(m*0.06, -m*0.44);
    ctx.lineTo(-m*0.06, -m*0.44); ctx.lineTo(-m*0.38, -m*0.56); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#666'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
    ctx.restore();

    // low-energy pulse indicator handled by DOM; nothing here.

    // Compact surface edge: dark rock ceiling with wooden mine entrance beam + lamp.
    // Scrolls away as the miner digs down.
    if (camY < T * 2.5) {
      const surfY = -camY; // world row 0 top
      const edgeH = Math.max(0, Math.min(surfY, T * 1.1));
      if (edgeH > 0) {
        // dark rock ceiling
        const rock = ctx.createLinearGradient(0, 0, 0, edgeH);
        rock.addColorStop(0, '#1a1410');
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
      // ease-in: slow start, faster at the end
      const e = p * p;
      const fromY = rf.fromRow < 0 ? bottomY2 : (rf.fromRow * T + T / 2 - camY);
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

    // Rising lava threat: glowing level at the bottom of the mine.
    const lavaH = Math.max(18, H * 0.12);
    const lavaG = ctx.createLinearGradient(0, H - lavaH, 0, H);
    lavaG.addColorStop(0, 'rgba(255,90,20,0)');
    lavaG.addColorStop(0.4, 'rgba(255,70,10,0.18)');
    lavaG.addColorStop(1, 'rgba(200,40,0,0.45)');
    ctx.fillStyle = lavaG;
    ctx.fillRect(0, H - lavaH, W, lavaH);
    // flicker line
    ctx.strokeStyle = 'rgba(255,180,80,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 6) {
      const y = H - lavaH + Math.sin((now + x * 7) / 220) * 3;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.restore();
  }
}
