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
    this.cssH = h - 34;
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
      rr(x, 3, 1, 1, T - 2, T - 2);
      x.fillStyle = '#5a3f2a';
      x.fill();
      // subtle texture (a few tiny specks, same tone)
      for (let i = 0; i < 6; i++) {
        const px = (i * 13 + 3) % (T - 6) + 3;
        const py = (i * 17 + 5) % (T - 6) + 3;
        x.fillStyle = i % 2 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.06)';
        x.fillRect(px, py, 2, 2);
      }
      // clear tile border
      rr(x, 3, 1, 1, T - 2, T - 2);
      x.strokeStyle = 'rgba(0,0,0,0.55)';
      x.lineWidth = 1;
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
      x.strokeStyle = 'rgba(0,0,0,0.55)';
      x.lineWidth = 1;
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
    // gems: faceted jewels with cut lines and sparkle
    const gemColors = ['#E4572E', '#2E86DE', '#F5C518', '#2ECC71'];
    const shapes = ['tri', 'circ', 'sq', 'dia'];
    for (let i = 0; i < 4; i++) {
      const c = off(T, T);
      const x = c.getContext('2d');
      const m = T * 0.18, s = T * 0.64;
      // base shape
      x.fillStyle = gemColors[i];
      x.strokeStyle = 'rgba(255,255,255,0.9)';
      x.lineWidth = 1.5;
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
        // crack overlay for cave-in warning: rock breaking, dust and pebbles
        const crack = (state.cracks || []).find((c) => c.row === row && c.col === col);
        if (crack) {
          const age = (state.moves ? state.moves.length : 0) - (crack.move || 0);
          const ratio = Math.max(0, Math.min(1, age / (crack.k || 1)));
          const w = 1 + 2 * ratio;
          ctx.strokeStyle = 'rgba(230,57,70,' + (0.55 + 0.4 * ratio) + ')';
          ctx.lineWidth = w;
          // main crack branches
          ctx.beginPath();
          ctx.moveTo(x + 2, y + 3);
          ctx.lineTo(x + T * 0.32, y + T * 0.42);
          ctx.lineTo(x + T * 0.22, y + T - 3);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x + T - 3, y + 4);
          ctx.lineTo(x + T * 0.62, y + T * 0.38);
          ctx.lineTo(x + T - 4, y + T - 2);
          ctx.stroke();
          // extra branch as it gets closer
          if (ratio > 0.35) {
            ctx.beginPath();
            ctx.moveTo(x + T * 0.5, y + 2);
            ctx.lineTo(x + T * 0.48, y + T * 0.55);
            ctx.lineTo(x + T * 0.52, y + T - 2);
            ctx.stroke();
          }
          if (ratio > 0.65) {
            ctx.beginPath();
            ctx.moveTo(x + 4, y + T * 0.55);
            ctx.lineTo(x + T - 4, y + T * 0.5);
            ctx.stroke();
          }
          // falling dust and pebbles
          ctx.fillStyle = 'rgba(210,205,195,' + (0.35 + 0.55 * ratio) + ')';
          for (let i = 0; i < 6; i++) {
            const px = x + 3 + ((i * 7 + 2) % (T - 6));
            const py = y + 4 + ((i * 5 + 1) % (T - 6));
            ctx.fillRect(px, py, 2, 2);
          }
          // thin dust line at the bottom
          ctx.fillStyle = 'rgba(210,205,195,' + (0.25 + 0.5 * ratio) + ')';
          ctx.fillRect(x, y + T - 3, T, 2);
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

    // player (miner) real character with warm glow
    const pr = this.playerVisual.row;
    const pc = this.playerVisual.col;
    const px = pc * T + T / 2;
    const py = pr * T + T / 2 - camY;
    // warm glow
    ctx.shadowColor = 'rgba(245,197,24,0.85)';
    ctx.shadowBlur = T * 1.0;
    ctx.fillStyle = 'rgba(245,197,24,0.25)';
    ctx.beginPath();
    ctx.arc(px, py, T * 0.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    // jacket body
    ctx.fillStyle = '#E4572E';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(px - T * 0.26, py - T * 0.06, T * 0.52, T * 0.42, 4) : ctx.rect(px - T * 0.26, py - T * 0.06, T * 0.52, T * 0.42);
    ctx.fill();
    ctx.strokeStyle = '#1a120e';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // arms
    ctx.fillStyle = '#E4572E';
    ctx.fillRect(px - T * 0.34, py, T * 0.12, T * 0.24);
    ctx.fillRect(px + T * 0.22, py, T * 0.12, T * 0.24);
    // face
    ctx.fillStyle = '#f2d6b3';
    ctx.beginPath();
    ctx.arc(px, py - T * 0.2, T * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1a120e';
    ctx.lineWidth = 1;
    ctx.stroke();
    // beard
    ctx.fillStyle = '#5a3a1e';
    ctx.beginPath();
    ctx.arc(px, py - T * 0.12, T * 0.12, 0, Math.PI);
    ctx.fill();
    // helmet
    ctx.fillStyle = '#f5c518';
    ctx.beginPath();
    ctx.arc(px, py - T * 0.3, T * 0.22, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = '#1a120e';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // lamp
    ctx.shadowColor = 'rgba(255,247,214,0.9)';
    ctx.shadowBlur = T * 0.7;
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath();
    ctx.arc(px, py - T * 0.32, T * 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#f5c518';
    ctx.beginPath();
    ctx.arc(px, py - T * 0.32, T * 0.05, 0, Math.PI * 2);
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
