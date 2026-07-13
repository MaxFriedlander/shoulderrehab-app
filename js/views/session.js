import { getEffectiveWeek, getExerciseCue, getPlan, overridesForSlot } from '../planData.js';
import { escapeHtml } from '../utils.js';
import {
  getSessionLog,
  addSet,
  updateSet,
  removeSet,
  setExerciseDone,
  setExerciseNotes,
  setSessionDone,
  setSessionStartedAt,
  getAllSessionLogs,
  addShoulderCheck,
  hasShoulderCheck,
  addKneeCheck,
  hasKneeCheck,
  getRestTimerSeconds,
  cycleRestTimerSeconds,
  getRestOverride,
  setRestOverride,
  getSessionViewMode,
  setSessionViewMode,
  getEquipmentMode,
  setEquipmentMode,
  setCardioExerciseLog,
  getCardioHistory,
} from '../store.js';
import { navigate } from '../router.js';
import { startRestTimer } from '../timer.js';
import { sparklineSVG } from '../charts.js';
import { formatPlates, warmupRamp, BAR_KG } from '../plates.js';
import { openEditSheet } from './editsheet.js';
import { removePlanOverrides } from '../store.js';

// Summary card state: set when the user marks the session complete this
// visit, so it shows once rather than on every future render.
let pendingSummary = null;

// Focus-mode position, reset when a different session is opened.
let focusIndex = 0;
let focusSessionKey = null;

export function render(container, params) {
  const week = parseInt(params.week, 10);
  const sessionIndex = parseInt(params.sessionIndex, 10);
  const weekData = getEffectiveWeek(week);
  const session = weekData && weekData.sessions[sessionIndex];

  if (!session) {
    container.innerHTML = `<p class="empty-state">Session not found.</p>`;
    return;
  }

  const key = `${week}_${sessionIndex}`;
  if (focusSessionKey !== key) {
    focusSessionKey = key;
    focusIndex = 0;
  }

  renderSession(container, week, sessionIndex, session);
}

// §C6: in home mode an exercise with a homeSwaps entry is displayed AND
// LOGGED under the swap name — history, prefill and PR detection all track
// home and gym as the distinct exercises they are.
function displayedExercises(session) {
  const swaps = getPlan().homeSwaps || {};
  const home = getEquipmentMode() === 'home';
  return session.exercises.map((def) => {
    const swap = home ? swaps[def.name] : null;
    return { def, name: swap || def.name, swapped: !!swap };
  });
}

// §E5: one pass over all session logs builds {history, prev, baseline} for
// every exercise in the session, instead of three separate walks each.
function buildScan(names, week, sessionIndex) {
  const map = new Map(names.map((n) => [n, { history: [], prev: null, baseline: null }]));
  for (const log of getAllSessionLogs()) {
    const isBefore = log.week < week || (log.week === week && log.sessionIndex < sessionIndex);
    if (!isBefore || !log.exercises) continue;
    for (const [name, entry] of map) {
      const ex = log.exercises[name];
      if (!ex || !ex.sets || !ex.sets.some((s) => s.weight !== '' || s.reps !== '')) continue;
      entry.history.push({ week: log.week, sessionIndex: log.sessionIndex, sessionLabel: log.sessionLabel, exercise: ex });
    }
  }
  for (const entry of map.values()) {
    entry.history.sort((a, b) => (a.week - b.week) || (a.sessionIndex - b.sessionIndex));
    entry.prev = entry.history.length ? entry.history[entry.history.length - 1] : null;
    entry.baseline = entry.prev ? bestNumericSet(entry.prev.exercise.sets) : null;
  }
  return map;
}

function bestNumericSet(sets) {
  let best = null;
  for (const s of sets) {
    const w = parseFloat(s.weight);
    const r = parseFloat(s.reps);
    if (Number.isNaN(w) || Number.isNaN(r)) continue;
    if (!best || w > best.weight || (w === best.weight && r > best.reps)) best = { weight: w, reps: r };
  }
  return best;
}

// A set is a PR when it's strictly heavier at >= the reps of the previous
// best set. Exported for unit tests.
export function isPRSet(set, baseline) {
  if (!baseline) return false;
  const w = parseFloat(set.weight);
  const r = parseFloat(set.reps);
  if (Number.isNaN(w) || Number.isNaN(r)) return false;
  return w > baseline.weight && r >= baseline.reps;
}

// §C9: barbell lifts get the plate calculator. Includes explicit barbell
// mentions plus barbell-loaded patterns; excludes DB/KB/machine and
// landmine variants. Exported for unit tests.
const BARBELL_INCLUDE = /back squat|front squat|bench|deadlift|\brdl\b|hip thrust|back \/ front/i;
const BARBELL_EXCLUDE = /\bdb\b|dumbbell|kettlebell|\bkb\b|machine|landmine/i;

export function isBarbellLift(name) {
  if (/barbell/i.test(name)) return true;
  return BARBELL_INCLUDE.test(name) && !BARBELL_EXCLUDE.test(name);
}

