// User data: the only thing that gets written or persisted by this app.
// Lives in localStorage as a single JSON blob. Program data (plan_data.json)
// is never touched here.
//
// The schema only ever grows ADDITIVELY — migrate() must load any v1/v2
// blob with zero loss. v2 added per-set `done`, `shoulderChecks`,
// `meta.restTimerSeconds`, `meta.lastExportDate`. v3 adds `kneeChecks`,
// `meta.equipmentMode/restOverrides/soundOn/sessionViewMode`, session
// `startedAt`, and dated cardio/mobility ticks — legacy boolean ticks are
// still read as done-with-unknown-date and are never rewritten.

import { uid } from './utils.js';
import { showToast } from './toast.js';
import { getWeek } from './planData.js';

const STORAGE_KEY = 'rft.userdata.v1';
// Version history: 1 = v1–v3 app releases (shape-fill only migrations).
// 2 = V4: mobility moves from per-item boolean ticks (weekMobility) to
// per-routine integer tallies (mobilityLog). Versioned migrations below run
// exactly once, gated on the stored schemaVersion.
const SCHEMA_VERSION = 2;

function emptyData() {
  return {
    schemaVersion: SCHEMA_VERSION,
    sessionLogs: {},    // key: `${week}_${sessionIndex}` -> session log
    weekMobility: {},   // LEGACY (schema 1): `${week}` -> { `${sectionIndex}_${itemIndex}`: bool | {done,date} }
    mobilityLog: {},    // schema 2+: `${week}` -> { `${routineId}`: count }
    checkins: [],       // array of check-in entries, newest last
    shoulderChecks: [], // post-session pain checks: { id, date, week, sessionIndex, pain }
    kneeChecks: [],     // same shape as shoulderChecks
    meta: {
      lastOpenedWeek: null,
      restTimerSeconds: 90,
      lastExportDate: null,
      equipmentMode: 'gym',    // 'gym' | 'home'
      restOverrides: {},       // exerciseName -> seconds
      soundOn: true,
      sessionViewMode: 'list', // 'list' | 'focus'
    },
  };
}

// Shape-fill: idempotent, runs on every load, only adds missing keys with
// defaults. Never destructive — any v1/v2/v3 blob loads with zero loss.
function migrate(data) {
  if (!data || typeof data !== 'object') return emptyData();
  const base = emptyData();
  const out = {
    ...base,
    ...data,
    sessionLogs: data.sessionLogs || {},
    weekMobility: data.weekMobility || {},
    mobilityLog: data.mobilityLog || {},
    checkins: Array.isArray(data.checkins) ? data.checkins : [],
    shoulderChecks: Array.isArray(data.shoulderChecks) ? data.shoulderChecks : [],
    kneeChecks: Array.isArray(data.kneeChecks) ? data.kneeChecks : [],
    meta: { ...base.meta, ...(data.meta || {}) },
    schemaVersion: typeof data.schemaVersion === 'number' ? data.schemaVersion : 1,
  };
  return runVersionedMigrations(out);
}

// Versioned migrations: each step runs exactly once per device, gated on
// schemaVersion, then stamps the new version. Rollbacks never run these
// backwards — old app code simply ignores the new keys.
function runVersionedMigrations(data) {
  if (data.schemaVersion < 2) {
    // V4 mobility migration: the v1–v3 UI stored a boolean per ITEM within
    // each mobility routine (`sec_item` keys); ticking any item meant "did
    // some of this routine this week". The V4 tally counts whole-routine
    // completions, so a routine with any truthy tick maps to count 1
    // (per plan.md: true → 1, false/absent → 0). weekMobility is kept
    // untouched as history; only mobilityLog is read going forward.
    const log = {};
    for (const [week, ticks] of Object.entries(data.weekMobility || {})) {
      for (const [key, tick] of Object.entries(ticks || {})) {
        if (!tick) continue;
        const routineId = String(key).split('_')[0];
        if (!log[week]) log[week] = {};
        log[week][routineId] = Math.max(log[week][routineId] || 0, 1);
      }
    }
    data.mobilityLog = { ...log, ...data.mobilityLog };
    data.schemaVersion = 2;
  }
  return data;
}

