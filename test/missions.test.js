import test from 'node:test';
import assert from 'node:assert/strict';
import * as missions from '../src/engine/missions.js';
import * as economy from '../src/app/economy.js';
import * as store from '../src/app/store.js';

const PID = '11111111-2222-4333-8444-555555555555';
const DAY = '2026-12-27';

function makeState() {
  return { economy: economy.defaultEconomy(), pid: PID };
}
function grantFor(state) {
  return (prefix, reward, reason) => economy.grantReward(state, reward, reason, prefix);
}
function makeLocalStorage(initial) {
  const data = new Map();
  if (initial !== undefined) data.set('vein:v1', initial);
  return {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); },
  };
}

test('missions: three missions are stable for a day and player', () => {
  const a = missions.createMissionsForDay(DAY, PID);
  const b = missions.createMissionsForDay(DAY, PID);
  assert.deepEqual(a, b);
  assert.equal(a.length, 3);
  const types = new Set(a.map((m) => m.type));
  assert.equal(types.size, 3, 'three different mission types');
  for (const m of a) {
    assert.ok(m.id && m.type && m.name);
    assert.ok(m.target > 0 && m.progress === 0);
    assert.equal(m.completed, false);
    assert.equal(m.claimed, false);
    assert.ok(m.reward.coins > 0 && m.reward.xp > 0);
    assert.ok(missions.MISSION_DEFS[m.type], 'known type');
  }
  // Different player or day can change the set.
  const otherPid = missions.createMissionsForDay(DAY, '22222222-2222-4333-8444-555555555555');
  const otherDay = missions.createMissionsForDay('2026-12-28', PID);
  assert.ok(otherPid.length === 3 && otherDay.length === 3);
  assert.notDeepEqual(a.map((m) => m.id), otherDay.map((m) => m.id));
  // Targets match engine units: depth targets are meters on the 5 m row grid.
  for (const d of missions.MISSION_DEFS.depth.targets) assert.equal(d % 5, 0);
  // Only types the engine really counts exist.
  assert.deepEqual(missions.MISSION_KINDS.slice().sort(), ['depth', 'expedition', 'gems', 'rocks', 'run', 'score', 'treasure']);
});

test('missions: progress increments from real game events and caps at target', () => {
  let ms = missions.ensureMissions(null, DAY, PID);
  const list = ms.list;
  // Force a known list so every type is present.
  const kinds = ['gems', 'depth', 'score'];
  list.forEach((m, i) => { m.type = kinds[i]; m.target = [5, 40, 100][i]; m.name = missions.missionName(m.type, m.target); m.progress = 0; m.completed = false; });
  assert.equal(missions.applyMissionEvent(ms, 'gems', 2), 1);
  assert.equal(list[0].progress, 2);
  assert.equal(list[0].completed, false);
  missions.applyMissionEvent(ms, 'gems', 10);
  assert.equal(list[0].progress, 5, 'progress never goes past the target');
  assert.equal(list[0].completed, true);
  // Max mode keeps the best value.
  missions.applyMissionEvent(ms, 'depth', 20);
  assert.equal(list[1].progress, 20);
  missions.applyMissionEvent(ms, 'depth', 15);
  assert.equal(list[1].progress, 20);
  missions.applyMissionEvent(ms, 'depth', 40);
  assert.equal(list[1].completed, true);
  // Unrelated event type changes nothing.
  const before = JSON.stringify(ms.list);
  assert.equal(missions.applyMissionEvent(ms, 'treasure', 1), 0);
  assert.equal(JSON.stringify(ms.list), before);
  // Score mission (max).
  missions.applyMissionEvent(ms, 'score', 150);
  assert.equal(list[2].progress, 100);
  assert.equal(list[2].completed, true);
});

