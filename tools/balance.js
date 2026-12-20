// Run the section 14 bots on 1000 seeds, check every balance criterion,
// and print the gate values (5th and 95th percentile of the greedy score).
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../src/engine/config.js';
import { greedyRun, plannerRun, diveRun, lavaBlockedRow } from './bot.js';

const SEED_COUNT = 1000;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
function percentile(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx];
}

const rows = [];
for (let i = 0; i < SEED_COUNT; i++) {
  const seed = `vein1|bal|${i}`;
  const g = greedyRun(seed);
  const p = plannerRun(seed);
  const d = diveRun(seed);
  rows.push({
    seed,
    greedyScore: g.score,
    greedyMoves: g.moves.length,
    plannerScore: p.score,
    plannerMoves: p.moves.length,
    diveScore: d.score,
    lavaBlocked: lavaBlockedRow(seed, 200),
  });
}

const gScores = rows.map((r) => r.greedyScore).sort((a, b) => a - b);
const pScores = rows.map((r) => r.plannerScore).sort((a, b) => a - b);
const gMoves = rows.map((r) => r.greedyMoves).sort((a, b) => a - b);
const pMoves = rows.map((r) => r.plannerMoves).sort((a, b) => a - b);
const dScores = rows.map((r) => r.diveScore).sort((a, b) => a - b);

const greedyMedianMoves = median(gMoves);
const plannerMedianMoves = median(pMoves);
const greedyMedianScore = median(gScores);
const plannerMedianScore = median(pScores);
const diveMedianScore = median(dScores);

const within = rows.filter(
  (r) => r.plannerScore >= 0.6 * plannerMedianScore && r.plannerScore <= 1.6 * plannerMedianScore,
).length;
const withinPct = (within / SEED_COUNT) * 100;
const earlyPlanner = rows.filter((r) => r.plannerMoves < 30).length;
const lavaBad = rows.filter((r) => r.lavaBlocked > 0).length;

const greedyMin = percentile(gScores, 0.05);
const greedyMax = percentile(gScores, 0.95);

const criteria = [
  {
    name: 'Planner median score >= 2.0x greedy median score',
    pass: plannerMedianScore >= 2.0 * greedyMedianScore,
    detail: `${plannerMedianScore} vs ${greedyMedianScore} (${(plannerMedianScore / greedyMedianScore).toFixed(2)}x)`,
  },
  {
    name: 'Greedy median moves 55-85',
    pass: greedyMedianMoves >= 55 && greedyMedianMoves <= 85,
    detail: `${greedyMedianMoves}`,
  },
  {
    name: 'Planner median moves 90-140',
    pass: plannerMedianMoves >= 90 && plannerMedianMoves <= 140,
    detail: `${plannerMedianMoves}`,
  },
  {
    name: '>=95% of planner scores within 0.6x-1.6x of median',
    pass: withinPct >= 95,
    detail: `${withinPct.toFixed(1)}%`,
  },
  {
    name: 'Dive bot score < 25% of planner median',
    pass: diveMedianScore < 0.25 * plannerMedianScore,
    detail: `${diveMedianScore} = ${((diveMedianScore / plannerMedianScore) * 100).toFixed(1)}%`,
  },
  {
    name: 'No seed makes lava unavoidable',
    pass: lavaBad === 0,
    detail: `${lavaBad} seeds blocked`,
  },
  {
    name: 'No planner run ends before move 30',
    pass: earlyPlanner === 0,
    detail: `${earlyPlanner} early ends`,
  },
];

const allPass = criteria.every((c) => c.pass);

const report = {
  ruleVersion: CONFIG.ruleVersion,
  seeds: SEED_COUNT,
  seedPattern: 'vein1|bal|0 .. vein1|bal|999',
  constants: {
    energyStart: CONFIG.energyStart,
    energyMax: CONFIG.energyMax,
    batteryGain: CONFIG.batteryGain,
    batteriesPerChunk: CONFIG.batteriesPerChunk,
    veinGem: CONFIG.veinGem,
    scatterGem: CONFIG.scatterGem,
    rock: CONFIG.rock,
    lava: CONFIG.lava,
    cost: CONFIG.cost,
    mult: CONFIG.mult,
  },
  medians: {
    greedyMoves: greedyMedianMoves,
    plannerMoves: plannerMedianMoves,
    greedyScore: greedyMedianScore,
    plannerScore: plannerMedianScore,
    diveScore: diveMedianScore,
  },
  gate: { greedyMin, greedyMax },
  criteria,
  allPass,
};

await mkdir(path.join(root, 'balance'), { recursive: true });
await writeFile(path.join(root, 'balance', 'report.json'), JSON.stringify(report, null, 2) + '\n');

const lines = [
  '# VEIN balance report',
  '',
  `Seeds: ${SEED_COUNT} (\`vein1|bal|0\` .. \`vein1|bal|999\`)`,
  `ruleVersion: ${CONFIG.ruleVersion}`,
  '',
  '## Constants',
  '```json',
  JSON.stringify(report.constants, null, 2),
  '```',
  '',
  '## Medians',
  '',
  '| Metric | Value |',
  '|---|---|',
  `| Greedy median moves | ${greedyMedianMoves} |`,
  `| Planner median moves | ${plannerMedianMoves} |`,
  `| Greedy median score | ${greedyMedianScore} |`,
  `| Planner median score | ${plannerMedianScore} |`,
  `| Dive median score | ${diveMedianScore} |`,
  '',
  '## Criteria',
  '',
  '| Criterion | Result | Detail |',
  '|---|---|---|',
  ...criteria.map((c) => `| ${c.name} | ${c.pass ? 'PASS' : 'FAIL'} | ${c.detail} |`),
  '',
  `**All criteria pass: ${allPass ? 'yes' : 'no'}**`,
  '',
  '## Gate',
  '',
  `- \`gate.greedyMin\` = ${greedyMin} (5th percentile of greedy score)`,
  `- \`gate.greedyMax\` = ${greedyMax} (95th percentile of greedy score)`,
  '',
];
await writeFile(path.join(root, 'balance', 'report.md'), lines.join('\n'));

console.log(lines.join('\n'));