let data = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData();
    return migrate(JSON.parse(raw));
  } catch (err) {
    console.error('Failed to load user data, starting fresh.', err);
    return emptyData();
  }
}

function writeNow() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.error('Failed to save user data.', err);
    showToast('Saving failed — device storage may be full. Export a backup now.', { type: 'error' });
  }
}

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeNow, 150);
}

// The debounce means a save can be pending when the user backgrounds the
// PWA (very common mid-workout: log a set, pocket the phone). iOS may kill
// the page before the timeout fires, so flush synchronously on hide.
function flushNow() {
  clearTimeout(saveTimer);
  writeNow();
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushNow();
  });
}

function notifyListeners(extra) {
  for (const fn of listeners) fn(data, extra);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function touch() {
  persist();
  notifyListeners();
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function sessionKey(week, sessionIndex) {
  return `${week}_${sessionIndex}`;
}

export function getSessionLog(week, sessionIndex) {
  return data.sessionLogs[sessionKey(week, sessionIndex)] || null;
}

function ensureSessionLog(week, sessionIndex, sessionLabel) {
  const key = sessionKey(week, sessionIndex);
  if (!data.sessionLogs[key]) {
    data.sessionLogs[key] = {
      week,
      sessionIndex,
      sessionLabel,
      done: false,
      completedDate: null,
      startedAt: null,
      exercises: {},
      cardio: {},
      updatedAt: new Date().toISOString(),
    };
  }
  return data.sessionLogs[key];
}

// Set once, the first time any set in the session is marked done; never
// overwritten, so it always reflects the true start of the workout.
export function setSessionStartedAt(week, sessionIndex, sessionLabel, iso) {
  const log = ensureSessionLog(week, sessionIndex, sessionLabel);
  if (!log.startedAt) {
    log.startedAt = iso;
    touch();
  }
  return log.startedAt;
}

export function updateExerciseLog(week, sessionIndex, sessionLabel, exerciseName, updater) {
  const log = ensureSessionLog(week, sessionIndex, sessionLabel);
  const existing = log.exercises[exerciseName] || { sets: [], done: false, notes: '' };
  const updated = updater(existing);
  log.exercises[exerciseName] = updated;
  log.updatedAt = new Date().toISOString();
  touch();
  return updated;
}

// prefill lets the session view seed the new set with the previous set's
// weight/reps — the values are stored immediately, they're real data.
export function addSet(week, sessionIndex, sessionLabel, exerciseName, prefill = {}) {
  return updateExerciseLog(week, sessionIndex, sessionLabel, exerciseName, (ex) => ({
    ...ex,
    sets: [...ex.sets, {
      id: uid(),
      weight: prefill.weight ?? '',
      reps: prefill.reps ?? '',
      rpe: '',
      notes: '',
      done: false,
    }],
  }));
}

export function updateSet(week, sessionIndex, sessionLabel, exerciseName, setId, patch) {
  return updateExerciseLog(week, sessionIndex, sessionLabel, exerciseName, (ex) => ({
    ...ex,
    sets: ex.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)),
  }));
}

export function removeSet(week, sessionIndex, sessionLabel, exerciseName, setId) {
  return updateExerciseLog(week, sessionIndex, sessionLabel, exerciseName, (ex) => ({
    ...ex,
    sets: ex.sets.filter((s) => s.id !== setId),
  }));
}

export function setExerciseDone(week, sessionIndex, sessionLabel, exerciseName, done) {
  return updateExerciseLog(week, sessionIndex, sessionLabel, exerciseName, (ex) => ({ ...ex, done }));
}

export function setExerciseNotes(week, sessionIndex, sessionLabel, exerciseName, notes) {
  return updateExerciseLog(week, sessionIndex, sessionLabel, exerciseName, (ex) => ({ ...ex, notes }));
}

export function setSessionDone(week, sessionIndex, sessionLabel, done) {
  const log = ensureSessionLog(week, sessionIndex, sessionLabel);
  log.done = done;
  log.completedDate = done ? todayISO() : null;
  log.updatedAt = new Date().toISOString();
  touch();
  return log;
}

