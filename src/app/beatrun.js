export function buildBeatLink({ origin, score, date }) {
  const u = new URL(origin || (typeof location !== 'undefined' ? location.origin : 'http://localhost'));
  u.searchParams.set('beat', String(score));
  if (date) u.searchParams.set('date', String(date));
  return u.toString();
}

export function parseBeatLink(search) {
  try {
    const p = new URLSearchParams(search || '');
    const beat = Number(p.get('beat'));
    const date = p.get('date');
    if (!Number.isFinite(beat) || !date) return null;
    return { score: beat, date: String(date) };
  } catch {
    return null;
  }
}