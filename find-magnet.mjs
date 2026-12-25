import { createState, step } from './src/engine/engine.js';

function cloneState(s) {
  return {
    seed: s.seed, tileAt: s.tileAt, row: s.row, col: s.col, depth: s.depth,
    energy: s.energy, score: s.score,
    chain: { color: s.chain.color, len: s.chain.len, value: s.chain.value },
    longest: s.longest, moves: s.moves.slice(), over: s.over,
    mined: new Set(s.mined), chains: s.chains.map(c => ({ ...c })),
    cracks: s.cracks.slice(), rubble: new Set(s.rubble), rockHits: new Map(s.rockHits),
    speed: s.speed, caveIn: s.caveIn, pendingCaveIns: s.pendingCaveIns.slice(),
    zone: s.zone, goals: { ...s.goals }, magnetMoves: s.magnetMoves || 0,
    fastUntil: s.fastUntil, shield: s.shield
  };
}

const seeds = [];
const days = ['2026-12-24','2026-12-25','2026-12-26','2026-12-27','2026-12-28','2026-12-29','2026-12-30'];
seeds.push('vein1|2026-12-23|0','vein1|2026-12-23|1','vein1|2026-12-23|2');
for (const d of days) for (let i=0;i<4;i++) seeds.push(`vein1|${d}|${i}`);
seeds.push('vein1|practice|0','vein1|tutorial|0');

function findPath(seed){
  const start = createState(seed);
  const seen = new Set();
  const stack = [{ st: start, path: [] }];
  while (stack.length) {
    const node = stack.pop();
    const st = node.st;
    if (st.over) continue;
    const key = [st.row, st.col, st.energy, st.chain.color, st.chain.len, (st.moves||[]).length].join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    if (node.path.length >= 34) continue;
    for (const dir of [2, 0, 1]) {
      const copy = cloneState(st);
      const evs = step(copy, dir);
      if (evs.some((e) => e.type === 'magnet')) return node.path.concat([dir]);
      if (copy.over) continue;
      stack.push({ st: copy, path: node.path.concat([dir]) });
    }
  }
  return null;
}

for (const s of seeds) {
  const p = findPath(s);
  if (p) { console.log(JSON.stringify({ seed: s, path: p })); process.exit(0); }
}
console.log('none');