// V4 §2.4: shared edit affordance markup + wiring for exercise cards.
function sessionPrefixOf(session) {
  return session.label.split('·')[0].trim();
}

function editControlsHtml(e, exIndex) {
  return `
    <button class="ex-edit-btn" data-ex-edit="${exIndex}" aria-label="Edit exercise">
      <svg class="ex-edit-icon"><use href="#icon-pencil"/></svg>
    </button>
    ${e.def.edited ? `<button class="badge badge-edited" data-ex-restore="${exIndex}" title="Restore to plan">edited</button>` : ''}
  `;
}

function wireEditControls(root, week, sessionIndex, session, exs, container) {
  const rerender = () => renderSession(container, week, sessionIndex, session0For(week, sessionIndex));
  root.querySelectorAll('[data-ex-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.getAttribute('data-ex-edit'));
      openEditSheet({
        week,
        sessionPrefix: sessionPrefixOf(session),
        index: i,
        exercise: exs[i].def,
        onDone: rerender,
      });
    });
  });
  root.querySelectorAll('[data-ex-restore]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.getAttribute('data-ex-restore'));
      const ovs = overridesForSlot(week, sessionPrefixOf(session), i);
      if (!ovs.length) return;
      if (confirm(`Restore "${exs[i].def.name}" to the plan? Removes ${ovs.length} edit${ovs.length > 1 ? 's' : ''} for this slot.`)) {
        removePlanOverrides(ovs.map((o) => o.id));
        rerender();
      }
    });
  });
}

// Re-read the effective session after an override change (the cached
// `session` object predates the edit).
function session0For(week, sessionIndex) {
  return getEffectiveWeek(week).sessions[sessionIndex];
}

function exerciseProgress(week, sessionIndex, exs) {
  const log = getSessionLog(week, sessionIndex);
  if (!log) return 0;
  let done = 0;
  for (const e of exs) {
    if (log.exercises[e.name] && log.exercises[e.name].done) done += 1;
  }
  return done;
}

function renderSession(container, week, sessionIndex, session) {
  const mode = getSessionViewMode();
  const exs = displayedExercises(session);
  const scan = buildScan(exs.map((e) => e.name), week, sessionIndex);
  const log = getSessionLog(week, sessionIndex);
  const sessionDone = !!(log && log.done);
  const doneEx = exerciseProgress(week, sessionIndex, exs);
  const totalEx = exs.length;
  const key = `${week}_${sessionIndex}`;
  const equipment = getEquipmentMode();

  container.innerHTML = `
    <div class="session-header">
      <button class="back-btn" id="back-to-week">‹ Week ${week}</button>
      <h1 class="session-title">${escapeHtml(session.label)}</h1>
      <div class="session-progress" role="progressbar" aria-valuenow="${doneEx}" aria-valuemax="${totalEx}" aria-label="Exercises done">
        <div class="session-progress-fill" id="session-progress-fill" style="width:${totalEx ? (doneEx / totalEx) * 100 : 0}%"></div>
      </div>
      <div class="session-controls">
        <div class="segmented view-mode-toggle" id="view-mode-toggle">
          <button class="segment ${mode === 'list' ? 'active' : ''}" data-view-mode="list">List</button>
          <button class="segment ${mode === 'focus' ? 'active' : ''}" data-view-mode="focus">Focus</button>
        </div>
        <button class="rest-config" id="rest-config" title="Rest timer default">Rest ${getRestTimerSeconds()}s</button>
        <button class="equip-chip" id="equip-chip" title="Equipment mode">
          <svg class="equip-icon"><use href="#${equipment === 'home' ? 'icon-home' : 'icon-dumbbell'}"/></svg>
          ${equipment === 'home' ? 'Home' : 'Gym'}
        </button>
        <button class="equip-chip" id="add-exercise-btn" title="Add exercise">＋ Add</button>
      </div>
      <label class="session-done-toggle ${sessionDone ? 'is-done' : ''}">
        <input type="checkbox" id="session-done-checkbox" ${sessionDone ? 'checked' : ''} />
        <span>${sessionDone ? 'Session complete' : 'Mark session complete'}</span>
        ${sessionDone ? '<svg class="done-icon"><use href="#icon-check"/></svg>' : ''}
      </label>
      ${pendingSummary && pendingSummary.key === key ? summaryCard(week, sessionIndex) : ''}
    </div>
    ${mode === 'focus' ? focusBody(week, sessionIndex, session, exs, scan) : listBody(week, sessionIndex, exs, scan)}
  `;

  wireHeader(container, week, sessionIndex, session, exs, scan);
  wireEditControls(container, week, sessionIndex, session, exs, container);

  if (mode === 'focus') {
    wireFocus(container, week, sessionIndex, session, exs, scan);
  } else {
    container.querySelectorAll('.exercise-block').forEach((block) => {
      wireExerciseBlock(block, week, sessionIndex, session, exs, scan, container);
    });
  }
}