test('missions: all seven kinds accept engine events', () => {
  for (const kind of missions.MISSION_KINDS) {
    const ms = missions.ensureMissions(null, DAY, PID);
    ms.list[0].type = kind;
    ms.list[0].target = missions.MISSION_DEFS[kind].targets[0];
    ms.list[0].progress = 0;
    ms.list[0].completed = false;
    const value = kind === 'depth' ? 60 : kind === 'score' ? 500 : 50;
    missions.applyMissionEvent(ms, kind, value);
    assert.equal(ms.list[0].progress, ms.list[0].target, kind);
    assert.equal(ms.list[0].completed, true, kind);
  }
});

test('missions: a new UTC day resets progress and claims, calendar stays', () => {
  const ms = missions.ensureMissions(null, DAY, PID);
  missions.applyMissionEvent(ms, ms.list[0].type, 100);
  ms.list[0].completed = true;
  ms.list[0].claimed = true;
  missions.calendarInfo(ms, DAY);
  ms.calendar.claimed.push(1);
  const next = missions.ensureMissions(ms, '2026-12-28', PID);
  assert.equal(next.day, '2026-12-28');
  assert.equal(next.list.length, 3);
  for (const m of next.list) {
    assert.equal(m.progress, 0);
    assert.equal(m.completed, false);
    assert.equal(m.claimed, false);
    assert.ok(m.id.startsWith('2026-12-28:'));
  }
  assert.deepEqual(next.calendar.claimed, [1], 'calendar progress survives day change');
  // Same day keeps progress (reload does not reset).
  missions.applyMissionEvent(next, next.list[0].type, 1);
  const reloaded = missions.ensureMissions(JSON.parse(JSON.stringify(next)), '2026-12-28', PID);
  assert.equal(reloaded.list[0].progress, 1);
});

test('missions: mission reward is claimable exactly once and is idempotent', () => {
  const state = makeState();
  const ms = missions.ensureMissions(null, DAY, PID);
  const m = ms.list[0];
  assert.equal(missions.claimMission(ms, m.id, grantFor(state)).ok, false, 'not complete yet');
  assert.equal(economy.getCoins(state), 0);
  missions.applyMissionEvent(ms, m.type, 999);
  assert.equal(m.completed, true);
  const first = missions.claimMission(ms, m.id, grantFor(state));
  assert.equal(first.ok, true);
  assert.equal(m.claimed, true);
  assert.equal(economy.getCoins(state), m.reward.coins);
  assert.equal(economy.getBalance(state, 'xp'), m.reward.xp);
  const coins = economy.getCoins(state);
  const txCount = economy.getHistory(state).length;
  const second = missions.claimMission(ms, m.id, grantFor(state));
  assert.equal(second.ok, false);
  assert.equal(second.error, 'already-claimed');
  assert.equal(economy.getCoins(state), coins);
  assert.equal(economy.getHistory(state).length, txCount);
  // Even if the flag is lost, economy rejects the same transaction id.
  m.claimed = false;
  const dup = missions.claimMission(ms, m.id, grantFor(state));
  assert.equal(dup.ok, true, 'idempotent: already paid, no second payment');
  assert.equal(dup.duplicate, true);
  assert.equal(m.claimed, true);
  assert.equal(economy.getCoins(state), coins);
});

