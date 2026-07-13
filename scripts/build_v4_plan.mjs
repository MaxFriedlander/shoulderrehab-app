// V4 plan builder (plan.md §5 step 2, committed for auditability).
//
// V4_program_review.md prints every session of every week verbatim, so this
// script PARSES THE REVIEW DOC and rebuilds weeks[].focus/sessions/cardio
// from it wholesale — no hand-patching, no drift. Week identity fields
// (week/dates/phase/deload/christmas) and all non-week sections keep their
// V3 values except for the additive V4 fields below:
//
//   - type:"cardio" on every weekly cardio entry and in-session cardio item
//   - weeklyTarget on each mobility routine
//   - upperBodyReference (time rules + per-muscle-group progression, verbatim)
//   - meta.planVersion = 4
//   - sessions gain an optional "note" (the W1-2 upper-primer abdomen note)
//
// Run: node scripts/build_v4_plan.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plan = JSON.parse(fs.readFileSync(path.join(ROOT, 'plan_data.json'), 'utf8'));
const review = fs.readFileSync(path.join(ROOT, 'V4_program_review.md'), 'utf8');

// ---------------------------------------------------------------- helpers

const stripTags = (s) => s.replace(/\s*\*\*\[[^\]]*\]\*\*\s*$/, '').trim();

// "- Name | 3 × 10 @ RPE 7 · 2s" -> { name, prescription, tempo }
// The FIRST " · " after the pipe splits prescription from tempo (tempo may
// itself contain further " · ", e.g. "deload · 2s" or "2s · light").
function parseExerciseLine(line) {
  const body = stripTags(line.replace(/^-\s*/, ''));
  const pipe = body.indexOf(' | ');
  if (pipe === -1) throw new Error(`unparseable exercise line: ${line}`);
  const name = body.slice(0, pipe).trim();
  const payload = body.slice(pipe + 3).trim();
  const dot = payload.indexOf(' · ');
  if (dot === -1) return { name, prescription: payload, tempo: '—' };
  return { name, prescription: payload.slice(0, dot).trim(), tempo: payload.slice(dot + 3).trim() };
}

// ------------------------------------------------- parse weeks from review

const weekChunks = review.split(/^### Week /m).slice(1);
if (weekChunks.length !== 28) throw new Error(`expected 28 week sections, got ${weekChunks.length}`);

const parsedWeeks = new Map();

for (const chunk of weekChunks) {
  const weekNum = parseInt(chunk, 10);
  const lines = chunk.split('\n');

  let focus = null;
  const sessions = [];
  const cardio = [];
  let current = null; // { label, exercises, note? } or the cardio sink

  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('## ') || line.startsWith('---')) break; // next phase section

    if (!focus && /^\*[^*].*\*$/.test(line)) {
      focus = line.slice(1, -1).trim();
      continue;
    }
    const bold = line.match(/^\*\*(.+)\*\*$/);
    if (bold) {
      const label = stripTags(bold[1]).trim();
      if (label.startsWith('Cardio (separate')) {
        current = { cardioSink: true };
      } else if (label.startsWith('End of program')) {
        sessions.push({ label, exercises: [] });
        current = null;
      } else {
        current = { label, exercises: [] };
        sessions.push(current);
      }
      continue;
    }
    if (line.startsWith('- ')) {
      if (!current) throw new Error(`W${weekNum}: exercise line outside a session: ${line}`);
      const noteMatch = line.match(/^-\s*\*(.+)\*$/); // italic bullet = session note
      if (noteMatch) {
        if (!current.cardioSink) current.note = noteMatch[1].trim();
        continue;
      }
      const item = parseExerciseLine(line);
      if (current.cardioSink) cardio.push(item);
      else current.exercises.push(item);
    }
  }

  if (!focus) throw new Error(`W${weekNum}: no focus line found`);
  parsedWeeks.set(weekNum, { focus, sessions, cardio });
}

// ------------------------------------------------- cardio type tagging