function wireHeader(container, week, sessionIndex, session, exs, scan) {
  const key = `${week}_${sessionIndex}`;

  container.querySelector('#back-to-week').addEventListener('click', () => navigate(`/home/${week}`));

  container.querySelectorAll('[data-view-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setSessionViewMode(btn.getAttribute('data-view-mode'));
      renderSession(container, week, sessionIndex, session);
    });
  });

  container.querySelector('#rest-config').addEventListener('click', (e) => {
    e.target.textContent = `Rest ${cycleRestTimerSeconds()}s`;
  });

  container.querySelector('#equip-chip').addEventListener('click', () => {
    setEquipmentMode(getEquipmentMode() === 'home' ? 'gym' : 'home');
    renderSession(container, week, sessionIndex, session);
  });

  container.querySelector('#add-exercise-btn').addEventListener('click', () => {
    openEditSheet({
      week,
      sessionPrefix: sessionPrefixOf(session),
      index: session.exercises.length,
      exercise: null,
      onDone: () => renderSession(container, week, sessionIndex, session0For(week, sessionIndex)),
    });
  });

  container.querySelector('#session-done-checkbox').addEventListener('change', (e) => {
    setSessionDone(week, sessionIndex, session.label, e.target.checked);
    pendingSummary = e.target.checked ? computeSummary(week, sessionIndex, exs, scan) : null;
    renderSession(container, week, sessionIndex, session);
  });

  if (pendingSummary && pendingSummary.key === key) wireSummary(container, week, sessionIndex, session);
}

// --- §C3: session summary ---------------------------------------------------

function computeSummary(week, sessionIndex, exs, scan) {
  const log = getSessionLog(week, sessionIndex);
  let volume = 0;
  let setsDone = 0;
  let numericSets = 0;
  let prCount = 0;
  for (const e of exs) {
    const exLog = log && log.exercises[e.name];
    if (!exLog) continue;
    const baseline = scan.get(e.name).baseline;
    for (const s of exLog.sets) {
      const w = parseFloat(s.weight);
      const r = parseFloat(s.reps);
      if (!Number.isNaN(w) && !Number.isNaN(r)) {
        volume += w * r;
        numericSets += 1;
      }
      if (s.done) setsDone += 1;
      if (isPRSet(s, baseline)) prCount += 1;
    }
  }
  const duration = log && log.startedAt
    ? Math.max(1, Math.round((Date.now() - Date.parse(log.startedAt)) / 60000))
    : null;
  return { key: `${week}_${sessionIndex}`, duration, volume: Math.round(volume), setsDone: setsDone || numericSets, prCount };
}

function summaryCard(week, sessionIndex) {
  const s = pendingSummary;
  const needShoulder = !hasShoulderCheck(week, sessionIndex);
  const needKnee = !hasKneeCheck(week, sessionIndex);
  return `
    <div class="summary-card" id="summary-card">
      <div class="summary-head">
        <strong>Session complete 💪</strong>
        <button class="text-btn" data-summary-dismiss aria-label="Dismiss summary">✕</button>
      </div>
      <div class="summary-stats">
        ${s.duration != null ? `<div class="summary-stat"><span class="summary-num">${s.duration}</span><span class="summary-lbl">min</span></div>` : ''}
        <div class="summary-stat"><span class="summary-num">${s.volume.toLocaleString()}</span><span class="summary-lbl">kg volume</span></div>
        <div class="summary-stat"><span class="summary-num">${s.setsDone}</span><span class="summary-lbl">sets</span></div>
        <div class="summary-stat"><span class="summary-num">${s.prCount}</span><span class="summary-lbl">PRs</span></div>
      </div>
      ${needShoulder ? painRow('shoulder', 'Shoulder — pain right now?') : ''}
      ${needKnee ? painRow('knee', 'Knee — pain right now?') : ''}
    </div>
  `;
}

function painRow(kind, title) {
  return `
    <div class="pain-check-row" data-pain-row="${kind}">
      <div class="shoulder-prompt-title">${escapeHtml(title)}</div>
      <div class="shoulder-prompt-chips">
        ${Array.from({ length: 11 }, (_, n) => `<button class="pain-chip" data-pain-kind="${kind}" data-pain="${n}">${n}</button>`).join('')}
      </div>
      <button class="text-btn shoulder-skip" data-pain-skip="${kind}">Skip</button>
    </div>
  `;
}

function wireSummary(container, week, sessionIndex, session) {
  const card = container.querySelector('#summary-card');
  if (!card) return;

  card.querySelector('[data-summary-dismiss]').addEventListener('click', () => {
    pendingSummary = null;
    renderSession(container, week, sessionIndex, session);
  });

  card.querySelectorAll('[data-pain-kind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.getAttribute('data-pain-kind');
      const entry = {
        date: new Date().toISOString().slice(0, 10),
        week,
        sessionIndex,
        pain: Number(btn.getAttribute('data-pain')),
      };
      if (kind === 'shoulder') addShoulderCheck(entry); else addKneeCheck(entry);
      const row = card.querySelector(`[data-pain-row="${kind}"]`);
      row.innerHTML = `<div class="shoulder-prompt-title">${kind === 'shoulder' ? 'Shoulder' : 'Knee'} logged ✓ — see the trend in Progress.</div>`;
    });
  });

  card.querySelectorAll('[data-pain-skip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      card.querySelector(`[data-pain-row="${btn.getAttribute('data-pain-skip')}"]`).remove();
    });
  });
}

