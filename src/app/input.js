// One-thumb input. Calls handlers.left/right/down with no args.
export function initInput(canvas, handlers) {
  const STEP = 22; // ~1/4 tile (or 22px): trigger a step after this travel
  let sx = 0, sy = 0;
  let tx = 0, ty = 0;
  let tapX = 0, tapY = 0;
  let down = false;
  let moved = false;
  let fired = false; // true once this gesture has produced its single step
  let activePointer = null;

  function pos(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function trigger(dir) {
    if (dir === 'left') handlers.left();
    else if (dir === 'right') handlers.right();
    else if (dir === 'down') handlers.down();
  }

  function classify(dx, dy) {
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    if (adx < STEP && ady < STEP) return null;
    // diagonal: pick the stronger direction
    if (adx >= ady) {
      if (dx <= -STEP) return 'left';
      if (dx >= STEP) return 'right';
      return null;
    }
    if (dy >= STEP) return 'down';
    return null;
  }

  function downAt(e) {
    if (down) return;
    if (e && e.preventDefault) e.preventDefault();
    const p = pos(e);
    sx = p.x; sy = p.y; tx = p.x; ty = p.y;
    tapX = p.x; tapY = p.y;
    down = true; moved = false; fired = false;
    activePointer = (e && e.pointerId != null) ? e.pointerId : null;
    try { if (activePointer != null) canvas.setPointerCapture(activePointer); } catch {}
  }

  function moveAt(e) {
    if (!down) return;
    if (activePointer != null && e && e.pointerId != null && e.pointerId !== activePointer) return;
    if (e && e.preventDefault) e.preventDefault();
    const p = pos(e);
    tx = p.x; ty = p.y;
    if (Math.abs(p.x - tapX) > 6 || Math.abs(p.y - tapY) > 6) moved = true;
    // one step per gesture: fire the first time the threshold is crossed, then ignore
    if (!fired) {
      const dir = classify(p.x - sx, p.y - sy);
      if (dir) {
        trigger(dir);
        fired = true;
        moved = true;
      }
    }
  }

  function release(e) {
    if (!down) return;
    if (e && activePointer != null && e.pointerId != null && e.pointerId !== activePointer) return;
    down = false;
    const ptr = activePointer;
    activePointer = null;
    try { if (ptr != null && canvas.releasePointerCapture) canvas.releasePointerCapture(ptr); } catch {}
    // If a slide crossed the threshold but no move event fired it (e.g. a very fast flick),
    // fire exactly one step now from the final displacement.
    if (!fired) {
      const dir = classify(tx - tapX, ty - tapY);
      if (dir) {
        trigger(dir);
        fired = true;
        moved = true;
      }
    }
    // tap: side strips move sideways, middle digs down (only when no step fired)
    if (!fired && (!moved || (Math.abs(tx - tapX) < STEP && Math.abs(ty - tapY) < STEP))) {
      const w = canvas.clientWidth || canvas.width;
      const edge = Math.max(40, Math.floor(w * 0.15));
      const x = tx;
      if (x < edge) handlers.left();
      else if (x > w - edge) handlers.right();
      else handlers.down();
    }
  }

  canvas.addEventListener('pointerdown', downAt, { passive: false });
  canvas.addEventListener('pointermove', moveAt, { passive: false });
  canvas.addEventListener('pointerup', release, { passive: false });
  canvas.addEventListener('pointercancel', release, { passive: false });
  canvas.addEventListener('lostpointercapture', () => { if (down) release(); }, { passive: true });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // clean release on blur / hidden
  window.addEventListener('blur', () => { if (down) release(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && down) release(); });

  // Keyboard for desktop testing.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a') handlers.left();
    if (e.key === 'ArrowRight' || e.key === 'd') handlers.right();
    if (e.key === 'ArrowDown' || e.key === 's') handlers.down();
  });
}