// v3: ticks store {done:true, date} so the daily heatmap can place them.
// Legacy boolean `true` values are left untouched and read as done (the
// heatmap just can't date them). V4: the tick object also carries the
// cardio log fields ({duration, distanceOrLevel}), so toggling done must
// MERGE, never overwrite.
export function setCardioDone(week, cardioIndex, done) {
  const key = String(week);
  if (!data.sessionLogs[`cardio_${key}`]) {
    data.sessionLogs[`cardio_${key}`] = { week, cardio: {} };
  }
  const cur = data.sessionLogs[`cardio_${key}`].cardio[cardioIndex];
  const base = cur && typeof cur === 'object' ? cur : {};
  data.sessionLogs[`cardio_${key}`].cardio[cardioIndex] = {
    ...base,
    done: !!done,
    date: done ? (base.date || todayISO()) : base.date,
  };
  touch();
}

export function getCardioTicks(week) {
  return (data.sessionLogs[`cardio_${week}`] || {}).cardio || {};
}

// True for legacy boolean ticks and V4 tick objects alike.
export function cardioTickDone(tick) {
  return tick === true || !!(tick && typeof tick === 'object' && tick.done);
}

// V4 §4: duration/distance logging on a weekly cardio slot.
export function updateWeeklyCardioLog(week, cardioIndex, patch) {
  const key = String(week);
  if (!data.sessionLogs[`cardio_${key}`]) {
    data.sessionLogs[`cardio_${key}`] = { week, cardio: {} };
  }
  const cur = data.sessionLogs[`cardio_${key}`].cardio[cardioIndex];
  const base = cur === true ? { done: true } : (cur && typeof cur === 'object' ? cur : {});
  data.sessionLogs[`cardio_${key}`].cardio[cardioIndex] = { ...base, ...patch, date: base.date || todayISO() };
  touch();
}

// V4 §4: duration/distance logging on an in-session cardio exercise —
// stored on the same name-keyed exercise entry as strength logs (old
// strength-style sets on these items are left untouched; cardio history
// simply reads the new fields).
export function setCardioExerciseLog(week, sessionIndex, sessionLabel, exerciseName, patch) {
  return updateExerciseLog(week, sessionIndex, sessionLabel, exerciseName, (ex) => ({
    ...ex,
    ...patch,
    date: ex.date || todayISO(),
  }));
}

// All previous duration logs for a cardio exercise name, session + weekly
// slots alike, oldest first: [{week, duration, distanceOrLevel, date}].
export function getCardioHistory(exerciseName) {
  const out = [];
  for (const log of Object.values(data.sessionLogs)) {
    if (!log || log.week == null || log.sessionIndex == null || !log.exercises) continue;
    const ex = log.exercises[exerciseName];
    if (ex && ex.duration != null && ex.duration !== '') {
      out.push({ week: log.week, sessionIndex: log.sessionIndex, duration: ex.duration, distanceOrLevel: ex.distanceOrLevel || '', date: ex.date || null });
    }
  }
  out.sort((a, b) => (a.week - b.week) || (a.sessionIndex - b.sessionIndex));
  return out;
}

// Bound derived from the plan so weeks with a 5th session count correctly.
// Falls back to 4 if the plan isn't loaded (e.g. unit tests on the store).
export function countSessionsDoneForWeek(week) {
  let bound = 4;
  try {
    const w = getWeek(week);
    if (w && w.sessions) bound = w.sessions.length;
  } catch {
    // plan not loaded — keep fallback
  }
  let count = 0;
  for (let i = 0; i < bound; i += 1) {
    const log = getSessionLog(week, i);
    if (log && log.done) count += 1;
  }
  return count;
}

export function setMobilityTick(week, sectionIndex, itemIndex, done) {
  const key = String(week);
  if (!data.weekMobility[key]) data.weekMobility[key] = {};
  data.weekMobility[key][`${sectionIndex}_${itemIndex}`] = done ? { done: true, date: todayISO() } : false;
  touch();
}

export function getMobilityTicks(week) {
  return data.weekMobility[String(week)] || {};
}

// --- Mobility weekly tallies (V4, schema 2) ---
// Counts are per program week and per routine; past weeks keep their counts
// (the "reset" at a week boundary is just reading a fresh week's bucket).

export function getMobilityCount(week, routineId) {
  const weekLog = data.mobilityLog[String(week)] || {};
  return weekLog[String(routineId)] || 0;
}

export function getMobilityLogForWeek(week) {
  return data.mobilityLog[String(week)] || {};
}

