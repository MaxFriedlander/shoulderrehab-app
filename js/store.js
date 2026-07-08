// User data: the only thing that gets written or persisted by this app.
// Lives in localStorage as a single JSON blob. Program data (plan_data.json)
// is never touched here.
//
// v2 extends the v1 schema ADDITIVELY only — migrate() must load any v1
// blob with zero loss. New in v2: per-set `done` flags, `shoulderChecks`,
// `meta.restTimerSeconds`, `meta.lastExportDate`.

import { uid } from './utils.js';
import { showToast } from './toast.js';

const STORAGE_KEY = 'rft.userdata.v1';
const SCHEMA_VERSION = 1;

function emptyData() {
  return {
    schemaVersion: SCHEMA_VERSION,
    sessionLogs: {},    // key: `${week}_${sessionIndex}` -> session log
    weekMobility: {},   // key: `${week}` -> { `${sectionIndex}_${itemIndex}`: bool }
    checkins: [],       // array of check-in entries, newest last
    shoulderChecks: [], // post-session pain checks: { id, date, week, sessionIndex, pain }
    meta: { lastOpenedWeek: null, restTimerSeconds: 90, lastExportDate: null },
  };
}

function migrate(data) {
  if (!data || typeof data !== 'object') return emptyData();
  const base = emptyData();
  return {
    ...base,
    ...data,
    schemaVersion: SCHEMA_VERSION,
    sessionLogs: data.sessionLogs || {},
    weekMobility: data.weekMobility || {},
    checkins: Array.isArray(data.checkins) ? data.checkins : [],
    shoulderChecks: Array.isArray(data.shoulderChecks) ? data.shoulderChecks : [],
    meta: { ...base.meta, ...(data.meta || {}) },
  };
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
      exercises: {},
      cardio: {},
      updatedAt: new Date().toISOString(),
    };
  }
  return data.sessionLogs[key];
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
  log.completedDate = done ? new Date().toISOString().slice(0, 10) : null;
  log.updatedAt = new Date().toISOString();
  touch();
  return log;
}

export function setCardioDone(week, cardioIndex, done) {
  const key = String(week);
  if (!data.sessionLogs[`cardio_${key}`]) {
    data.sessionLogs[`cardio_${key}`] = { week, cardio: {} };
  }
  data.sessionLogs[`cardio_${key}`].cardio[cardioIndex] = done;
  touch();
}

export function getCardioTicks(week) {
  return (data.sessionLogs[`cardio_${week}`] || {}).cardio || {};
}

export function countSessionsDoneForWeek(week) {
  let count = 0;
  for (let i = 0; i < 4; i += 1) {
    const log = getSessionLog(week, i);
    if (log && log.done) count += 1;
  }
  return count;
}

export function setMobilityTick(week, sectionIndex, itemIndex, done) {
  const key = String(week);
  if (!data.weekMobility[key]) data.weekMobility[key] = {};
  data.weekMobility[key][`${sectionIndex}_${itemIndex}`] = done;
  touch();
}

export function getMobilityTicks(week) {
  return data.weekMobility[String(week)] || {};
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

// --- Shoulder checks (post-session pain, v2) ---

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

export function recordExport() {
  data.meta.lastExportDate = new Date().toISOString().slice(0, 10);
  touch();
}

export function getLastExportDate() {
  return data.meta.lastExportDate;
}

// Whether there's anything worth backing up (drives the export reminder).
export function hasLoggedData() {
  if (data.checkins.length || data.shoulderChecks.length) return true;
  return Object.values(data.sessionLogs).some(
    (log) => log && (log.done || Object.keys(log.exercises || {}).length > 0)
  );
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