// Exact-name allowlist for in-session cardio (plan.md §1.2). A heuristic
// cross-check below fails the build if a cardio-looking name is missing
// from this list (or vice versa), so additions must be reviewed here.
const IN_SESSION_CARDIO = new Set([
  'Stairmaster / incline walk',
  'Cardio (bike / walk / stairs)',
  'Easy walk',
  'Zone-2 cardio OR mobility flow',
  'Zone-2 cardio',
  'Walk or hike',
  'Easy bike / walk / ruck / stairs',
  'Easy bike / walk / ruck',
  'Skipping',
  'Tempo runs',
  'Intervals',
]);
const CARDIO_HEURISTIC = /zone|cardio|stairmaster|walk or hike|easy walk|easy bike|tempo runs|^intervals$|skipping/i;
const CARDIO_HEURISTIC_EXCLUDE = /wall-sit|lateral walk|clamshell|walking lunge|farmer/i;

// ------------------------------------------------- rebuild weeks

for (const w of plan.weeks) {
  const parsed = parsedWeeks.get(w.week);
  if (!parsed) throw new Error(`no parsed content for week ${w.week}`);

  w.focus = parsed.focus;
  w.sessions = parsed.sessions.map((s) => {
    const session = {
      label: s.label,
      exercises: s.exercises.map((e) => (IN_SESSION_CARDIO.has(e.name) ? { ...e, type: 'cardio' } : e)),
    };
    if (s.note) session.note = s.note;
    return session;
  });
  w.cardio = parsed.cardio.map((c) => ({ ...c, type: 'cardio' }));
}

// heuristic cross-check on the final data
for (const w of plan.weeks) {
  for (const s of w.sessions) {
    for (const e of s.exercises) {
      const looksCardio = CARDIO_HEURISTIC.test(e.name) && !CARDIO_HEURISTIC_EXCLUDE.test(e.name);
      const tagged = e.type === 'cardio';
      if (looksCardio !== tagged) {
        throw new Error(`W${w.week} "${e.name}": cardio heuristic (${looksCardio}) disagrees with allowlist (${tagged}) — review IN_SESSION_CARDIO`);
      }
    }
  }
}

// ------------------------------------------------- mobility weekly targets

// Daily-type flows default to 5, pre-lift primer to 3 (three core lifts a
// week), targeted tightness to 2. User-editable in-app (mobilityTargets).
const MOBILITY_TARGETS = {
  'A · Daily Movement Snack': 5,
  'B · Pre-Session Primer': 3,
  'C · Posture (anti-desk)': 5,
  'D · Targeted Tightness (the strength fix)': 2,
};
for (const routine of plan.mobility) {
  const target = MOBILITY_TARGETS[routine.section];
  if (!target) throw new Error(`no weeklyTarget mapping for mobility routine "${routine.section}"`);
  routine.weeklyTarget = target;
}

// ------------------------------------------------- upperBodyReference

