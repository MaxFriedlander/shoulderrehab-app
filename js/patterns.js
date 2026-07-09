// Movement-pattern classification for the auto-derived lift charts.
// All the name-matching rules live here so they're easy to tune when a
// new exercise name doesn't land in the right bucket. First matching
// pattern wins; an exercise matching a pattern's `exclude` is skipped
// for that pattern but still tested against later ones.
//
// Colours intentionally match the v1 manual "Key lifts" charts.

export const PATTERNS = [
  {
    key: 'squat',
    label: 'Squat',
    color: '#f59e0b',
    include: /squat|leg press|split squat|lunge/i,
    // Spanish squat / wall sit / isometric holds are tendon work at ~70%
    // effort, not strength expressions — charting them would pollute the trend.
    exclude: /spanish|wall sit|isometric/i,
  },
  {
    key: 'hinge',
    label: 'Hinge',
    color: '#10b981',
    include: /deadlift|rdl|hinge|hip thrust|good morning/i,
    exclude: null,
  },
  {
    key: 'press',
    label: 'Press',
    color: '#ef4444',
    // "bench" included because "DB bench" doesn't contain "press".
    include: /press|push-?up|dip|bench/i,
    // Leg press is a squat; Pallof press is anti-rotation core work.
    exclude: /leg press|pallof/i,
  },
  {
    key: 'pull',
    label: 'Pull',
    color: '#8b5cf6',
    include: /row|pull-?up|chin-?up|pulldown|pull-down/i,
    exclude: null,
  },
];

export function matchPattern(exerciseName) {
  for (const p of PATTERNS) {
    if (p.exclude && p.exclude.test(exerciseName)) continue;
    if (p.include.test(exerciseName)) return p;
  }
  return null;
}

function numericSet(set) {
  const weight = parseFloat(set.weight);
  const reps = parseFloat(set.reps);
  if (Number.isNaN(weight) || Number.isNaN(reps)) return null;
  return { weight, reps };
}

// "Better" = heavier; tiebreak on more reps.
function betterSet(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (b.weight !== a.weight) return b.weight > a.weight ? b : a;
  return b.reps > a.reps ? b : a;
}

// sessionLogs: array of { week, exercises: { name: { sets } } } from the store.
// Returns [{ week, weight, reps }] sorted by week — the best numeric set per
// week among all exercises matching the pattern.
export function weeklyBestForPattern(sessionLogs, pattern) {
  const byWeek = new Map();
  for (const log of sessionLogs) {
    if (!log.exercises) continue;
    for (const [name, exLog] of Object.entries(log.exercises)) {
      const matched = matchPattern(name);
      if (!matched || matched.key !== pattern.key) continue;
      for (const set of exLog.sets || []) {
        const n = numericSet(set);
        if (!n) continue;
        const current = byWeek.get(log.week) || null;
        const best = betterSet(current, n);
        byWeek.set(log.week, best);
      }
    }
  }
  return [...byWeek.entries()]
    .map(([week, best]) => ({ week, weight: best.weight, reps: best.reps }))
    .sort((a, b) => a.week - b.week);
}

// Overall best across a weekly series (heaviest, tiebreak more reps).
export function overallBest(series) {
  let best = null;
  for (const point of series) {
    if (!best || point.weight > best.weight || (point.weight === best.weight && point.reps > best.reps)) {
      best = point;
    }
  }
  return best;
}

// §C7 — estimated 1RM, Epley formula. Exported for unit tests.
export function epley1RM(weight, reps) {
  return weight * (1 + reps / 30);
}

// Best estimated-1RM set per week for a pattern: [{week, weight, reps, e1rm}].
export function weeklyBestE1RMForPattern(sessionLogs, pattern) {
  const byWeek = new Map();
  for (const log of sessionLogs) {
    if (!log.exercises) continue;
    for (const [name, exLog] of Object.entries(log.exercises)) {
      const matched = matchPattern(name);
      if (!matched || matched.key !== pattern.key) continue;
      for (const set of exLog.sets || []) {
        const weight = parseFloat(set.weight);
        const reps = parseFloat(set.reps);
        if (Number.isNaN(weight) || Number.isNaN(reps)) continue;
        const e1rm = epley1RM(weight, reps);
        const current = byWeek.get(log.week);
        if (!current || e1rm > current.e1rm) {
          byWeek.set(log.week, { week: log.week, weight, reps, e1rm });
        }
      }
    }
  }
  return [...byWeek.values()].sort((a, b) => a.week - b.week);
}
