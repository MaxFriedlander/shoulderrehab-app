// V5 reschedule (committed for auditability, matches the build_v4_plan.mjs
// pattern). Moves the program start to Mon 3 Aug 2026 and inserts a
// no-sessions holiday rest week, per the approved migration plan:
//
//   - Weeks 1-21 (old numbering) carry over verbatim, just re-dated.
//   - A new zero-session "rest" week is inserted at calendar position 22
//     (w/c 28 Dec 2026) — Option A: an insertion, not a replacement, so
//     everything from old-W22 onward shifts one calendar week later.
//   - Old W22 (deload) -> new position 23.
//   - Old W23 (the Christmas-flavoured easy week) -> new position 24; loses
//     its christmas flag/copy since the real holiday is now the rest week.
//   - Old W24 -> new position 25, old W25 -> new position 26.
//   - Old W26 is DROPPED (superseded — see below).
//   - Old W27 (explicitly "Peak week") becomes the new FINAL week, position
//     27, so the program finishes at peak intensity rather than on old W26's
//     lesser build-up content ("fold peak work forward").
//   - Old W28 (taper) is DROPPED entirely — no taper, finish hard.
//
// Phase boundaries are recomputed to stay contiguous: the rest week nests
// inside Phase 3's new span (15-23) alongside the old-W22 deload, rather
// than Phase 4, so no phase is interrupted by a week of a different phase.
//
// A handful of top-level reference strings (upperBodyReference,
// nutrition.sequence, shoulderProtocol) embed OLD week numbers as
// cross-references (e.g. "explosive (W25+)" for when med-ball throws
// start). Anything referencing old-W22 or later is renumbered to match
// its new position so the plan stays internally consistent; nothing about
// WHAT is prescribed changes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PATH = path.join(ROOT, 'plan_data.json');
const plan = JSON.parse(fs.readFileSync(PATH, 'utf8'));

const NEW_START = '2026-08-03';

function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return dt;
}

const DAY_MONTH = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

// weeks[].dates format: "DD Mon – DD Mon" (zero-padded day, day-then-month).
function weekDateStr(position) {
  const start = addDays(NEW_START, (position - 1) * 7);
  const end = addDays(NEW_START, (position - 1) * 7 + 6);
  const fmt = (dt) => `${String(dt.getDate()).padStart(2, '0')} ${DAY_MONTH[dt.getMonth()]}`;
  return `${fmt(start)} – ${fmt(end)}`;
}

// phases[].dates format: "Mon D – Mon D" (month-then-day, no zero-pad).
function phaseDateStr(startPosition, endPosition) {
  const start = addDays(NEW_START, (startPosition - 1) * 7);
  const end = addDays(NEW_START, (endPosition - 1) * 7 + 6);
  const fmt = (dt) => `${DAY_MONTH[dt.getMonth()]} ${dt.getDate()}`;
  return `${fmt(start)} – ${fmt(end)}`;
}

function getOldWeek(n) {
  const w = plan.weeks.find((x) => x.week === n);
  if (!w) throw new Error(`old week ${n} not found`);
  return JSON.parse(JSON.stringify(w));
}

// ---------------------------------------------------------------- weeks[]

const newWeeks = [];

// Positions 1-21: old weeks 1-21, unchanged content.
for (let n = 1; n <= 21; n += 1) {
  const w = getOldWeek(n);
  w.week = n;
  newWeeks.push(w);
}

// Position 22: the new rest week.
newWeeks.push({
  week: 22,
  dates: null, // filled below
  phase: 3,
  focus: 'Holiday break — no structured sessions.',
  deload: false,
  christmas: false,
  rest: true,
  sessions: [],
  cardio: [],
});

// Position 23: old W22 (deload) — fix its own focus text, which literally
// said "pre-Christmas"; it now lands 4-10 Jan, AFTER the holiday rest week.
{
  const w = getOldWeek(22);
  w.week = 23;
  const before = w.focus;
  w.focus = w.focus.replace('DELOAD pre-Christmas.', 'DELOAD after the break.');
  console.log(`  W22 (deload) focus: "${before}" -> "${w.focus}"`);
  newWeeks.push(w);
}

