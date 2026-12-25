import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const COUNTRIES = ['US','GB','ES','BR','FR','DE','IN','JP','MX','AR','IT','CA','AU','NL','SE'];
const LANGS = ['en','es','pt','fr'];
const HABITS = ['casual','regular','hardcore'];
const PHONES = ['low','mid','high'];
const SOURCES = ['friend','store','tiktok','reddit','ranking','none'];
const PATIENCE = ['low','med','high'];

function h(seed, i, tag) {
  const buf = crypto.createHash('sha256').update(`${seed}|${i}|${tag}`).digest();
  return buf.readUInt32BE(0) / 0xffffffff;
}

export function generateCohort(count, startId = 1, seed = 'VEIN-COHORT-V1') {
  const out = [];
  for (let i = 0; i < count; i++) {
    const n = startId + i;
    const age = 12 + Math.floor(h(seed, n, 'age') * 54);
    const country = COUNTRIES[Math.floor(h(seed, n, 'country') * COUNTRIES.length)];
    const language = LANGS[Math.floor(h(seed, n, 'lang') * LANGS.length)];
    const habit = HABITS[Math.floor(h(seed, n, 'habit') * HABITS.length)];
    const patience = PATIENCE[Math.floor(h(seed, n, 'patience') * PATIENCE.length)];
    const phone = PHONES[Math.floor(h(seed, n, 'phone') * PHONES.length)];
    const source = SOURCES[Math.floor(h(seed, n, 'source') * SOURCES.length)];
    // skill 0..4: first-timer to expert, biased by habit and source
    let skill = 0;
    if (habit === 'regular') skill += 1;
    if (habit === 'hardcore') skill += 2;
    if (source === 'reddit' || source === 'ranking') skill += 1;
    if (age < 18) skill = Math.max(0, skill - 1);
    if (patience === 'low') skill = Math.max(0, skill - 1);
    skill = Math.min(4, skill);
    out.push({ id: `P${String(n).padStart(4,'0')}`, age, country, language, habit, patience, phone, source, skill });
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const count = Number(process.argv[2] || 200);
  const startId = Number(process.argv[3] || 1);
  const outPath = process.argv[4] || path.join(__dirname, `cohort_${count}.json`);
  const cohort = generateCohort(count, startId);
  fs.writeFileSync(outPath, JSON.stringify(cohort, null, 2));
  console.log('wrote', cohort.length, 'players to', outPath);
}
