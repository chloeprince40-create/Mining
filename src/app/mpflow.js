// Pure helpers for multiplayer pairing flow. No DOM or network access.
export const JOIN_WATCHDOG_MS = 6000;
export const JOIN_WAIT_MS = 15000;
export const HOST_ACK_TIMEOUT_MS = 12000;
export const HOST_START_GRACE_MS = 1500;

export function normalizeCode(value) {
  return String(value || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function canStartGame({ role, roomStatus, hasRemote, guestJoined, msUntilStart }) {
  if (roomStatus !== 'playing') return false;
  if (msUntilStart > 0) return false;
  if (!hasRemote) return false;
  if (role === 'host' && !guestJoined) return false;
  return true;
}

export function isJoinerWaitingForHost({ hostSeen, elapsedMs, maxWaitMs = JOIN_WAIT_MS }) {
  return !hostSeen && elapsedMs < maxWaitMs;
}

export function shouldRetryJoin({ attempt, elapsedMs, watchdogMs = JOIN_WATCHDOG_MS }) {
  return attempt === 0 && elapsedMs >= watchdogMs;
}

export function shouldFailJoin({ attempt, elapsedMs, maxWaitMs = JOIN_WAIT_MS }) {
  return attempt >= 1 && elapsedMs >= maxWaitMs;
}

export function useRelay(backend, features) {
  return !!backend && !!(features && features.mp);
}

export function useMqtt(backend, features) {
  return !useRelay(backend, features);
}
export function hostWaitTimedOut({ elapsedMs, timeoutMs = 60000 }) {
  return Number(elapsedMs) >= Number(timeoutMs);
}