// --- List mode ---------------------------------------------------------------

function listBody(week, sessionIndex, exs, scan) {
  return `
    <div class="exercise-list" id="exercise-list">
      ${exs.map((e, i) => exerciseBlock(week, sessionIndex, e, i, scan)).join('')}
    </div>
  `;
}

function exerciseBlock(week, sessionIndex, e, exIndex, scan) {
  if (e.def.type === 'cardio') return cardioBlock(week, sessionIndex, e, exIndex);
  const cue = getExerciseCue(e.name) || getExerciseCue(e.def.name);
  const { history, prev, baseline } = scan.get(e.name);
  const log = getSessionLog(week, sessionIndex);
  const exLog = (log && log.exercises[e.name]) || { sets: [], done: false, notes: '' };

  return `
    <div class="exercise-block ${exLog.done ? 'ex-done' : ''}" data-ex-index="${exIndex}" data-ex-name="${escapeHtml(e.name)}">
      <div class="exercise-head">
        <button class="exercise-name-btn" data-detail-toggle>
          ${escapeHtml(e.name)}${e.swapped ? ' <span class="badge badge-home">home</span>' : ''} <span class="info-dot">ⓘ</span>
        </button>
        ${editControlsHtml(e, exIndex)}
        <label class="ex-done-check">
          <input type="checkbox" data-ex-done="${exIndex}" ${exLog.done ? 'checked' : ''} aria-label="Exercise done" />
        </label>
      </div>
      <div class="exercise-prescription">${escapeHtml(e.def.prescription)} <span class="muted">· ${escapeHtml(e.def.tempo)}</span></div>

      <div class="exercise-detail hidden" data-detail-body>
        ${cueHtml(cue)}
        <div class="detail-controls">
          ${restOverrideControl(e.name)}
          ${isBarbellLift(e.name) ? `<button class="pill-btn" data-plates-toggle>Plates</button>` : ''}
        </div>
        ${isBarbellLift(e.name) ? platesPanel(e.name, week, sessionIndex, baseline) : ''}
        ${historySection(history)}
      </div>

      ${prevLogHtml(prev)}

      <div class="set-list" data-set-list="${exIndex}">
        ${exLog.sets.map((s) => setRow(s, isPRSet(s, baseline))).join('')}
      </div>
      <button class="add-set-btn" data-add-set="${exIndex}">+ Add set</button>

      <input type="text" class="ex-notes" data-ex-notes="${exIndex}" placeholder="Notes (optional)" value="${escapeHtml(exLog.notes)}" />
    </div>
  `;
}

function cueHtml(cue) {
  if (!cue) return '';
  return `
    <p><strong>Cue:</strong> ${escapeHtml(cue[0])}</p>
    ${cue[1] && cue[1] !== '—' ? `<p><strong>Swap:</strong> ${escapeHtml(cue[1])}</p>` : ''}
  `;
}

function prevLogHtml(prev) {
  if (!prev) return '';
  return `<div class="prev-log">
    <span class="prev-log-label">Last time (W${prev.week} ${escapeHtml((prev.sessionLabel || '').split('·')[0].trim())}):</span>
    <span class="prev-log-sets">${formatSets(prev.exercise.sets)}</span>
    <span class="prev-log-hint">Beat it 💪</span>
  </div>`;
}

function formatSets(sets) {
  return sets
    .filter((s) => s.weight !== '' || s.reps !== '')
    .map((s) => `${escapeHtml(s.weight) || '-'}×${escapeHtml(s.reps) || '-'}`)
    .join(', ');
}

function historySection(history) {
  if (!history.length) return `<p class="muted ex-history-empty">No history logged yet.</p>`;
  const topWeights = history
    .map((h) => {
      let top = null;
      for (const s of h.exercise.sets) {
        const w = parseFloat(s.weight);
        if (!Number.isNaN(w) && (top === null || w > top)) top = w;
      }
      return top;
    })
    .filter((w) => w !== null);
  const spark = topWeights.length >= 2 ? sparklineSVG(topWeights, { color: '#3b82f6' }) : '';
  const items = [...history].reverse().map((h) =>
    `<li><strong>W${h.week} ${escapeHtml((h.sessionLabel || '').split('·')[0].trim())}</strong> — ${formatSets(h.exercise.sets)}</li>`
  ).join('');
  return `
    <div class="ex-history">
      <div class="ex-history-title">History ${spark}</div>
      <ul class="ex-history-list">${items}</ul>
    </div>
  `;
}

// §C4: per-exercise rest override — cycles default → 60 → 90 → 120 → 180.
const OVERRIDE_CYCLE = [null, 60, 90, 120, 180];

function restOverrideLabel(name) {
  const o = getRestOverride(name);
  return o ? `Rest: ${o}s` : `Rest: default`;
}

function restOverrideControl(name) {
  return `<button class="pill-btn" data-rest-override>${restOverrideLabel(name)} ▾</button>`;
}

