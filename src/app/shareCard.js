export const SHARE_SIZE = 1080;

export function buildShareCard(data) {
  const d = data && typeof data === 'object' ? data : {};
  const mode = String(d.mode || 'Run');
  const depth = Number.isFinite(Number(d.depth)) ? Number(d.depth) : 0;
  const score = Number.isFinite(Number(d.score)) ? Number(d.score) : 0;
  const level = Number.isFinite(Number(d.level)) ? Number(d.level) : 1;
  const name = typeof d.name === 'string' ? d.name.trim() : '';

  let canvas = null;
  try {
    if (typeof document !== 'undefined') canvas = document.createElement('canvas');
  } catch {}
  if (!canvas) {
    return { width: SHARE_SIZE, height: SHARE_SIZE, mode, depth, score, level, name };
  }
  canvas.width = SHARE_SIZE;
  canvas.height = SHARE_SIZE;
  const ctx = canvas.getContext('2d');
  // background
  const g = ctx.createLinearGradient(0, 0, 0, SHARE_SIZE);
  g.addColorStop(0, '#1a120e');
  g.addColorStop(1, '#0b0806');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SHARE_SIZE, SHARE_SIZE);
  // accent
  ctx.fillStyle = '#f5c518';
  ctx.fillRect(0, 0, SHARE_SIZE, 12);
  // title
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f6efe5';
  ctx.font = 'bold 96px system-ui,sans-serif';
  ctx.fillText('VEIN', SHARE_SIZE / 2, 180);
  ctx.font = '600 36px system-ui,sans-serif';
  ctx.fillStyle = '#b9a68f';
  ctx.fillText(mode, SHARE_SIZE / 2, 230);
  // score
  ctx.fillStyle = '#ffe07a';
  ctx.font = 'bold 180px system-ui,sans-serif';
  ctx.fillText(String(score), SHARE_SIZE / 2, 470);
  ctx.font = '600 32px system-ui,sans-serif';
  ctx.fillStyle = '#b9a68f';
  ctx.fillText('SCORE', SHARE_SIZE / 2, 520);
  // depth
  ctx.fillStyle = '#f6efe5';
  ctx.font = 'bold 72px system-ui,sans-serif';
  ctx.fillText(depth + ' m', SHARE_SIZE / 2, 640);
  ctx.font = '600 28px system-ui,sans-serif';
  ctx.fillStyle = '#b9a68f';
  ctx.fillText('DEPTH', SHARE_SIZE / 2, 680);
  // level
  ctx.fillStyle = '#f6efe5';
  ctx.font = 'bold 56px system-ui,sans-serif';
  ctx.fillText('Level ' + level, SHARE_SIZE / 2, 780);
  // name
  if (name) {
    ctx.font = '600 40px system-ui,sans-serif';
    ctx.fillStyle = '#b9a68f';
    ctx.fillText(name, SHARE_SIZE / 2, 860);
  }
  // footer
  ctx.font = '500 24px system-ui,sans-serif';
  ctx.fillStyle = '#6a5645';
  ctx.fillText('VEIN', SHARE_SIZE / 2, 1020);
  return canvas;
}

export function canvasToDataUrl(canvas) {
  try {
    if (canvas && typeof canvas.toDataURL === 'function') return canvas.toDataURL('image/png');
  } catch {}
  return '';
}

export async function shareCardResult(data) {
  const canvas = buildShareCard(data);
  const url = canvasToDataUrl(canvas);
  // Fallback when navigator.share missing.
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    if (url) downloadUrl(url);
    return 'downloaded';
  }
  try {
    if (canvas && typeof canvas.toBlob === 'function') {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob) {
        const file = new (globalThis.File || Blob)([blob], 'vein-result.png', { type: 'image/png' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          // Some browsers expose navigator.share but never settle the promise when
          // there is no share target. Fall back to a download instead of doing nothing.
          const shared = await new Promise((resolve) => {
            const t = setTimeout(() => resolve(false), 3500);
            navigator.share({ files: [file], title: 'VEIN result' }).then(
              () => { clearTimeout(t); resolve(true); },
              () => { clearTimeout(t); resolve(false); },
            );
          });
          if (shared) return 'shared';
        }
      }
    }
  } catch {}
  if (url) downloadUrl(url);
  return 'downloaded';
}

function downloadUrl(url) {
  try {
    if (typeof document === 'undefined') return;
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vein-result.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch {}
}
