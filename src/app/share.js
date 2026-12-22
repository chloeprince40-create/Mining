// Share text (section 9). Score is plain digits, no separators.
const E = ['🟥', '🟦', '🟨', '🟩'];

export function flagEmoji(code) {
  const c = String(code || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return '🏳️';
  const isWindows = /Windows/i.test(navigator.userAgent || '');
  if (isWindows) return c;
  return String.fromCodePoint(...[...c].map((ch) => 127397 + ch.charCodeAt(0)));
}

export function buildShareText({ dayNumber, flag, score, meters, chains, longest, origin, chainLabel }) {
  const strip = (chains || [])
    .filter((c) => c.len >= 3)
    .map((c) => E[c.color].repeat(Math.min(c.len, 8)))
    .join('')
    .slice(0, 24 * 2); // cap at 24 emoji (each emoji is 2 UTF-16 units)
  const chainTxt = chainLabel || 'chain';
  const stat = [`${score} pts`, `${meters}m`];
  if (longest) stat.push(`${chainTxt} ${longest}`);
  const lines = [`VEIN #${dayNumber} ${flag}`, stat.join(' · ')];
  if (strip) lines.push(strip);
  if (origin) lines.push(origin);
  return lines.join('\n');
}

export async function shareText(text) {
  try {
    if (navigator.share) {
      await navigator.share({ text });
      return 'shared';
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return 'cancelled';
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return 'copied';
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    return 'copied';
  } catch {}
  return 'failed';
}