// §C9: plate calculator + warm-up ramp panel.
function platesPanel(name, week, sessionIndex, baseline) {
  const log = getSessionLog(week, sessionIndex);
  const exLog = log && log.exercises[name];
  let defaultW = null;
  if (exLog) {
    for (const s of exLog.sets) {
      const w = parseFloat(s.weight);
      if (!Number.isNaN(w) && (defaultW === null || w > defaultW)) defaultW = w;
    }
  }
  if (defaultW === null && baseline) defaultW = baseline.weight;
  return `
    <div class="plates-panel hidden" data-plates-panel>
      <label class="field plates-field">
        <span>Total weight (kg, ${BAR_KG}kg bar)</span>
        <input type="number" inputmode="decimal" step="any" data-plates-input value="${defaultW ?? ''}" />
      </label>
      <div class="plates-out" data-plates-out></div>
    </div>
  `;
}

function renderPlatesOut(panel) {
  const input = panel.querySelector('[data-plates-input]');
  const out = panel.querySelector('[data-plates-out]');
  const w = parseFloat(input.value);
  if (!Number.isFinite(w) || w <= 0) {
    out.innerHTML = '<span class="muted">Enter a working weight.</span>';
    return;
  }
  const ramp = warmupRamp(w);
  out.innerHTML = `
    <div class="plates-line"><strong>${w}kg</strong> → ${escapeHtml(formatPlates(w))}</div>
    ${ramp.length ? `<div class="plates-ramp muted">Warm-up: ${ramp.map((r) => `${r.label === 'bar' ? 'bar' : `${r.weight}kg`} × ${r.reps}`).join(' · ')} · work sets</div>` : ''}
  `;
}

function setRow(set, isPR) {
  return `
    <div class="set-row ${set.done ? 'set-done' : ''} ${isPR ? 'set-pr' : ''}" data-set-id="${set.id}">
      <input type="number" inputmode="decimal" step="any" class="set-input weight" placeholder="kg" value="${escapeHtml(set.weight)}" data-set-field="weight" />
      <span class="set-x">×</span>
      <input type="number" inputmode="numeric" step="any" class="set-input reps" placeholder="reps" value="${escapeHtml(set.reps)}" data-set-field="reps" />
      <input type="text" inputmode="decimal" class="set-input rpe" placeholder="RPE" value="${escapeHtml(set.rpe)}" data-set-field="rpe" />
      <button class="set-done-btn" data-set-done aria-label="Mark set done" aria-pressed="${set.done ? 'true' : 'false'}">✓</button>
      <button class="remove-set-btn" data-remove-set aria-label="Remove set">×</button>
      <span class="pr-flash" aria-label="Personal record">🔥</span>
      <span class="rest-chip hidden" data-rest-chip></span>
    </div>
  `;
}

// --- V4 §4: cardio logging card — duration + optional distance/level, a
// done action, and nothing else. No kg, no reps, no RPE.
function cardioBlock(week, sessionIndex, e, exIndex) {
  const cue = getExerciseCue(e.name) || getExerciseCue(e.def.name);
  const log = getSessionLog(week, sessionIndex);
  const exLog = (log && log.exercises[e.name]) || {};
  const history = getCardioHistory(e.name).filter((h) => !(h.week === week && h.sessionIndex === sessionIndex));
  const last = history[history.length - 1] || null;

  return `
    <div class="exercise-block cardio-ex-block ${exLog.done ? 'ex-done' : ''}" data-ex-index="${exIndex}" data-cardio-block data-ex-name="${escapeHtml(e.name)}">
      <div class="exercise-head">
        <button class="exercise-name-btn" data-detail-toggle>
          ${escapeHtml(e.name)} <span class="badge badge-cardio">Cardio</span> <span class="info-dot">ⓘ</span>
        </button>
        ${editControlsHtml(e, exIndex)}
        <label class="ex-done-check">
          <input type="checkbox" data-ex-done="${exIndex}" ${exLog.done ? 'checked' : ''} aria-label="Done" />
        </label>
      </div>
      <div class="exercise-prescription">${escapeHtml(e.def.prescription)} <span class="muted">· ${escapeHtml(e.def.tempo)}</span></div>

      <div class="exercise-detail hidden" data-detail-body>
        ${cueHtml(cue)}
        ${cardioHistoryHtml(history)}
      </div>

      ${last ? `<div class="prev-log">
        <span class="prev-log-label">Last time (W${last.week}):</span>
        <span class="prev-log-sets">${escapeHtml(String(last.duration))} min${last.distanceOrLevel ? ` · ${escapeHtml(last.distanceOrLevel)}` : ''}</span>
      </div>` : ''}

      <div class="cardio-log-row">
        <label class="cardio-log-field">
          <span>Duration</span>
          <div class="cardio-input-wrap">
            <input type="number" inputmode="decimal" step="any" class="set-input" data-cardio-duration value="${escapeHtml(exLog.duration ?? '')}" placeholder="min" />
            <span class="cardio-unit">min</span>
          </div>
        </label>
        <label class="cardio-log-field">
          <span>Distance / level <span class="muted">(optional)</span></span>
          <input type="text" class="set-input cardio-distance" data-cardio-distance value="${escapeHtml(exLog.distanceOrLevel ?? '')}" placeholder="km · level · notes" />
        </label>
      </div>
    </div>
  `;
}