export function incrementMobilityCount(week, routineId, delta = 1) {
  const key = String(week);
  if (!data.mobilityLog[key]) data.mobilityLog[key] = {};
  const next = Math.max(0, (data.mobilityLog[key][String(routineId)] || 0) + delta);
  data.mobilityLog[key][String(routineId)] = next;
  touch();
  return next;
}

// --- Mobility targets (V4) ---
// User-edited weekly targets live in their own localStorage key and shadow
// the plan's weeklyTarget values (same override philosophy as planOverrides,
// simpler shape: { routineId: n }).

const MOBILITY_TARGETS_KEY = 'mobilityTargets';

function readMobilityTargets() {
  try {
    return JSON.parse(localStorage.getItem(MOBILITY_TARGETS_KEY)) || {};
  } catch {
    return {};
  }
}

export function getMobilityTarget(routineId, planDefault = 3) {
  const t = readMobilityTargets()[String(routineId)];
  return Number.isFinite(t) && t > 0 ? t : planDefault;
}

export function setMobilityTarget(routineId, target) {
  const targets = readMobilityTargets();
  if (target == null) {
    delete targets[String(routineId)];
  } else {
    targets[String(routineId)] = target;
  }
  try {
    localStorage.setItem(MOBILITY_TARGETS_KEY, JSON.stringify(targets));
  } catch (err) {
    console.error('Failed to save mobility targets.', err);
  }
  notifyListeners();
}

export function exportMobilityTargets() {
  return readMobilityTargets();
}

export function importMobilityTargets(targets) {
  if (targets && typeof targets === 'object' && !Array.isArray(targets)) {
    localStorage.setItem(MOBILITY_TARGETS_KEY, JSON.stringify(targets));
  }
}

// --- Plan overrides (V4 feature 2) ---
// plan_data.json is a read-only template; every user edit lives here, in
// its own localStorage key, merged over the template at render time by
// planData.getEffectiveWeek(). The template is never mutated.

const PLAN_OVERRIDES_KEY = 'planOverrides';
const OVERRIDE_SCOPES = new Set(['week', 'onward', 'all']);
const OVERRIDE_OPS = new Set(['replace', 'edit', 'remove', 'add']);

function readPlanOverrides() {
  try {
    const v = JSON.parse(localStorage.getItem(PLAN_OVERRIDES_KEY));
    if (v && v.version === 1 && Array.isArray(v.overrides)) return v;
  } catch {
    // fall through to empty
  }
  return { version: 1, overrides: [] };
}

function writePlanOverrides(v) {
  try {
    localStorage.setItem(PLAN_OVERRIDES_KEY, JSON.stringify(v));
  } catch (err) {
    console.error('Failed to save plan overrides.', err);
    showToast('Saving plan edit failed — storage may be full.', { type: 'error' });
  }
  notifyListeners();
}

export function getPlanOverridesArray() {
  return readPlanOverrides().overrides;
}

export function addPlanOverride({ target, scope, op, exercise }) {
  const v = readPlanOverrides();
  const ov = {
    id: `ov_${Date.now()}_${uid()}`,
    target,
    scope: OVERRIDE_SCOPES.has(scope) ? scope : 'onward',
    op,
    created: new Date().toISOString(),
  };
  if (exercise) ov.exercise = exercise;
  v.overrides.push(ov);
  writePlanOverrides(v);
  return ov;
}

export function removePlanOverrides(ids) {
  const drop = new Set(ids);
  const v = readPlanOverrides();
  v.overrides = v.overrides.filter((o) => !drop.has(o.id));
  writePlanOverrides(v);
}

export function resetPlanOverrides() {
  writePlanOverrides({ version: 1, overrides: [] });
}

// Shape validation for backup import: malformed override sets are rejected
// wholesale rather than partially applied (plan.md §2.6).
export function validatePlanOverrides(obj) {
  if (!obj || typeof obj !== 'object' || obj.version !== 1 || !Array.isArray(obj.overrides)) return false;
  return obj.overrides.every((o) =>
    o && typeof o === 'object'
    && typeof o.id === 'string'
    && o.target && typeof o.target === 'object'
    && Number.isFinite(o.target.week)
    && typeof o.target.session === 'string'
    && Number.isFinite(o.target.index)
    && OVERRIDE_SCOPES.has(o.scope)
    && OVERRIDE_OPS.has(o.op)
    && (o.op === 'remove' || (o.exercise && typeof o.exercise === 'object'))
  );
}

