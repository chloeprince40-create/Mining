import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateCohort } from './cohort.js';
import { playerDay, willReturn } from './policy.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

function loadOrBuildCohort(round) {
  // Round 1: 200 players ids 1..200
  // Round n: previous + 50 new, ids continuing
  const baseCount = 200 + (round - 1) * 50;
  // build deterministically: first 200 + 50 per round
  let players = generateCohort(200, 1);
  let nextId = 201;
  for (let r = 2; r <= round; r++) {
    players = players.concat(generateCohort(50, nextId));
    nextId += 50;
  }
  return players.slice(0, baseCount);
}

const DATES = ['2026-12-25','2026-12-26','2026-12-27','2026-12-28'];

export function runRound(round) {
  const players = loadOrBuildCohort(round);
  const results = [];
  const bands = {'0-50':{n:0,moves:0,depth:0,rock:0},'50-100':{n:0,moves:0,depth:0,rock:0},'100-150':{n:0,moves:0,depth:0,rock:0},'150+':{n:0,moves:0,depth:0,rock:0}};
  for (const p of players) {
    let gone = false;
    let prevResult = null;
    const days = [];
    for (let d = 0; d < 4; d++) {
      if (gone) {
        days.push({ day: d + 1, date: DATES[d], played: false, reason: 'gone' });
        continue;
      }
      if (d > 0 && prevResult && !prevResult.returnedNext) {
        gone = true;
        days.push({ day: d + 1, date: DATES[d], played: false, reason: 'quit' });
        continue;
      }
      const res = playerDay(p, DATES[d]);
      for (const run of (res.runs || [])) {
        const b = run.depth < 50 ? '0-50' : (run.depth < 100 ? '50-100' : (run.depth < 150 ? '100-150' : '150+'));
        bands[b].n++;
        bands[b].moves += (run.moves || 0);
        bands[b].depth += (run.depth || 0);
        if (run.rockDeath) bands[b].rock++;
      }
      const returnedNext = (d < 3) ? willReturn(p, d, res, prevResult) : false;
      res.returnedNext = returnedNext;
      days.push({
        day: d + 1,
        date: DATES[d],
        played: true,
        runs: res.runs.length,
        bestDepth: res.bestDepth,
        bestScore: res.bestScore,
        totalMoves: res.totalMoves,
        totalItems: res.totalItems,
        totalDark: res.totalDark,
        quitReason: res.quitReason,
        returnedNext,
      });
      prevResult = days[days.length - 1];
      prevResult.res = res;
      if (res.quitReason && !returnedNext) gone = true;
    }
    results.push({ player: p, days });
  }

  // aggregate
  const dayPlayed = [0,0,0,0];
  for (const r of results) for (let d = 0; d < 4; d++) if (r.days[d].played) dayPlayed[d]++;
  const total = results.length;
  const returnRates = dayPlayed.map(n => n / total);
  // quit reasons day1
  const reasons = {};
  for (const r of results) {
    const q = r.days[0].quitReason;
    if (q) reasons[q] = (reasons[q] || 0) + 1;
  }
  const grouped = Object.entries(reasons).sort((a,b) => b[1]-a[1]);

  // blackout counts by run length
  let shortDark = 0, shortN = 0, longDark = 0, longN = 0;
  for (const r of results) for (const d of r.days) {
    if (!d.played) continue;
    const td = d.totalDark || 0;
    const tm = d.totalMoves || 0;
    if (tm < 20) { shortDark += td; shortN++; }
    else if (tm >= 60) { longDark += td; longN++; }
  }
  console.log('Blackouts: short runs (<20 moves) avg=' + (shortN? (shortDark/shortN).toFixed(2):'n/a') + ' (n=' + shortN + ')');
  console.log('Blackouts: long runs (>=60 moves) avg=' + (longN? (longDark/longN).toFixed(2):'n/a') + ' (n=' + longN + ')');
  console.log('Depth bands (per run):');
  for (const b of ['0-50','50-100','100-150','150+']) {
    const x = bands[b];
    console.log('  ' + b + 'm: n=' + x.n + ' avgMoves=' + (x.n? (x.moves/x.n).toFixed(1):'n/a') + ' avgDepth=' + (x.n? (x.depth/x.n).toFixed(1):'n/a') + ' rockDeath=' + (x.n? (100*x.rock/x.n).toFixed(1)+'%':'n/a'));
  }
  const out = { round, players: total, returnRates, dayPlayed, grouped, results };
  const outPath = path.join(__dirname, `results_round${round}.json`);
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log(`Round ${round}: players=${total}`);
  console.log('Return rates:', returnRates.map((r,i) => `D${i+1} ${(r*100).toFixed(1)}%`).join(' '));
  console.log('Top reasons:', grouped.slice(0,8).map(([k,v]) => `${k}=${v}`).join(', '));
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const round = Number(process.argv[2] || 1);
  runRound(round);
}