function cardioHistoryHtml(history) {
  if (!history.length) return `<p class="muted ex-history-empty">No cardio logged yet.</p>`;
  const durations = history.map((h) => parseFloat(h.duration)).filter((d) => !Number.isNaN(d));
  const spark = durations.length >= 2 ? sparklineSVG(durations, { color: '#3b82f6' }) : '';
  const items = [...history].reverse().slice(0, 10).map((h) =>
    `<li><strong>W${h.week}</strong> — ${escapeHtml(String(h.duration))} min${h.distanceOrLevel ? ` · ${escapeHtml(h.distanceOrLevel)}` : ''}</li>`
  ).join('');
  return `
    <div class="ex-history">
      <div class="ex-history-title">History ${spark}</div>
      <ul class="ex-history-list">${items}</ul>
    </div>
  `;
}

function wireCardioBlock(block, week, sessionIndex, session, exs, container) {
  const exIndex = Number(block.getAttribute('data-ex-index'));
  const e = exs[exIndex];

  block.querySelector('[data-detail-toggle]').addEventListener('click', () => {
    block.querySelector('[data-detail-body]').classList.toggle('hidden');
  });

  const doneCb = block.querySelector('[data-ex-done]');
  doneCb.addEventListener('change', () => {
    setExerciseDone(week, sessionIndex, session.label, e.name, doneCb.checked);
    block.classList.toggle('ex-done', doneCb.checked);
    updateProgressBar(container, week, sessionIndex, exs);
  });

  block.querySelector('[data-cardio-duration]').addEventListener('input', (ev) => {
    setCardioExerciseLog(week, sessionIndex, session.label, e.name, { duration: ev.target.value });
  });
  block.querySelector('[data-cardio-distance]').addEventListener('input', (ev) => {
    setCardioExerciseLog(week, sessionIndex, session.label, e.name, { distanceOrLevel: ev.target.value });
  });
}

// Each exercise block is wired independently and re-wired in isolation
// after an add/remove-set re-render, so listeners never stack up on
// sibling exercises.
function wireExerciseBlock(block, week, sessionIndex, session, exs, scan, container) {
  if (block.hasAttribute('data-cardio-block')) {
    wireCardioBlock(block, week, sessionIndex, session, exs, container);
    return;
  }
  const exIndex = Number(block.getAttribute('data-ex-index'));
  const e = exs[exIndex];

  block.querySelector('[data-detail-toggle]').addEventListener('click', () => {
    block.querySelector('[data-detail-body]').classList.toggle('hidden');
  });

  const doneCb = block.querySelector('[data-ex-done]');
  doneCb.addEventListener('change', () => {
    setExerciseDone(week, sessionIndex, session.label, e.name, doneCb.checked);
    block.classList.toggle('ex-done', doneCb.checked);
    updateProgressBar(container, week, sessionIndex, exs);
  });

  const notesInput = block.querySelector('[data-ex-notes]');
  notesInput.addEventListener('input', () => {
    setExerciseNotes(week, sessionIndex, session.label, e.name, notesInput.value);
  });

  block.querySelector('[data-add-set]').addEventListener('click', () => {
    addSet(week, sessionIndex, session.label, e.name, computePrefill(week, sessionIndex, e.name, scan));
    refreshExercise(block, week, sessionIndex, session, exs, scan, exIndex, container);
  });

  wireDetailControls(block, e.name);
  wireSetRows(block, week, sessionIndex, session, exs, scan, exIndex, container, null);
}

function wireDetailControls(root, name) {
  const overrideBtn = root.querySelector('[data-rest-override]');
  if (overrideBtn) {
    overrideBtn.addEventListener('click', () => {
      const current = getRestOverride(name);
      const next = OVERRIDE_CYCLE[(OVERRIDE_CYCLE.indexOf(current) + 1) % OVERRIDE_CYCLE.length];
      setRestOverride(name, next);
      overrideBtn.textContent = `${restOverrideLabel(name)} ▾`;
    });
  }
  const platesToggle = root.querySelector('[data-plates-toggle]');
  if (platesToggle) {
    const panel = root.querySelector('[data-plates-panel]');
    platesToggle.addEventListener('click', () => {
      panel.classList.toggle('hidden');
      if (!panel.classList.contains('hidden')) renderPlatesOut(panel);
    });
    panel.querySelector('[data-plates-input]').addEventListener('input', () => renderPlatesOut(panel));
  }
}

