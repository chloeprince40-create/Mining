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
    if (this.T < 28) this.T = 28;
    this.cssW = this.T * 7;
    this.cssH = h - 30;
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
    // gems: faceted jewels with cut lines and sparkle
    const gemColors = ['#E4572E', '#2E86DE'];
    const shapes = ['star', 'circ'];
    for (let i = 0; i < 2; i++) {
      const c = off(T, T);
      const x = c.getContext('2d');
      const m = T * 0.18, s = T * 0.64;
      // base shape
      x.fillStyle = gemColors[i];
      x.strokeStyle = 'rgba(255,255,255,0.9)';
      x.lineWidth = 1.5;
      if (shapes[i] === 'star') {
        // 5-point star with shine
        const cx = T / 2, cy = T / 2, outer = s / 2, inner = s / 4;
        x.beginPath();
        for (let k = 0; k < 10; k++) {
          const r = k % 2 === 0 ? outer : inner;
          const a = (Math.PI / 5) * k - Math.PI / 2;
          const px = cx + r * Math.cos(a);
          const py = cy + r * Math.sin(a);
          if (k === 0) x.moveTo(px, py); else x.lineTo(px, py);
        }
        x.closePath();
        x.fill();
        x.stroke();
        // shine
        x.fillStyle = 'rgba(255,255,255,0.7)';
        x.beginPath();
        x.arc(cx - outer * 0.25, cy - outer * 0.25, 2, 0, Math.PI * 2);
        x.fill();
      } else if (shapes[i] === 'circ') {
        x.beginPath();
        x.arc(T / 2, T / 2, s / 2, 0, Math.PI * 2);
        x.fill();
        x.stroke();
      } else if (shapes[i] === 'sq') {
        x.fillRect(m, m, s, s);
        x.strokeRect(m, m, s, s);
      } else {
        x.beginPath();
        x.moveTo(T / 2, m);
        x.lineTo(T - m, T / 2);
        x.lineTo(T / 2, T - m);
        x.lineTo(m, T / 2);
        x.closePath();
        x.fill();
        x.stroke();
      }
      // cut lines
      x.strokeStyle = 'rgba(255,255,255,0.45)';
      x.lineWidth = 1;
      x.beginPath();
      x.moveTo(T / 2, m);
      x.lineTo(T / 2, T - m);
      x.stroke();
      x.beginPath();
      x.moveTo(m, T / 2);
      x.lineTo(T - m, T / 2);
      x.stroke();
      // sparkle
      x.fillStyle = 'rgba(255,255,255,0.85)';
      x.beginPath();
      x.arc(T * 0.38, T * 0.32, 1.5, 0, Math.PI * 2);
      x.fill();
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
    // lava: dark cracked crust, bright molten cracks and bubbles (unmistakable)
    for (let f = 0; f < 2; f++) {
      const c = off(T, T);
      const x = c.getContext('2d');
      // dark crust base
      x.fillStyle = '#120504';
      x.fillRect(0, 0, T, T);
      // crust plates (flat dark areas)
      x.fillStyle = '#1f0a06';
      for (let i = 0; i < 5; i++) {
        const px = (i * 9 + f * 4) % (T - 8);
        const py = (i * 13 + f * 6) % (T - 8);
        x.fillRect(px, py, 6, 5);
      }
      // bright molten cracks (lines)
      x.strokeStyle = f ? '#ff9f1c' : '#ff6b35';
      x.lineWidth = 2;
      x.beginPath();
      x.moveTo(2, T * 0.2);
      x.lineTo(T * 0.45, T * 0.45);
      x.lineTo(T * 0.3, T - 2);
      x.stroke();
      x.beginPath();
      x.moveTo(T - 2, T * 0.15);
      x.lineTo(T * 0.6, T * 0.5);
      x.lineTo(T - 3, T - 3);
      x.stroke();
      x.beginPath();
      x.moveTo(T * 0.15, T / 2);
      x.lineTo(T * 0.5, T * 0.55);
      x.lineTo(T * 0.85, T * 0.45);
      x.stroke();
      // warm bloom
      const bloom = x.createRadialGradient(T / 2, T / 2, 2, T / 2, T / 2, T * 0.7);
      bloom.addColorStop(0, f ? 'rgba(255,160,40,0.35)' : 'rgba(255,100,30,0.35)');
      bloom.addColorStop(1, 'rgba(230,57,70,0)');
      x.fillStyle = bloom;
      x.fillRect(0, 0, T, T);
      // molten bubbles
      x.fillStyle = f ? '#ffd166' : '#ff8c42';
      for (let i = 0; i < 4; i++) {
        const bx = (i * 11 + f * 5) % (T - 6) + 3;
        const by = (i * 7 + f * 4) % (T - 6) + 3;
        x.beginPath();
        x.arc(bx, by, 2.5, 0, Math.PI * 2);
        x.fill();
      }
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
      const desired = Math.max(64, this.cssH * 0.58);
      const target = minerY - desired;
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
    // cave texture in the empty space above the shaft top
    if (camY < 0) {
      const topH = Math.min(H, -camY);
      // base rock
      const g = ctx.createLinearGradient(0, 0, 0, topH);
      g.addColorStop(0, '#1a120e');
      g.addColorStop(1, '#2b1d14');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, topH);
      // layered strata
      for (let y = 0; y < topH; y += Math.max(6, T / 5)) {
        ctx.strokeStyle = 'rgba(90,70,50,0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y + (y % 7));
        ctx.lineTo(W, y + (y % 7));
        ctx.stroke();
      }
      // stone blocks
      ctx.fillStyle = 'rgba(80,55,40,0.55)';
      for (let i = 0; i < 24; i++) {
        const x = (i * 41) % (W - 12);
        const y = (i * 29) % (topH - 8);
        const bw = 8 + (i % 4) * 4;
        const bh = 6 + (i % 3) * 3;
        ctx.fillRect(x, y, bw, bh);
        ctx.strokeStyle = 'rgba(40,25,18,0.6)';
        ctx.strokeRect(x, y, bw, bh);
      }
      // stalactites hanging from the ceiling
      ctx.fillStyle = 'rgba(60,40,30,0.85)';
      for (let i = 0; i < 8; i++) {
        const x = (i * 67 + 13) % (W - 6);
        const len = 6 + (i % 4) * 4;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 3, len);
        ctx.lineTo(x + 6, 0);
        ctx.closePath();
        ctx.fill();
      }
      // rubble at the bottom edge
      ctx.fillStyle = 'rgba(90,60,40,0.7)';
      for (let i = 0; i < 16; i++) {
        const x = (i * 23) % W;
        const y = topH - 2 - (i % 3);
        ctx.fillRect(x, y, 3, 2);
      }
      if (topH > 14 && game && game.state) {
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.font = 'bold ' + Math.max(10, Math.floor(T * 0.35)) + 'px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText((game.state.depth * CONFIG.metersPerRow) + ' m', W / 2, Math.max(12, topH / 2 + 4));
      }
    }
    const firstRow = Math.ceil((camY + 130) / T);
    const lastRow = firstRow + Math.ceil(H / T) + 2;
    const lavaFrame = Math.floor(now / 400) % 2;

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
        else if (tile === 3) sprite = this.sprites['lava' + lavaFrame];
        else if (tile === 4) sprite = this.sprites.battery;
        else if (tile === 5 || tile === 6) sprite = this.sprites['gem' + (tile - 5)];
        else if (tile === 8) sprite = this.sprites.speedPick;
        else if (tile === 9) sprite = this.sprites.shield;
        else if (tile === 10) sprite = this.sprites.magnet;
        else if (tile === 11) sprite = this.sprites.doubler;
        else if (tile === 12) sprite = this.sprites.bomb;
        // rubble from a cave-in fall stays as rock until dug
        if (state.rubble && state.rubble.has(row * 7 + col)) {
          sprite = this.sprites.rubble;
        } else if (state.mined && state.mined.has(row * 7 + col)) {
          sprite = this.sprites.empty;
        }
        if (!sprite) sprite = this.sprites.empty;
        if (sprite) ctx.drawImage(sprite, x, y, T, T);
        // Half-broken rock: show a clear crack so the first hit reads as progress.
        if (tile === 2 && state.rockHits && state.rockHits.get(row * 7 + col)) {
          ctx.save();
          ctx.strokeStyle = 'rgba(15,15,15,0.9)';
          ctx.lineWidth = Math.max(2, T * 0.06);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x + T * 0.38, y + T * 0.14);
          ctx.lineTo(x + T * 0.56, y + T * 0.46);
          ctx.lineTo(x + T * 0.4, y + T * 0.86);
          ctx.moveTo(x + T * 0.56, y + T * 0.46);
          ctx.lineTo(x + T * 0.82, y + T * 0.62);
          ctx.stroke();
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

    // player (miner): clean premium miner, idle bob, dig swing, fall pose
    const pr = this.playerVisual.row;
    const pc = this.playerVisual.col;
    const px = pc * T + T / 2;
    const py = pr * T + T / 2 - camY;
    const m = T * 0.42;
    // state
    const falling = !!(this.game && this.game.state && (this.game.state.caveIn || (this.game.state.pendingCaveIns && this.game.state.pendingCaveIns.length)));
    const digging = this.playerAnim && now - this.playerAnim.start < 140;
    const digT = digging ? (now - this.playerAnim.start) / 140 : 0;
    const bob = falling ? 0 : Math.sin(now / 220) * (T * 0.04);
    const bodyY = py + bob;
    // soft glow
    ctx.shadowColor = 'rgba(245,197,24,0.7)';
    ctx.shadowBlur = T * 0.7;
    ctx.fillStyle = 'rgba(245,197,24,0.16)';
    ctx.beginPath();
    ctx.arc(px, bodyY, T * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    // boots
    ctx.fillStyle = '#0e0a06';
    ctx.fillRect(px - m * 0.5, bodyY + m * 0.55, m * 0.4, m * 0.22);
    ctx.fillRect(px + m * 0.1, bodyY + m * 0.55, m * 0.4, m * 0.22);
    // body (rounded, denim)
    const bodyGrad = ctx.createLinearGradient(px - m * 0.5, bodyY - m * 0.1, px + m * 0.5, bodyY + m * 0.6);
    bodyGrad.addColorStop(0, '#3a5f95');
    bodyGrad.addColorStop(1, '#1f3a66');
    ctx.fillStyle = bodyGrad;
    if (ctx.roundRect) ctx.roundRect(px - m * 0.5, bodyY - m * 0.1, m * 1.0, m * 0.7, 6);
    else ctx.rect(px - m * 0.5, bodyY - m * 0.1, m * 1.0, m * 0.7);
    ctx.fill();
    ctx.strokeStyle = '#12243f';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // belt
    ctx.fillStyle = '#6b4a2a';
    ctx.fillRect(px - m * 0.5, bodyY + m * 0.45, m * 1.0, m * 0.12);
    ctx.fillStyle = '#F5C518';
    ctx.fillRect(px - m * 0.08, bodyY + m * 0.47, m * 0.16, m * 0.08);
    // arms
    const armSwing = digging ? Math.sin(digT * Math.PI) * (m * 0.35) : 0;
    const leftArmX = px - m * 0.72;
    const rightArmX = px + m * 0.5;
    ctx.fillStyle = '#3a5f95';
    ctx.fillRect(leftArmX, bodyY, m * 0.22, m * 0.42);
    ctx.fillRect(rightArmX, bodyY - armSwing, m * 0.22, m * 0.42 + armSwing);
    // hands
    ctx.fillStyle = '#f2d6b3';
    ctx.beginPath();
    ctx.arc(leftArmX + m * 0.11, bodyY + m * 0.44, m * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(rightArmX + m * 0.11, bodyY + m * 0.44 - armSwing, m * 0.11, 0, Math.PI * 2);
    ctx.fill();
    // head (round, slightly larger)
    ctx.fillStyle = '#f2d6b3';
    ctx.beginPath();
    ctx.arc(px, bodyY - m * 0.42, m * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1a120e';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // eyes
    ctx.fillStyle = '#1a120e';
    ctx.beginPath();
    ctx.arc(px - m * 0.15, bodyY - m * 0.46, m * 0.07, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px + m * 0.15, bodyY - m * 0.46, m * 0.07, 0, Math.PI * 2);
    ctx.fill();
    // mouth (smile)
    ctx.strokeStyle = '#1a120e';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(px, bodyY - m * 0.34, m * 0.16, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    // cheeks (subtle blush)
    ctx.fillStyle = 'rgba(230,120,120,0.25)';
    ctx.beginPath();
    ctx.arc(px - m * 0.28, bodyY - m * 0.38, m * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px + m * 0.28, bodyY - m * 0.38, m * 0.09, 0, Math.PI * 2);
    ctx.fill();
    // hard hat (dome + brim)
    ctx.fillStyle = '#F5C518';
    ctx.beginPath();
    ctx.arc(px, bodyY - m * 0.78, m * 0.44, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(px - m * 0.46, bodyY - m * 0.78, m * 0.92, m * 0.12);
    ctx.strokeStyle = '#1a120e';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // headlamp
    ctx.shadowColor = 'rgba(255,247,214,0.95)';
    ctx.shadowBlur = T * 0.6;
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath();
    ctx.arc(px, bodyY - m * 0.9, m * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#F5C518';
    ctx.beginPath();
    ctx.arc(px, bodyY - m * 0.9, m * 0.06, 0, Math.PI * 2);
    ctx.fill();
    // pickaxe (swings when digging)
    const pickAngle = digging ? -0.9 + digT * 1.6 : -0.5;
    ctx.save();
    ctx.translate(px + m * 0.55, bodyY + m * 0.05);
    ctx.rotate(pickAngle);
    ctx.strokeStyle = '#8a6a3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(m * 0.5, -m * 0.5);
    ctx.stroke();
    ctx.fillStyle = '#c8c8c8';
    ctx.beginPath();
    ctx.moveTo(m * 0.45, -m * 0.55);
    ctx.lineTo(m * 0.7, -m * 0.4);
    ctx.lineTo(m * 0.5, -m * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1a120e';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    // fall pose: arms up
    if (falling) {
      ctx.strokeStyle = '#3a5f95';
      ctx.lineWidth = m * 0.22;
      ctx.beginPath();
      ctx.moveTo(px - m * 0.3, bodyY);
      ctx.lineTo(px - m * 0.6, bodyY - m * 0.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px + m * 0.3, bodyY);
      ctx.lineTo(px + m * 0.6, bodyY - m * 0.5);
      ctx.stroke();
    }


    // low-energy pulse indicator handled by DOM; nothing here.

    // cave roof: dark rock ceiling pinned under the top bar, visible at every depth
    const bandH2 = T * 1.1;
    let roofTop2 = 8;
    try {
      const cRect = this.canvas.getBoundingClientRect();
      const safeTop = (window.safeAreaInsets && window.safeAreaInsets.top) || 0;
      roofTop2 = Math.max(8, safeTop + 4);
    } catch {}
    const topY2 = roofTop2;
    const bottomY2 = roofTop2 + bandH2;
    // dark rock base
    ctx.fillStyle = '#2a1e16';
    ctx.fillRect(0, topY2, W, bandH2 + T * 0.8);
    // texture
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let i = 0; i < 50; i++) {
      const px = (i * 37 + 11) % W;
      const py = topY2 + (i * 23 + 7) % (bandH2 + T * 0.5);
      ctx.fillRect(px, py, 2, 2);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 25; i++) {
      const px = (i * 53 + 19) % W;
      const py = topY2 + (i * 29 + 5) % (bandH2 + T * 0.5);
      ctx.fillRect(px, py, 2, 1);
    }
    // jagged rock edge
    ctx.fillStyle = '#2a1e16';
    ctx.beginPath();
    ctx.moveTo(0, topY2);
    ctx.lineTo(W, topY2);
    ctx.lineTo(W, bottomY2);
    for (let i = 7; i >= 0; i--) {
      const x = i * T;
      const jag = (0.35 + 0.45 * Math.abs(Math.sin(i * 1.7 + 1.3))) * 0.45 * T;
      ctx.lineTo(x, bottomY2 + jag);
    }
    ctx.lineTo(0, bottomY2);
    ctx.closePath();
    ctx.fill();
    // edge highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, bottomY2);
    for (let i = 0; i <= 7; i++) {
      const x = i * T;
      const jag = (0.35 + 0.45 * Math.abs(Math.sin(i * 1.7 + 1.3))) * 0.45 * T;
      ctx.lineTo(x, bottomY2 + jag);
    }
    ctx.stroke();
    // cracks
    const crackW = Math.min(4, 1 + (state.depth || 0) * 0.12);
    ctx.strokeStyle = 'rgba(10,8,6,0.9)';
    ctx.lineWidth = crackW + 1;
    for (let i = 0; i < 2; i++) {
      const x = (2 + i * 3) * T;
      ctx.beginPath();
      ctx.moveTo(x, topY2);
      ctx.lineTo(x + (i % 2 ? 10 : -10), bottomY2 + 8);
      ctx.stroke();
    }
    // faint crack glow
    ctx.strokeStyle = 'rgba(245,197,24,0.12)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 2; i++) {
      const x = (2 + i * 3) * T;
      ctx.beginPath();
      ctx.moveTo(x, topY2);
      ctx.lineTo(x + (i % 2 ? 10 : -10), bottomY2 + 8);
      ctx.stroke();
    }

    // light from the roof
    const light = ctx.createLinearGradient(0, topY2 + bandH2, 0, topY2 + bandH2 + T * 4);
    light.addColorStop(0, 'rgba(255,247,214,0.07)');
    light.addColorStop(1, 'rgba(255,247,214,0)');
    ctx.fillStyle = light;
    ctx.fillRect(0, topY2 + bandH2, W, T * 4);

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


    ctx.restore();
  }
}
