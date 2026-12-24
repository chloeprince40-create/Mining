// One-thumb input. Calls handlers.left/right/down with no args.
export function initInput(canvas, handlers) {
  const SWIPE = 6;
  let sx = 0,
    sy = 0,
    down = false,
    moved = false;
  let tx = 0,
    ty = 0;

  function downAt(e) {
    ensurePointer(e);
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    sx = px;
    sy = py;
    tx = px;
    ty = py;
    down = true;
    moved = false;
  }

  function moveAt(e) {
    if (!down) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const dx = px - sx;
    const dy = py - sy;
    if (Math.abs(dx) > SWIPE || Math.abs(dy) > SWIPE) moved = true;
    tx = px;
    ty = py;
  }

  function upAt() {
    if (!down) return;
    down = false;
    const dx = tx - sx;
    const dy = ty - sy;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    if (adx >= SWIPE || ady >= SWIPE || moved) {
      if (adx >= ady) {
        if (dx < 0) handlers.left();
        else if (dx > 0) handlers.right();
        else if (ady >= SWIPE) {
          if (dy > 0) handlers.down();
        }
      } else {
        if (dy > 0) handlers.down();
      }
      return;
    }
    // tap: left/right edge strips move sideways; anywhere else digs down
    const w = canvas.clientWidth || canvas.width;
    const edge = Math.max(40, Math.floor(w * 0.15));
    const x = tx;
    if (x < edge) handlers.left();
    else if (x > w - edge) handlers.right();
    else handlers.down();
  }

  function ensurePointer(e) {
    if (e.preventDefault) e.preventDefault();
  }

  canvas.addEventListener('pointerdown', downAt, { passive: false });
  canvas.addEventListener('pointermove', moveAt, { passive: false });
  canvas.addEventListener('pointerup', upAt, { passive: false });
  canvas.addEventListener('pointercancel', () => {
    down = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Keyboard for desktop testing.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a') handlers.left();
    if (e.key === 'ArrowRight' || e.key === 'd') handlers.right();
    if (e.key === 'ArrowDown' || e.key === 's') handlers.down();
  });
}