// onAdvance: focus mode passes a callback fired when every set of the
// exercise is done (auto-advance); list mode passes null.
function wireSetRows(root, week, sessionIndex, session, exs, scan, exIndex, container, onAdvance) {
  const e = exs[exIndex];
  const baseline = scan.get(e.name).baseline;

  root.querySelectorAll('.set-row').forEach((row) => {
    const setId = row.getAttribute('data-set-id');

    row.querySelectorAll('[data-set-field]').forEach((input) => {
      input.addEventListener('input', () => {
        updateSet(week, sessionIndex, session.label, e.name, setId, { [input.getAttribute('data-set-field')]: input.value });
        evalPRRow(row, baseline);
      });
    });

    row.querySelector('[data-set-done]').addEventListener('click', () => {
      const nowDone = !row.classList.contains('set-done');
      updateSet(week, sessionIndex, session.label, e.name, setId, { done: nowDone });
      row.classList.toggle('set-done', nowDone);
      row.querySelector('[data-set-done]').setAttribute('aria-pressed', nowDone ? 'true' : 'false');
      if (nowDone) {
        // §A: stamp the true session start on the first completed set.
        setSessionStartedAt(week, sessionIndex, session.label, new Date().toISOString());
        startRestTimer(e.name, row.querySelector('[data-rest-chip]'));
        if (onAdvance) {
          const log = getSessionLog(week, sessionIndex);
          const sets = (log.exercises[e.name] || {}).sets || [];
          if (sets.length && sets.every((s) => s.done)) onAdvance();
        }
      }
    });

    row.querySelector('[data-remove-set]').addEventListener('click', () => {
      removeSet(week, sessionIndex, session.label, e.name, setId);
      const block = root.closest('.exercise-block') || root;
      if (block.classList.contains('focus-card')) {
        renderSession(container, week, sessionIndex, session);
      } else {
        refreshExercise(block, week, sessionIndex, session, exs, scan, exIndex, container);
      }
    });
  });
}

// Prefill from the previous set in this session; for the first set, fall
// back to the last real set of the most recent previous log.
function computePrefill(week, sessionIndex, exerciseName, scan) {
  const log = getSessionLog(week, sessionIndex);
  const sets = (log && log.exercises[exerciseName] && log.exercises[exerciseName].sets) || [];
  const lastReal = [...sets].reverse().find((s) => s.weight !== '' || s.reps !== '');
  if (lastReal) return { weight: lastReal.weight, reps: lastReal.reps };
  const prev = scan.get(exerciseName).prev;
  if (prev) {
    const prevReal = [...prev.exercise.sets].reverse().find((s) => s.weight !== '' || s.reps !== '');
    if (prevReal) return { weight: prevReal.weight, reps: prevReal.reps };
  }
  return {};
}

function evalPRRow(row, baseline) {
  const set = {
    weight: row.querySelector('[data-set-field="weight"]').value,
    reps: row.querySelector('[data-set-field="reps"]').value,
  };
  row.classList.toggle('set-pr', isPRSet(set, baseline));
}

function updateProgressBar(container, week, sessionIndex, exs) {
  const fill = container.querySelector('#session-progress-fill');
  if (fill) {
    const done = exerciseProgress(week, sessionIndex, exs);
    fill.style.width = `${(done / exs.length) * 100}%`;
  }
}

function refreshExercise(block, week, sessionIndex, session, exs, scan, exIndex, container) {
  const e = exs[exIndex];
  const wrapper = document.createElement('div');
  wrapper.innerHTML = exerciseBlock(week, sessionIndex, e, exIndex, scan).trim();
  const newBlock = wrapper.firstElementChild;
  // Preserve the open/closed state of the detail panel across re-renders.
  const oldDetail = block.querySelector('[data-detail-body]');
  if (oldDetail && !oldDetail.classList.contains('hidden')) {
    newBlock.querySelector('[data-detail-body]').classList.remove('hidden');
  }
  block.replaceWith(newBlock);
  wireExerciseBlock(newBlock, week, sessionIndex, session, exs, scan, container);
  wireEditControls(newBlock, week, sessionIndex, session, exs, container);
}

// --- §C3: Focus mode — one exercise per screen -------------------------------