// Position 24: old W23 — keep content, drop the Christmas flag/copy since
// the real holiday is now the rest week at position 22.
{
  const w = getOldWeek(23);
  w.week = 24;
  w.christmas = false;
  const before = w.focus;
  w.focus = w.focus.replace(/^Christmas\s*—\s*/i, '').trim();
  w.focus = w.focus.charAt(0).toUpperCase() + w.focus.slice(1);
  console.log(`  W23 focus reworded: "${before}" -> "${w.focus}"`);
  newWeeks.push(w);
}

// Position 25: old W24 — fix the embedded "starts W25" gate text (med-ball
// throws now actually start at new position 26, not 25).
{
  const w = getOldWeek(24);
  w.week = 25;
  for (const s of w.sessions) {
    for (const e of s.exercises) {
      if (e.name === 'Med-ball chest/rotational throw') {
        const beforeP = e.prescription, beforeT = e.tempo;
        e.prescription = e.prescription.replace('W25', 'W26');
        e.tempo = e.tempo.replace('W25', 'W26');
        console.log(`  W24 med-ball gate: "${beforeP} | ${beforeT}" -> "${e.prescription} | ${e.tempo}"`);
      }
    }
  }
  newWeeks.push(w);
}

// Position 26: old W25 (med-ball throws actually begin here now).
{
  const w = getOldWeek(25);
  w.week = 26;
  newWeeks.push(w);
}

// Position 27: old W27's content becomes the FINAL week (peak, folded
// forward). Old W26 and old W28 are dropped entirely.
{
  const w = getOldWeek(27);
  w.week = 27;
  newWeeks.push(w);
}

// Recompute every week's calendar dates from its final position.
newWeeks.forEach((w, i) => { w.dates = weekDateStr(i + 1); });

plan.weeks = newWeeks;

// ---------------------------------------------------------------- phases[]

// phase0 "1-2", phase1 "3-6", phase2 "7-14" are unchanged ranges (positions
// 1-14 map 1:1 to old 1-14) — only their calendar dates shift.
plan.phases[0].dates = phaseDateStr(1, 2);
plan.phases[1].dates = phaseDateStr(3, 6);
plan.phases[2].dates = phaseDateStr(7, 14);

// phase3 grows to absorb the rest week + the shifted old-W22 deload.
plan.phases[3].weeks = '15–23';
plan.phases[3].dates = phaseDateStr(15, 23);

// phase4 shrinks: old W23-28 (6 weeks) -> new positions 24-27 (4 weeks).
plan.phases[4].weeks = '24–27';
plan.phases[4].dates = phaseDateStr(24, 27);
{
  const before = plan.phases[4].summary;
  plan.phases[4].summary = plan.phases[4].summary.replace(
    'Taper into the trip fit, leaner, pain-free.',
    'Finishes at peak intensity, leaner, pain-free.'
  );
  console.log(`  Phase 4 summary: "${before}" -> "${plan.phases[4].summary}"`);
}

// ---------------------------------------------------------------- meta

plan.meta.startDate = NEW_START;
plan.meta.subtitle = 'Aug 2026 → Feb 2027';
plan.meta.planVersion = 5;

// ---------------------------------------------------------------- cross-references (old W22+)

// nutrition.sequence: the diet break is now the rest week itself (W22),
// not old-W23's "Christmas" label.
{
  const i = plan.nutrition.sequence.findIndex((s) => s.startsWith('Christmas (W23)'));
  if (i === -1) throw new Error('nutrition.sequence: Christmas (W23) line not found');
  const before = plan.nutrition.sequence[i];
  plan.nutrition.sequence[i] = 'Holiday rest week (W22, w/c 28 Dec): diet break at maintenance.';
  console.log(`  nutrition.sequence: "${before}" -> "${plan.nutrition.sequence[i]}"`);
}