export function exportPlanOverrides() {
  return readPlanOverrides();
}

export function importPlanOverrides(obj) {
  if (obj == null) return; // absent in old backups — fine
  if (!validatePlanOverrides(obj)) {
    throw new Error('Backup contains a malformed plan-edits section — plan edits were not imported.');
  }
  writePlanOverrides(obj);
}

// --- Check-ins ---

export function getCheckins() {
  return [...data.checkins].sort((a, b) => a.date.localeCompare(b.date));
}

export function addCheckin(entry) {
  data.checkins.push({ id: uid(), ...entry });
  touch();
}

export function updateCheckin(id, patch) {
  data.checkins = data.checkins.map((c) => (c.id === id ? { ...c, ...patch } : c));
  touch();
}

export function deleteCheckin(id) {
  data.checkins = data.checkins.filter((c) => c.id !== id);
  touch();
}

// --- Post-session pain checks (shoulder v2, knee v3) ---

export function addShoulderCheck({ date, week, sessionIndex, pain }) {
  data.shoulderChecks.push({ id: uid(), date, week, sessionIndex, pain });
  touch();
}

export function getShoulderChecks() {
  return [...data.shoulderChecks].sort((a, b) => a.date.localeCompare(b.date));
}

export function hasShoulderCheck(week, sessionIndex) {
  return data.shoulderChecks.some((c) => c.week === week && c.sessionIndex === sessionIndex);
}

export function addKneeCheck({ date, week, sessionIndex, pain }) {
  data.kneeChecks.push({ id: uid(), date, week, sessionIndex, pain });
  touch();
}

export function getKneeChecks() {
  return [...data.kneeChecks].sort((a, b) => a.date.localeCompare(b.date));
}

export function hasKneeCheck(week, sessionIndex) {
  return data.kneeChecks.some((c) => c.week === week && c.sessionIndex === sessionIndex);
}

// --- Misc / meta ---

export function setLastOpenedWeek(week) {
  data.meta.lastOpenedWeek = week;
  touch();
}

export function getLastOpenedWeek() {
  return data.meta.lastOpenedWeek;
}

const REST_DURATIONS = [60, 90, 120, 180];

export function getRestTimerSeconds() {
  const s = data.meta.restTimerSeconds;
  return REST_DURATIONS.includes(s) ? s : 90;
}

export function setRestTimerSeconds(seconds) {
  data.meta.restTimerSeconds = seconds;
  touch();
}

export function cycleRestTimerSeconds() {
  const current = getRestTimerSeconds();
  const next = REST_DURATIONS[(REST_DURATIONS.indexOf(current) + 1) % REST_DURATIONS.length];
  setRestTimerSeconds(next);
  return next;
}

// Per-exercise rest override (§C4): explicit override wins, else global.
export function getRestSecondsFor(exerciseName) {
  const o = data.meta.restOverrides[exerciseName];
  return REST_DURATIONS.includes(o) ? o : getRestTimerSeconds();
}

export function setRestOverride(exerciseName, seconds) {
  if (seconds == null) {
    delete data.meta.restOverrides[exerciseName];
  } else {
    data.meta.restOverrides[exerciseName] = seconds;
  }
  touch();
}

export function getRestOverride(exerciseName) {
  const o = data.meta.restOverrides[exerciseName];
  return REST_DURATIONS.includes(o) ? o : null;
}

export function getEquipmentMode() {
  return data.meta.equipmentMode === 'home' ? 'home' : 'gym';
}

export function setEquipmentMode(mode) {
  data.meta.equipmentMode = mode === 'home' ? 'home' : 'gym';
  touch();
}

export function getSoundOn() {
  return data.meta.soundOn !== false;
}

export function setSoundOn(on) {
  data.meta.soundOn = !!on;
  touch();
}

export function getSessionViewMode() {
  return data.meta.sessionViewMode === 'focus' ? 'focus' : 'list';
}

export function setSessionViewMode(mode) {
  data.meta.sessionViewMode = mode === 'focus' ? 'focus' : 'list';
  touch();
}