function focusBody(week, sessionIndex, session, exs, scan) {
  focusIndex = Math.min(Math.max(focusIndex, 0), exs.length - 1);
  const e = exs[focusIndex];
  if (e.def.type === 'cardio') {
    return `
    <div class="focus-wrap" id="focus-wrap">
      ${focusDots(week, sessionIndex, exs)}
      ${cardioBlock(week, sessionIndex, e, focusIndex).replace('class="exercise-block cardio-ex-block', 'class="exercise-block focus-card cardio-ex-block')}
      ${focusNav(exs)}
    </div>
  `;
  }
  const cue = getExerciseCue(e.name) || getExerciseCue(e.def.name);
  const { prev, baseline } = scan.get(e.name);
  const log = getSessionLog(week, sessionIndex);
  const exLog = (log && log.exercises[e.name]) || { sets: [], done: false, notes: '' };

  return `
    <div class="focus-wrap" id="focus-wrap">
      ${focusDots(week, sessionIndex, exs)}

      <div class="exercise-block focus-card ${exLog.done ? 'ex-done' : ''}" data-ex-index="${focusIndex}">
        <div class="exercise-head">
          <span class="focus-ex-name">${escapeHtml(e.name)}${e.swapped ? ' <span class="badge badge-home">home</span>' : ''}</span>
          ${editControlsHtml(e, focusIndex)}
          <label class="ex-done-check">
            <input type="checkbox" data-focus-ex-done ${exLog.done ? 'checked' : ''} aria-label="Exercise done" />
          </label>
        </div>
        <div class="exercise-prescription">${escapeHtml(e.def.prescription)} <span class="muted">· ${escapeHtml(e.def.tempo)}</span></div>
        ${cue ? `<div class="focus-cue">${cueHtml(cue)}</div>` : ''}
        <div class="detail-controls">
          ${restOverrideControl(e.name)}
          ${isBarbellLift(e.name) ? `<button class="pill-btn" data-plates-toggle>Plates</button>` : ''}
        </div>
        ${isBarbellLift(e.name) ? platesPanel(e.name, week, sessionIndex, baseline) : ''}
        ${prevLogHtml(prev)}
        <div class="set-list">
          ${exLog.sets.map((s) => setRow(s, isPRSet(s, baseline))).join('')}
        </div>
        <button class="add-set-btn" data-focus-add-set>+ Add set</button>
        <input type="text" class="ex-notes" data-focus-notes placeholder="Notes (optional)" value="${escapeHtml(exLog.notes)}" />
      </div>

      ${focusNav(exs)}
    </div>
  `;
}

function focusDots(week, sessionIndex, exs) {
  const log = getSessionLog(week, sessionIndex);
  return `<div class="focus-dots" aria-label="Exercises">
    ${exs.map((x, i) => {
      const xDone = log && log.exercises[x.name] && log.exercises[x.name].done;
      return `<button class="focus-dot ${xDone ? 'dot-filled' : ''} ${i === focusIndex ? 'dot-current' : ''}" data-focus-jump="${i}" aria-label="Exercise ${i + 1}"></button>`;
    }).join('')}
  </div>`;
}

function focusNav(exs) {
  return `<div class="focus-nav">
    <button class="focus-nav-btn" data-focus-prev ${focusIndex === 0 ? 'disabled' : ''}>‹ Prev</button>
    <span class="focus-count muted">${focusIndex + 1} / ${exs.length}</span>
    <button class="focus-nav-btn" data-focus-next ${focusIndex === exs.length - 1 ? 'disabled' : ''}>Next ›</button>
  </div>`;
}

function wireFocus(container, week, sessionIndex, session, exs, scan) {
  const rerender = () => renderSession(container, week, sessionIndex, session);
  const e = exs[focusIndex];

  if (e.def.type === 'cardio') {
    wireCardioBlock(container.querySelector('[data-cardio-block]'), week, sessionIndex, session, exs, container);
  }

  container.querySelectorAll('[data-focus-jump]').forEach((dot) => {
    dot.addEventListener('click', () => {
      focusIndex = Number(dot.getAttribute('data-focus-jump'));
      rerender();
    });
  });

  const prevBtn = container.querySelector('[data-focus-prev]');
  const nextBtn = container.querySelector('[data-focus-next]');
  if (prevBtn) prevBtn.addEventListener('click', () => { focusIndex -= 1; rerender(); });
  if (nextBtn) nextBtn.addEventListener('click', () => { focusIndex += 1; rerender(); });

  const doneCb = container.querySelector('[data-focus-ex-done]');
  if (doneCb) doneCb.addEventListener('change', () => {
    setExerciseDone(week, sessionIndex, session.label, e.name, doneCb.checked);
    updateProgressBar(container, week, sessionIndex, exs);
    container.querySelector('.focus-card').classList.toggle('ex-done', doneCb.checked);
    const dot = container.querySelectorAll('.focus-dot')[focusIndex];
    if (dot) dot.classList.toggle('dot-filled', doneCb.checked);
  });

  const focusNotes = container.querySelector('[data-focus-notes]');
  if (focusNotes) focusNotes.addEventListener('input', (ev) => {
    setExerciseNotes(week, sessionIndex, session.label, e.name, ev.target.value);
  });

  const focusAdd = container.querySelector('[data-focus-add-set]');
  if (focusAdd) focusAdd.addEventListener('click', () => {
    addSet(week, sessionIndex, session.label, e.name, computePrefill(week, sessionIndex, e.name, scan));
    rerender();
  });

  if (e.def.type !== 'cardio') wireDetailControls(container.querySelector('.focus-card'), e.name);

  // Auto-advance to the next incomplete exercise 400ms after the last set
  // of this exercise is marked done.
  if (e.def.type === 'cardio') return;
  wireSetRows(container.querySelector('.focus-card'), week, sessionIndex, session, exs, scan, focusIndex, container, () => {
    setTimeout(() => {
      const log = getSessionLog(week, sessionIndex);
      for (let i = focusIndex + 1; i < exs.length; i += 1) {
        const exLog = log && log.exercises[exs[i].name];
        if (!exLog || !exLog.done) {
          focusIndex = i;
          rerender();
          return;
        }
      }
    }, 400);
  });
}