// shoulderProtocol stage 4: med-ball throw gate text (W25 -> W26).
{
  const stage4 = plan.shoulderProtocol.stages.find((s) => s.stage === 4);
  const item = stage4.items.find((it) => it[0] === 'Med-ball throws');
  const before = item[2];
  item[2] = item[2].replace('W25', 'W26');
  console.log(`  shoulderProtocol stage 4 "Med-ball throws" tempo: "${before}" -> "${item[2]}"`);
}

// upperBodyReference: every row keyed to the old phase3/phase4 spans.
const REF_RENAMES = [
  ['W15-22', 'W15-23'],
  ['W17-22', 'W17-23'],
  ['W23-28', 'W24-27'],
  ['med-ball throws W25+', 'med-ball throws W26+'],
  ['explosive throws W25+', 'explosive throws W26+'],
];
let refEdits = 0;
for (const group of plan.upperBodyReference.groups) {
  for (const row of group.rows) {
    for (const [from, to] of REF_RENAMES) {
      if (row[0] === from) { row[0] = to; refEdits += 1; }
      if (row[1].includes(from)) { row[1] = row[1].replace(from, to); refEdits += 1; }
    }
  }
}
console.log(`  upperBodyReference: ${refEdits} range/gate strings renumbered`);

// ---------------------------------------------------------------- write + verify

fs.writeFileSync(PATH, JSON.stringify(plan, null, 2) + '\n', 'utf8');

const out = JSON.parse(fs.readFileSync(PATH, 'utf8'));
const assert = (cond, msg) => { if (!cond) throw new Error(`VERIFY FAILED: ${msg}`); };

assert(out.weeks.length === 27, `expected 27 weeks, got ${out.weeks.length}`);
assert(out.meta.startDate === NEW_START, 'startDate');
assert(out.meta.planVersion === 5, 'planVersion');
assert(out.weeks[0].week === 1 && out.weeks[0].dates === '03 Aug – 09 Aug', 'week 1 date');
assert(out.weeks[26].week === 27, 'final week is position 27');
assert(out.weeks[26].dates === '01 Feb – 07 Feb', 'final week date');
assert(out.weeks[26].focus === 'Peak week. Strength + power + engine together. Sharp, not fried.', 'final week is peak, not taper');
assert(!out.weeks[26].sessions.some((s) => /taper/i.test(s.label)), 'no taper labels in final week');
const rest = out.weeks[21];
assert(rest.week === 22 && rest.rest === true && rest.sessions.length === 0 && rest.cardio.length === 0, 'rest week shape');
assert(rest.dates === '28 Dec – 03 Jan', 'rest week date');
assert(out.weeks[22].week === 23 && out.weeks[22].deload === true, 'deload now at position 23');
assert(out.weeks[22].dates === '04 Jan – 10 Jan', 'deload date');
assert(!/pre-christmas/i.test(out.weeks[22].focus), 'W22 deload focus no longer says pre-Christmas');
assert(out.weeks[12].week === 13 && out.weeks[12].deload === true, 'W13 deload untouched');
assert(out.weeks[23].christmas === false && !/christmas/i.test(out.weeks[23].focus), 'old W23 christmas stripped');
assert(out.phases[3].weeks === '15–23' && out.phases[4].weeks === '24–27', 'phase ranges');
assert(!/taper/i.test(out.phases[4].summary), 'phase4 summary no longer mentions taper');
assert(!JSON.stringify(out).includes('W25+') && !JSON.stringify(out).includes('starts W25'), 'no stale W25 references remain');
// weeks 1-6 byte-identical in content (ignore the `dates`/`week` fields which are expected to change)
{
  const orig = JSON.parse(fs.readFileSync(path.join(ROOT, '.git-orig-plan-data.json'), 'utf8'));
  for (let n = 1; n <= 6; n += 1) {
    const o = { ...orig.weeks[n - 1] };
    const w = { ...out.weeks[n - 1] };
    delete o.dates; delete w.dates;
    assert(JSON.stringify(o) === JSON.stringify(w), `week ${n} content changed`);
  }
}

console.log(`\nOK: ${out.weeks.length} weeks, start ${out.meta.startDate}, plan v${out.meta.planVersion}, final week dated ${out.weeks[26].dates}`);