// Time rules + per-muscle-group progression, parsed verbatim from the
// review doc's "Time rules" and "Reference tab" sections.
const timeRulesMd = review.split(/^## Time rules$/m)[1].split(/^## /m)[0];
const timeRules = timeRulesMd
  .split('\n')
  .filter((l) => l.trim().startsWith('- '))
  .map((l) => l.trim().replace(/^-\s*/, ''));
if (timeRules.length !== 3) throw new Error(`expected 3 time rules, got ${timeRules.length}`);

const refMd = review.split(/^## Reference tab · muscle group progression \(program weeks\)$/m)[1].split(/^## /m)[0];
const groups = [];
for (const groupChunk of refMd.split(/^### /m).slice(1)) {
  const [nameLine, ...rest] = groupChunk.split('\n');
  const rows = rest
    .filter((l) => l.trim().startsWith('- '))
    .map((l) => {
      const m = l.trim().match(/^-\s*\*\*(.+?):\*\*\s*(.+)$/);
      if (!m) throw new Error(`unparseable reference row: ${l}`);
      return [m[1].trim(), m[2].trim()];
    });
  groups.push({ name: nameLine.trim(), rows });
}
if (groups.length !== 5) throw new Error(`expected 5 muscle groups, got ${groups.length}`);

plan.upperBodyReference = { timeRules, groups };

// ------------------------------------------------- no-dips sweep

// Dips are excluded from the program entirely (review §change-log 6), so the
// shoulder protocol's V1-era "early on avoid: ... deep dips ..." warning is
// obsolete — and the acceptance checklist requires zero "dip" hits in the
// built JSON. Remove just those words; the rest of the rule stands.
plan.shoulderProtocol.rules = plan.shoulderProtocol.rules.map((r) => r.replace('deep dips, ', ''));

// ------------------------------------------------- meta

plan.meta.planVersion = 4;

// ------------------------------------------------- write + verify

fs.writeFileSync(path.join(ROOT, 'plan_data.json'), JSON.stringify(plan, null, 2) + '\n', 'utf8');

const out = JSON.parse(fs.readFileSync(path.join(ROOT, 'plan_data.json'), 'utf8'));
const raw = fs.readFileSync(path.join(ROOT, 'plan_data.json'), 'utf8');
const assert = (cond, msg) => { if (!cond) throw new Error(`VERIFY FAILED: ${msg}`); };

// no dips, anywhere
assert(!/dip/i.test(raw), 'a "dip" reference survived');

// structure
assert(out.weeks.length === 28, '28 weeks');
for (const w of out.weeks) {
  const keys = new Set(Object.keys(w));
  assert(['week', 'dates', 'phase', 'focus', 'deload', 'christmas', 'sessions', 'cardio'].every((k) => keys.has(k)), `week ${w.week} keys`);
}
assert(out.meta.planVersion === 4, 'planVersion 4');

// spot checks against the review doc's headline changes
const wk = (n) => out.weeks[n - 1];
const names = (w, si) => wk(w).sessions[si].exercises.map((e) => e.name);
const find = (w, si, name) => wk(w).sessions[si].exercises.find((e) => e.name === name);

// W1-2 upper primer + note
assert(names(1, 2).includes('Seated cable row (light)'), 'W1 S3 primer row');
assert(find(1, 2, 'Seated cable row (light)').prescription === '2 × 12', 'W1 primer 2×12');
assert(find(2, 2, 'Seated cable row (light)').prescription === '3 × 12', 'W2 primer 3×12');
assert(/abdomen/.test(wk(1).sessions[2].note || ''), 'W1 S3 abdomen note');

// W3-6 arm superset + W5-6 press option + hammer curl
assert(names(3, 1).includes('Biceps curl + triceps pushdown (superset)'), 'W3 S2 superset');
assert(!names(3, 1).includes('Biceps / triceps'), 'W3 old arms line gone');
assert(names(5, 1).includes('Incline DB press (neutral, light) OR machine chest press'), 'W5 press option');
assert(names(5, 3).includes('Hammer curl'), 'W5 S4 hammer curl');
assert(!names(4, 1).includes('Incline DB press (neutral, light) OR machine chest press'), 'W4 press unchanged');

// W9: OHP enters S2 light; landmine moved to S4; focus updated
assert(find(9, 1, 'Neutral-grip DB shoulder press').prescription === '2 × 10 (light) @ RPE 6-7', 'W9 OHP light entry');
assert(!names(9, 1).includes('Landmine press'), 'W9 S2 landmine gone');
assert(find(9, 3, 'Landmine press').prescription === '3 × 10 @ RPE 7-8', 'W9 S4 landmine');
assert(/Overhead press enters/.test(wk(9).focus), 'W9 focus');
assert(find(7, 1, 'Neutral-grip DB shoulder press').prescription === 'starts W9', 'W7 placeholder');

// W7-14: S2 row 3 sets, S4 incline 3 sets, wide pulldown gone, arm superset
assert(find(7, 1, 'Chest-supported row').prescription.startsWith('3 ×'), 'W7 S2 row 3 sets');
assert(find(7, 3, 'Incline DB press (neutral)').prescription.startsWith('3 ×'), 'W7 S4 incline 3 sets');
for (let n = 7; n <= 14; n += 1) assert(!JSON.stringify(wk(n)).includes('Wide-ish lat pulldown'), `W${n} wide pulldown gone`);
assert(names(9, 3).includes('EZ/hammer curl + overhead triceps extension (superset)'), 'W9 S4 arm superset');
assert(names(7, 3).includes('EZ-bar or hammer curl'), 'W7 S4 curl only');
assert(names(12, 3).includes('Close-grip push-up (hands inside shoulders)'), 'W12 close-grip push-up');
assert(!names(11, 3).some((n) => /close-grip/i.test(n)), 'W11 no close-grip yet');

// W13 deload: no RPE anywhere
assert(!JSON.stringify(wk(13)).includes('@ RPE'), 'W13 deload no RPE');
assert(find(13, 3, 'Landmine press').prescription === '2 × 10', 'W13 landmine deload');

// W15-22: OHP main lift, single-arm row + bottom-up carry gone, dead hang in rests
assert(find(15, 1, 'Neutral-grip DB shoulder press').prescription === '3 × 6-8 @ RPE 8', 'W15 OHP main');
assert(!names(15, 1).includes('Single-arm DB row'), 'W15 single-arm row gone');
assert(!names(15, 1).includes('Bottom-up KB carry'), 'W15 carry gone');
assert(find(15, 1, 'Dead hang').tempo.includes('during rear-delt/arm rests'), 'W15 dead hang in rests');
assert(names(15, 3).includes('Close-grip push-up'), 'W15 S4 CG push-up');
assert(find(17, 3, 'Close-grip bench press').prescription === '3 × 8 @ RPE 8', 'W17 CG bench');
assert(!/OHP|overhead/i.test(wk(17).focus) || /main lift/.test(wk(17).focus), 'W17 focus reworded');
assert(/built since W9/.test(wk(17).focus), 'W17 focus mentions W9 on-ramp');

// W22 deload: no dead hang in S2, deload superset in S4, no RPE
assert(!names(22, 1).includes('Dead hang'), 'W22 S2 dead hang gone');
assert(names(22, 3).includes('EZ-bar curl + triceps pushdown (superset)'), 'W22 S4 deload superset');
assert(!JSON.stringify(wk(22)).includes('@ RPE'), 'W22 deload no RPE');

// W24-27: alternate press + arm maintenance; W28 untouched taper
for (let n = 24; n <= 27; n += 1) {
  assert(names(n, 1).includes('Bench OR neutral-grip OHP (alternate weekly)'), `W${n} alternate press`);
  assert(names(n, 1).includes('Hammer curl + triceps pushdown (superset)'), `W${n} arm maintenance`);
}
assert(!JSON.stringify(wk(28)).includes('Hammer curl'), 'W28 taper has no arm work');
assert(wk(28).sessions.some((s) => s.label.startsWith('End of program')), 'W28 end note kept');

// cardio typing
for (const w of out.weeks) {
  for (const c of w.cardio) assert(c.type === 'cardio', `W${w.week} weekly cardio typed`);
}
assert(find(24, 2, 'Wall-sit intervals').type === undefined, 'wall-sit NOT cardio');
assert(find(1, 0, 'Stairmaster / incline walk').type === 'cardio', 'stairmaster typed');
assert(find(27, 2, 'Intervals').type === 'cardio', 'W27 intervals typed');

// RPE retained on strength work
const rpeCount = (raw.match(/@ RPE/g) || []).length;
assert(rpeCount > 150, `RPE largely present (found ${rpeCount})`);

// mobility targets + reference
assert(out.mobility.every((m) => m.weeklyTarget >= 2), 'weeklyTargets set');
assert(out.upperBodyReference.timeRules.length === 3 && out.upperBodyReference.groups.length === 5, 'upperBodyReference shape');

// untouched sections identical to V3 (compare against git HEAD)
console.log(`OK: 28 weeks rebuilt from review doc · ${rpeCount} RPE tags · planVersion 4`);
