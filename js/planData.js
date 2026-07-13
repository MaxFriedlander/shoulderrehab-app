// Read-only access to the program definition (plan_data.json).
// This module never writes user data — it is the single source of truth
// for training content, fetched once and cached in memory + the SW cache.
//
// V4: user plan edits live in the planOverrides store layer and are merged
// over the template at read time via getEffectiveWeek(). The template is
// never mutated. (Circular import with store.js is safe: both modules only
// call each other inside function bodies, never during module evaluation.)

import { getPlanOverridesArray } from './store.js';

let plan = null;
let loadPromise = null;

export function loadPlan() {
  if (plan) return Promise.resolve(plan);
  if (loadPromise) return loadPromise;
  loadPromise = fetch('plan_data.json', { cache: 'no-cache' })
    .then((res) => {
      if (!res.ok) throw new Error(`Failed to load plan_data.json (${res.status})`);
      return res.json();
    })
    .then((data) => {
      plan = data;
      return plan;
    });
  return loadPromise;
}

export function getPlan() {
  if (!plan) throw new Error('Plan not loaded yet — call loadPlan() first.');
  return plan;
}

export function getTotalWeeks() {
  return getPlan().weeks.length;
}

export function getWeek(weekNumber) {
  return getPlan().weeks.find((w) => w.week === weekNumber) || null;
}

export function getPhase(phaseId) {
  return getPlan().phases.find((p) => p.id === phaseId) || null;
}

export function getPhaseForWeek(weekNumber) {
  const week = getWeek(weekNumber);
  return week ? getPhase(week.phase) : null;
}

export function getExerciseCue(name) {
  const cues = getPlan().exerciseCues || {};
  return cues[name] || null;
}

// --- V4 override merge layer -------------------------------------------------

// Does an override apply to this week? scope "week" = that week only,
// "onward" = from target.week to the end, "all" = every week.
function overrideMatchesWeek(ov, weekNumber) {
  if (ov.scope === 'all') return true;
  if (ov.scope === 'onward') return weekNumber >= ov.target.week;
  return ov.target.week === weekNumber;
}

// Sessions are matched by label prefix (S1/S2/S3/S4) because labels vary by
// phase; the sentinel session "cardio" targets the weekly cardio array.
function sessionPrefix(label) {
  return String(label).split('·')[0].trim();
}

function findTargetList(week, ov) {
  if (ov.target.session === 'cardio') return week.cardio;
  const session = week.sessions.find((s) => sessionPrefix(s.label) === ov.target.session);
  return session ? session.exercises : null;
}

// Pure: applies overrides (in array order — later wins) to an already-cloned
// week object and returns it. Exported for unit tests.
export function applyOverridesToWeek(week, overrides) {
  for (const ov of overrides) {
    if (!overrideMatchesWeek(ov, week.week)) continue;
    const list = findTargetList(week, ov);
    if (!list) continue;
    const i = ov.target.index;
    if (ov.op === 'add') {
      list.splice(Math.min(Math.max(i, 0), list.length), 0, { ...ov.exercise, edited: true });
    } else if (i < 0 || i >= list.length) {
      continue; // slot no longer exists in this week — skip safely
    } else if (ov.op === 'remove') {
      list.splice(i, 1);
    } else if (ov.op === 'replace') {
      list[i] = { ...ov.exercise, edited: true };
    } else if (ov.op === 'edit') {
      list[i] = { ...list[i], ...ov.exercise, edited: true };
    }
  }
  return week;
}

// Overrides that touch a given slot in a given week — used by the "edited"
// badge's Restore-to-plan action to remove exactly the relevant edits.
export function overridesForSlot(weekNumber, sessionPrefixStr, index) {
  return getPlanOverridesArray().filter(
    (ov) => ov.target.session === sessionPrefixStr
      && ov.target.index === index
      && overrideMatchesWeek(ov, weekNumber)
  );
}

// The one read path for week content: deep-clones the template week (callers
// can never mutate the template through it) and applies matching overrides.
export function getEffectiveWeek(weekNumber) {
  const template = getWeek(weekNumber);
  if (!template) return null;
  const clone = JSON.parse(JSON.stringify(template));
  const overrides = getPlanOverridesArray();
  return overrides.length ? applyOverridesToWeek(clone, overrides) : clone;
}

// Every exercise appearance across the whole program, in program order,
// as a flat list of { week, sessionIndex, sessionLabel, exercise }.
// Used to walk backwards from a given point to find the previous time
// a named exercise appeared (for the progressive-overload helper).
let appearanceIndex = null;
export function getExerciseAppearances(exerciseName) {
  if (!appearanceIndex) {
    appearanceIndex = new Map();
    for (const week of getPlan().weeks) {
      week.sessions.forEach((session, sessionIndex) => {
        session.exercises.forEach((exercise) => {
          const list = appearanceIndex.get(exercise.name) || [];
          list.push({ week: week.week, sessionIndex, sessionLabel: session.label, exercise });
          appearanceIndex.set(exercise.name, list);
        });
      });
    }
  }
  return appearanceIndex.get(exerciseName) || [];
}