test('missions: 7-day calendar claims once, missing a day keeps claimed days', () => {
  const state = makeState();
  const ms = missions.ensureMissions(null, DAY, PID);
  const info = missions.calendarInfo(ms, DAY);
  assert.equal(info.days.length, 7);
  assert.equal(info.days.filter((d) => d.current).length, 1);
  assert.equal(info.days[info.todayIndex].claimable, true);
  assert.equal(info.days.filter((d) => d.claimable).length, 1);
  const today = info.todayIndex;
  const first = missions.claimCalendarDay(ms, DAY, grantFor(state));
  assert.equal(first.ok, true);
  const reward = missions.CALENDAR_REWARDS[today];
  assert.equal(economy.getCoins(state), reward.coins);
  assert.equal(economy.getBalance(state, 'xp'), reward.xp);
  const second = missions.claimCalendarDay(ms, DAY, grantFor(state));
  assert.equal(second.ok, false);
  assert.equal(second.error, 'already-claimed');
  assert.equal(economy.getCoins(state), reward.coins);
  const after = missions.calendarInfo(ms, DAY);
  assert.equal(after.days[today].claimed, true);
  // Skip a day inside the same cycle: old claim stays, the new day is claimable.
  const nextDay = '2026-12-29';
  const nextInfo = missions.calendarInfo(ms, nextDay);
  if (nextInfo.cycle === info.cycle && nextInfo.todayIndex > today) {
    assert.equal(nextInfo.days[today].claimed, true, 'missing a day does not erase earlier claims');
    assert.equal(nextInfo.days[nextInfo.todayIndex].claimable, true);
    const res = missions.claimCalendarDay(ms, nextDay, grantFor(state));
    assert.equal(res.ok, true);
  }
  // Next 7-day cycle starts fresh.
  const far = '2027-01-10';
  const farInfo = missions.calendarInfo(ms, far);
  assert.ok(farInfo.cycle > info.cycle);
  assert.equal(farInfo.days.filter((d) => d.claimed).length, 0);
  assert.equal(farInfo.days[farInfo.todayIndex].claimable, true);
});

test('missions: old save migration still works and adds safe mission fields', () => {
  const old = JSON.stringify({
    pid: PID,
    country: 'US',
    tutorialDone: true,
    ore: 12,
    record: { bestScore: 55, bestDepth: 210, bestChain: 9 },
    chaseRecord: { bestScore: 12, bestDepth: 25, bestChain: 5 },
    colors: { skin: '#112233' },
    days: { '2026-12-26': { salt: 3, best: 55, submitted: true, attempts: [{ moves: '4.AA', score: 55, depth: 4, longest: 3, runId: 'run-keep-0001' }] } },
  });
  global.localStorage = makeLocalStorage(old);
  const s = store.load();
  assert.equal(s.saveVersion, 2);
  assert.equal(s.record.bestScore, 55);
  assert.equal(s.chaseRecord.bestScore, 12);
  assert.equal(s.colors.skin, '#112233');
  assert.equal(s.days['2026-12-26'].attempts[0].runId, 'run-keep-0001');
  assert.equal(economy.getCoins(s), 12, 'old ore still becomes coins');
  assert.equal(s.missions, null, 'old save has no missions yet');
  // First ensure creates today's missions and saves safely.
  s.missions = missions.ensureMissions(s.missions, DAY, s.pid);
  store.save(s);
  const s2 = store.load();
  assert.equal(s2.missions.day, DAY);
  assert.equal(s2.missions.list.length, 3);
  // Corrupt missions block is dropped, not fatal.
  global.localStorage = makeLocalStorage(JSON.stringify({ pid: PID, missions: { day: 'bad', list: 'nope' } }));
  const s3 = store.load();
  assert.equal(s3.missions, null);
  delete global.localStorage;
});

test('economy: level-up reward is paid once per level', () => {
  const state = makeState();
  const reward2 = economy.levelRewardFor(2);
  assert.ok(reward2.coins > 0);
  // XP alone does not touch the history order; the app pays level rewards after XP.
  economy.addXp(state, 100, 'test');
  assert.equal(economy.getCoins(state), 0);
  assert.equal(economy.levelFromXp(economy.getBalance(state, 'xp')).level, 2);
  economy.payLevelRewards(state);
  assert.equal(economy.getCoins(state), reward2.coins);
  const coins = economy.getCoins(state);
  const txCount = economy.getHistory(state).length;
  // Calling again pays nothing more (stable transaction ids).
  economy.payLevelRewards(state);
  assert.equal(economy.getCoins(state), coins);
  assert.equal(economy.getHistory(state).length, txCount);
  // Level 5 gives a crystal as well.
  economy.addXp(state, 10000, 'test');
  economy.payLevelRewards(state);
  const lvl = economy.levelFromXp(economy.getBalance(state, 'xp')).level;
  assert.ok(lvl >= 5);
  assert.ok(economy.getCrystals(state) >= 1);
});
