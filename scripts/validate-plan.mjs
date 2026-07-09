// CI guard for plan_data.json (§E7): hard failures for structural breaks,
// warnings (not failures) for cue-coverage gaps.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plan = JSON.parse(fs.readFileSync(path.join(ROOT, 'plan_data.json'), 'utf8'));

let failed = false;
const fail = (msg) => { failed = true; console.error(`FAIL  ${msg}`); };
const warn = (msg) => console.warn(`warn  ${msg}`);

// Every week has ≥3 sessions
for (const w of plan.weeks) {
  const real = w.sessions.filter((s) => (s.exercises || []).length > 0);
  if (real.length < 3) fail(`week ${w.week} has ${real.length} non-empty sessions (<3)`);
}

// Phases cover weeks 1–28
const covered = new Set(plan.weeks.map((w) => w.phase));
for (const p of plan.phases) {
  if (!covered.has(p.id)) fail(`phase ${p.id} (${p.name}) has no weeks`);
}
for (let n = 1; n <= 28; n += 1) {
  const w = plan.weeks.find((x) => x.week === n);
  if (!w) { fail(`week ${n} missing`); continue; }
  if (!plan.phases.some((p) => p.id === w.phase)) fail(`week ${n} references unknown phase ${w.phase}`);
}

// Cue coverage warnings: session exercises that aren't cardio/mobility/rehab
// and have neither an exerciseCues entry nor homeSwaps coverage.
const NON_LIFT = /primer|mobility|cardio|walk|hike|bike|stairs|stairmaster|rehab|isometric|iso\b|skipping|zone|flow|circuit|intervals?$/i;
const cues = plan.exerciseCues || {};
const swaps = plan.homeSwaps || {};
const missing = new Set();
for (const w of plan.weeks) {
  for (const s of w.sessions) {
    for (const e of s.exercises || []) {
      if (NON_LIFT.test(e.name)) continue;
      if (cues[e.name] || swaps[e.name]) continue;
      missing.add(e.name);
    }
  }
}
for (const name of [...missing].sort()) warn(`no cue/homeSwap coverage: ${name}`);

if (failed) {
  console.error('plan_data.json validation FAILED');
  process.exit(1);
}
console.log(`plan_data.json OK (${plan.weeks.length} weeks, ${plan.phases.length} phases, ${missing.size} cue warnings)`);
