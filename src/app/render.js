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
    this.T = Math.floor(Math.min(w, 480) / 7);
    if (this.T < 20) this.T = 20;
    this.cssW = this.T * 7;
    this.cssH = h;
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
    const fill = (c, color) => {
      const x = c.getContext('2d');
      x.fillStyle = color;
      x.fillRect(0, 0, c.width, c.height);
    };
    // dirt variants
    for (let v = 0; v < 4; v++) {
      const c = off(T, T);
      const x = c.getContext('2d');
      x.fillStyle = ['#7a5538', '#855e40', '#704e32', '#8f6848'][v];
      if (x.roundRect) { x.beginPath(); x.roundRect(1, 1, T - 2, T - 2, 4); x.fill(); }
      else x.fillRect(0, 0, T, T);
      // specks
      for (let i = 0; i < 6; i++) {
        const px = (v * 7 + i * 13) % (T - 4) + 2;
        const py = (v * 11 + i * 17) % (T - 4) + 2;
        x.fillStyle = i % 2 ? '#3a2818' : '#a07a58';
        x.fillRect(px, py, 2, 2);
      }
      this.sprites['dirt' + v] = c;
    }
    // rock
    for (let v = 0; v < 2; v++) {
      const c = off(T, T);
      const x = c.getContext('2d');
      x.fillStyle = v ? '#6a6a6a' : '#5e5e5e';
      if (x.roundRect) { x.beginPath(); x.roundRect(1, 1, T - 2, T - 2, 4); x.fill(); }
      else x.fillRect(0, 0, T, T);
      x.strokeStyle = '#333';
      x.lineWidth = 1;
      x.beginPath();
      x.moveTo(2, 2);
      x.lineTo(T - 3, T / 2);
      x.lineTo(4, T - 2);
      x.stroke();
      this.sprites['rock' + v] = c;
    }
    // gems as shapes with white outline
    const gemColors = ['#E4572E', '#2E86DE', '#F5C518', '#2ECC71'];
    const shapes = ['tri', 'circ', 'sq', 'dia'];
    for (let i = 0; i < 4; i++) {
      const c = off(T, T);
      const x = c.getContext('2d');
      x.fillStyle = gemColors[i];
      x.strokeStyle = 'rgba(255,255,255,0.9)';
      x.lineWidth = 1.5;
      const m = T * 0.2,
        s = T * 0.6;
      if (shapes[i] === 'tri') {
        x.beginPath();
        x.moveTo(T / 2, m);
        x.lineTo(T - m, T - m);
        x.lineTo(m, T - m);
        x.closePath();
        x.fill();
        x.stroke();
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
      // facet highlight
      x.fillStyle = 'rgba(255,255,255,0.35)';
      x.beginPath();
      x.arc(T * 0.4, T * 0.35, T * 0.12, 0, Math.PI * 2);
      x.fill();
      this.sprites['gem' + i] = c;
    }
    // battery
    {
      const c = off(T, T);
      const x = c.getContext('2d');
      x.fillStyle = '#2ECC71';
      x.fillRect(T * 0.2, T * 0.3, T * 0.6, T * 0.4);
      x.fillStyle = '#fff';
      x.fillRect(T * 0.45, T * 0.2, T * 0.1, T * 0.15);
      this.sprites.battery = c;
    }
    // lava 2 frames
    for (let f = 0; f < 2; f++) {
      const c = off(T, T);
      const x = c.getContext('2d');
      x.fillStyle = f ? '#ff6b35' : '#e63946';
      x.fillRect(0, 0, T, T);
      x.fillStyle = f ? '#ff9f1c' : '#ff4d6d';
      for (let i = 0; i < 3; i++) {
        const px = (i * 9 + f * 4) % (T - 4);
        const py = (i * 7 + f * 3) % (T - 4);
        x.fillRect(px, py, 3, 3);
      }
      this.sprites['lava' + f] = c;
    }
    // empty/tunnel
    {
      const c = off(T, T);
      const x = c.getContext('2d');
      x.fillStyle = '#2a1e16';
      x.fillRect(0, 0, T, T);
      this.sprites.empty = c;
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
      const desired = Math.max(64, this.cssH * 0.3);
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
    const firstRow = Math.floor(camY / T) - 1;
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
        else if (tile === 1) sprite = this.sprites['dirt' + ((row * 7 + col) % 4)];
        else if (tile === 2) sprite = this.sprites['rock' + ((row + col) % 2)];
        else if (tile === 3) sprite = this.sprites['lava' + lavaFrame];
        else if (tile === 4) sprite = this.sprites.battery;
        else if (tile >= 5 && tile <= 8) sprite = this.sprites['gem' + (tile - 5)];
        // mined cells are excavated: show empty tunnel, no gem stays
        if (state.mined && state.mined.has(row * 7 + col)) {
          sprite = this.sprites.empty;
        }
        ctx.drawImage(sprite, x, y, T, T);
        // depth shading
        const shade = Math.min(0.32, Math.max(0, row) * 0.004);
        if (shade > 0) {
          ctx.fillStyle = 'rgba(0,0,0,' + shade + ')';
          ctx.fillRect(x, y, T, T);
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
      const ty = 36; // chain bar area approx
      const x = sx + (tx - sx) * e;
      const y = sy + (ty - sy) * e;
      const spr = this.sprites['gem' + g.color];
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
      ctx.strokeStyle = `rgba(245,197,24,${0.4 + 0.4 * pulse})`;
      ctx.lineWidth = 2;
      for (const { nr, nc } of neighbors) {
        const x = nc * T;
        const y = nr * T - camY;
        ctx.strokeRect(x + 1, y + 1, T - 2, T - 2);
        // cost badge
        const tile = state.mined.has(nr * 7 + nc) ? 0 : state.tileAt(state.seed, nr, nc);
        let cost = 1;
        if (tile === 2) cost = 3;
        else if (tile === 3) cost = 5;
        else if (tile === 4) cost = 1;
        const isDanger = tile === 2 || tile === 3;
        ctx.fillStyle = isDanger ? 'rgba(230,57,70,0.85)' : 'rgba(0,0,0,0.55)';
        ctx.fillRect(x + T - 14, y + 2, 12, 12);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 9px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(String(cost), x + T - 8, y + 11);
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

    // player (miner) with strong silhouette + lamp glow
    const pr = this.playerVisual.row;
    const pc = this.playerVisual.col;
    const px = pc * T + T / 2;
    const py = pr * T + T / 2 - camY;
    // glow
    ctx.shadowColor = 'rgba(245,197,24,0.6)';
    ctx.shadowBlur = T * 0.6;
    // body (bright silhouette)
    ctx.fillStyle = '#ff8a3d';
    ctx.beginPath();
    ctx.arc(px, py + T * 0.05, T * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#1a120e';
    ctx.lineWidth = 2;
    ctx.stroke();
    // helmet
    ctx.fillStyle = '#f5c518';
    ctx.beginPath();
    ctx.arc(px, py - T * 0.18, T * 0.24, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = '#1a120e';
    ctx.lineWidth = 2;
    ctx.stroke();
    // lamp glow
    ctx.shadowColor = 'rgba(255,247,214,0.9)';
    ctx.shadowBlur = T * 0.5;
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath();
    ctx.arc(px, py - T * 0.22, T * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#f5c518';
    ctx.beginPath();
    ctx.arc(px, py - T * 0.22, T * 0.05, 0, Math.PI * 2);
    ctx.fill();

    // vignette
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    // low-energy pulse indicator handled by DOM; nothing here.

    ctx.restore();
  }
}