export function recordExport() {
  data.meta.lastExportDate = todayISO();
  touch();
}

export function getLastExportDate() {
  return data.meta.lastExportDate;
}

// Whether there's anything worth backing up (drives the export reminder).
export function hasLoggedData() {
  if (data.checkins.length || data.shoulderChecks.length || data.kneeChecks.length) return true;
  return Object.values(data.sessionLogs).some(
    (log) => log && (log.done || Object.keys(log.exercises || {}).length > 0)
  );
}

// --- Daily activity (§C5) ---

// date -> true for every day with any recorded activity. Legacy boolean
// ticks carry no date and are skipped here (the weekly strip still counts
// them via getCardioTicks/getMobilityTicks).
export function getDailyActivityMap() {
  const map = {};
  const mark = (iso) => {
    if (iso && typeof iso === 'string') map[iso.slice(0, 10)] = true;
  };
  for (const log of Object.values(data.sessionLogs)) {
    if (!log) continue;
    mark(log.completedDate);
    mark(log.startedAt);
    for (const tick of Object.values(log.cardio || {})) {
      // V4 tick objects persist after unticking (they carry log fields) —
      // only count the day when actually done.
      if (tick && typeof tick === 'object' && tick.done) mark(tick.date);
    }
  }
  for (const weekTicks of Object.values(data.weekMobility)) {
    for (const tick of Object.values(weekTicks || {})) {
      if (tick && typeof tick === 'object') mark(tick.date);
    }
  }
  for (const c of data.checkins) mark(c.date);
  for (const c of data.shoulderChecks) mark(c.date);
  for (const c of data.kneeChecks) mark(c.date);
  return map;
}

// Consecutive days with activity, anchored at today or (if today is quiet
// so far) yesterday — a morning open shouldn't show a broken streak.
export function currentStreakDays(activityMap = getDailyActivityMap()) {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  const isoOf = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  };
  if (!activityMap[isoOf(day)]) day.setDate(day.getDate() - 1);
  let streak = 0;
  while (activityMap[isoOf(day)]) {
    streak += 1;
    day.setDate(day.getDate() - 1);
  }
  return streak;
}

// --- Backup / restore ---

export function exportData() {
  return JSON.parse(JSON.stringify(data));
}

export function importData(incoming) {
  if (!incoming || typeof incoming !== 'object') {
    throw new Error('That file does not look like a valid backup.');
  }
  data = migrate(incoming);
  persist();
  notifyListeners();
}

export function resetAllData() {
  data = emptyData();
  persist();
  notifyListeners();
}

// All real session logs (excludes the `cardio_N` tick pseudo-entries),
// for the auto-derived lift charts.
export function getAllSessionLogs() {
  return Object.values(data.sessionLogs).filter(
    (log) => log && log.week != null && log.sessionIndex != null
  );
}

// Every session log that contains at least one logged set for a given
// exercise, across the whole program, ordered by (week, sessionIndex).
// Powers the "beat your last log" progressive-overload helper.
export function findPreviousExerciseLogs(exerciseName, beforeWeek, beforeSessionIndex) {
  const results = [];
  for (const key of Object.keys(data.sessionLogs)) {
    const log = data.sessionLogs[key];
    if (!log || log.week == null || log.sessionIndex == null) continue;
    const ex = log.exercises && log.exercises[exerciseName];
    if (!ex || !ex.sets || ex.sets.length === 0) continue;
    const hasRealSet = ex.sets.some((s) => s.weight !== '' || s.reps !== '');
    if (!hasRealSet) continue;
    const isBefore =
      log.week < beforeWeek || (log.week === beforeWeek && log.sessionIndex < beforeSessionIndex);
    if (!isBefore) continue;
    results.push({ week: log.week, sessionIndex: log.sessionIndex, sessionLabel: log.sessionLabel, exercise: ex });
  }
  results.sort((a, b) => (a.week - b.week) || (a.sessionIndex - b.sessionIndex));
  return results;
}

export function getMostRecentPreviousLog(exerciseName, beforeWeek, beforeSessionIndex) {
  const list = findPreviousExerciseLogs(exerciseName, beforeWeek, beforeSessionIndex);
  return list.length ? list[list.length - 1] : null;
}
