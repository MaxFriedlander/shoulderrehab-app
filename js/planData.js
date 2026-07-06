// Read-only access to the program definition (plan_data.json).
// This module never writes user data — it is the single source of truth
// for training content, fetched once and cached in memory + the SW cache.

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
