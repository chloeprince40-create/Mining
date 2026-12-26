// Offline score queue helpers. Pure: the caller passes the submit function and
// the current rule version, so this can be tested without the DOM or network.

// Add a payload to the queue. A run id is only queued once.
export function addPending(list, payload) {
  const out = Array.isArray(list) ? list : [];
  if (!payload || typeof payload !== 'object') return out;
  if (payload.runId && out.some((p) => p && p.runId === payload.runId)) return out;
  out.push(payload);
  return out;
}

// Flush queued payloads. Returns the payloads that must stay queued and the
// first stale-rule error, if any. Permanent 4xx errors (except rate limits)
// drop the payload; network errors, 5xx and 429 keep it for a later retry.
export async function flushPending({ pending, ruleVersion, submit, onSubmitted, isStaleError }) {
  const list = Array.isArray(pending) ? pending.slice() : [];
  const remaining = [];
  let stale = null;
  for (const p of list) {
    if (!p || typeof p !== 'object') continue;
    const payload = p.ruleVersion === ruleVersion ? p : { ...p, ruleVersion };
    try {
      const res = await submit(payload);
      if (res && res.ok) {
        if (onSubmitted) onSubmitted(p, res);
      } else {
        remaining.push(payload);
      }
    } catch (e) {
      if (isStaleError && isStaleError(e)) {
        stale = e;
      } else if (!(e && e.status && e.status >= 400 && e.status < 500 && e.status !== 429)) {
        remaining.push(payload);
      }
    }
  }
  return { remaining, stale };
}
