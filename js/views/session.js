import { getWeek, getExerciseCue } from '../planData.js';
import { escapeHtml } from '../utils.js';
import {
  getSessionLog,
  addSet,
  updateSet,
  removeSet,
  setExerciseDone,
  setExerciseNotes,
  setSessionDone,
  getMostRecentPreviousLog,
  findPreviousExerciseLogs,
  addShoulderCheck,
  hasShoulderCheck,
  getRestTimerSeconds,
  cycleRestTimerSeconds,
} from '../store.js';
import { navigate } from '../router.js';
import { startRestTimer } from '../timer.js';
import { sparklineSVG } from '../charts.js';

// Set when the user has just marked a session complete this visit, so the
// shoulder-check prompt appears once rather than on every future render.
let pendingShoulderCheck = null;

export function render(container, params) {
  const week = parseInt(params.week, 10);
  const sessionIndex = parseInt(params.sessionIndex, 10);
  const weekData = getWeek(week);
  const session = weekData && weekData.sessions[sessionIndex];

  if (!session) {
    container.innerHTML = `<p class="empty-state">Session not found.</p>`;
    return;
  }

  renderSession(container, week, sessionIndex, session);
}

function exerciseProgress(week, sessionIndex, session) {
  const log = getSessionLog(week, sessionIndex);
  if (!log) return 0;
  let done = 0;
  for (const ex of session.exercises) {
    if (log.exercises[ex.name] && log.exercises[ex.name].done) done += 1;
  }
  return done;
}

function renderSession(container, week, sessionIndex, session) {
  const log = getSessionLog(week, sessionIndex);
  const sessionDone = !!(log && log.done);
  const doneEx = exerciseProgress(week, sessionIndex, session);
  const totalEx = session.exercises.length;
  const checkKey = `${week}_${sessionIndex}`;
  const showShoulderPrompt = pendingShoulderCheck === checkKey && !hasShoulderCheck(week, sessionIndex);

  container.innerHTML = `
    <div class="session-header">
      <button class="back-btn" id="back-to-week">‹ Week ${week}</button>
      <h1 class="session-title">${escapeHtml(session.label)}</h1>
      <div class="session-progress" role="progressbar" aria-valuenow="${doneEx}" aria-valuemax="${totalEx}" aria-label="Exercises done">
        <div class="session-progress-fill" id="session-progress-fill" style="width:${totalEx ? (doneEx / totalEx) * 100 : 0}%"></div>
      </div>
      <div class="session-controls">
        <label class="session-done-toggle ${sessionDone ? 'is-done' : ''}">
          <input type="checkbox" id="session-done-checkbox" ${sessionDone ? 'checked' : ''} />
          <span>${sessionDone ? 'Session complete ✅' : 'Mark session complete'}</span>
        </label>
        <button class="rest-config" id="rest-config" title="Rest timer duration">Rest ${getRestTimerSeconds()}s</button>
      </div>
      ${showShoulderPrompt ? shoulderPrompt() : ''}
    </div>
    <div class="exercise-list" id="exercise-list"></div>
  `;

  container.querySelector('#back-to-week').addEventListener('click', () => navigate(`/home/${week}`));

  container.querySelector('#session-done-checkbox').addEventListener('change', (e) => {
    setSessionDone(week, sessionIndex, session.label, e.target.checked);
    pendingShoulderCheck = e.target.checked && !hasShoulderCheck(week, sessionIndex) ? checkKey : null;
    renderSession(container, week, sessionIndex, session);
  });

  container.querySelector('#rest-config').addEventListener('click', (e) => {
    e.target.textContent = `Rest ${cycleRestTimerSeconds()}s`;
  });

  if (showShoulderPrompt) wireShoulderPrompt(container, week, sessionIndex);

  const list = container.querySelector('#exercise-list');
  list.innerHTML = session.exercises.map((ex, i) => exerciseBlock(week, sessionIndex, session.label, ex, i)).join('');
  list.querySelectorAll('.exercise-block').forEach((block) => wireExerciseBlock(block, week, sessionIndex, session, container));
}

// §2.3 — inline post-session pain check (non-blocking; skippable).
function shoulderPrompt() {
  return `
    <div class="shoulder-prompt" id="shoulder-prompt">
      <div class="shoulder-prompt-title">Shoulder check — pain right now?</div>
      <div class="shoulder-prompt-chips">
        ${Array.from({ length: 11 }, (_, n) => `<button class="pain-chip" data-pain="${n}">${n}</button>`).join('')}
      </div>
      <button class="text-btn shoulder-skip" data-pain-skip>Skip</button>
    </div>
  `;
}

function wireShoulderPrompt(container, week, sessionIndex) {
  const prompt = container.querySelector('#shoulder-prompt');
  prompt.querySelectorAll('[data-pain]').forEach((btn) => {
    btn.addEventListener('click', () => {
      addShoulderCheck({
        date: new Date().toISOString().slice(0, 10),
        week,
        sessionIndex,
        pain: Number(btn.getAttribute('data-pain')),
      });
      pendingShoulderCheck = null;
      prompt.innerHTML = `<div class="shoulder-prompt-title">Logged ✅ — see the trend in Progress.</div>`;
      setTimeout(() => prompt.remove(), 2200);
    });
  });
  prompt.querySelector('[data-pain-skip]').addEventListener('click', () => {
    pendingShoulderCheck = null;
    prompt.remove();
  });
}

// §2.1/§2.3 PR baseline: the heaviest set (tiebreak: more reps) from the most
// recent previous log of this exercise. A set is a PR when it's strictly
// heavier at >= that set's reps.
function prBaseline(exerciseName, week, sessionIndex) {
  const prev = getMostRecentPreviousLog(exerciseName, week, sessionIndex);
  if (!prev) return null;
  let best = null;
  for (const s of prev.exercise.sets) {
    const w = parseFloat(s.weight);
    const r = parseFloat(s.reps);
    if (Number.isNaN(w) || Number.isNaN(r)) continue;
    if (!best || w > best.weight || (w === best.weight && r > best.reps)) best = { weight: w, reps: r };
  }
  return best;
}

function isPRSet(set, baseline) {
  if (!baseline) return false;
  const w = parseFloat(set.weight);
  const r = parseFloat(set.reps);
  if (Number.isNaN(w) || Number.isNaN(r)) return false;
  return w > baseline.weight && r >= baseline.reps;
}

function exerciseBlock(week, sessionIndex, sessionLabel, exercise, exIndex) {
  const cue = getExerciseCue(exercise.name);
  const prevLog = getMostRecentPreviousLog(exercise.name, week, sessionIndex);
  const baseline = prBaseline(exercise.name, week, sessionIndex);
  const log = getSessionLog(week, sessionIndex);
  const exLog = (log && log.exercises[exercise.name]) || { sets: [], done: false, notes: '' };
  const history = findPreviousExerciseLogs(exercise.name, week, sessionIndex);

  return `
    <div class="exercise-block ${exLog.done ? 'ex-done' : ''}" data-ex-index="${exIndex}" data-ex-name="${escapeHtml(exercise.name)}">
      <div class="exercise-head">
        <button class="exercise-name-btn" data-detail-toggle>
          ${escapeHtml(exercise.name)} <span class="info-dot">ⓘ</span>
        </button>
        <label class="ex-done-check">
          <input type="checkbox" data-ex-done="${exIndex}" ${exLog.done ? 'checked' : ''} aria-label="Exercise done" />
        </label>
      </div>
      <div class="exercise-prescription">${escapeHtml(exercise.prescription)} <span class="muted">· ${escapeHtml(exercise.tempo)}</span></div>

      <div class="exercise-detail hidden" data-detail-body>
        ${cue ? `
          <p><strong>Cue:</strong> ${escapeHtml(cue[0])}</p>
          ${cue[1] && cue[1] !== '—' ? `<p><strong>Swap:</strong> ${escapeHtml(cue[1])}</p>` : ''}
        ` : ''}
        ${historySection(history)}
      </div>

      ${prevLog ? `<div class="prev-log">
        <span class="prev-log-label">Last time (W${prevLog.week} ${escapeHtml(prevLog.sessionLabel.split('·')[0].trim())}):</span>
        <span class="prev-log-sets">${formatSets(prevLog.exercise.sets)}</span>
        <span class="prev-log-hint">Beat it 💪</span>
      </div>` : ''}

      <div class="set-list" data-set-list="${exIndex}">
        ${exLog.sets.map((s) => setRow(s, isPRSet(s, baseline))).join('')}
      </div>
      <button class="add-set-btn" data-add-set="${exIndex}">+ Add set</button>

      <input type="text" class="ex-notes" data-ex-notes="${exIndex}" placeholder="Notes (optional)" value="${escapeHtml(exLog.notes)}" />
    </div>
  `;
}

function formatSets(sets) {
  return sets
    .filter((s) => s.weight !== '' || s.reps !== '')
    .map((s) => `${escapeHtml(s.weight) || '-'}×${escapeHtml(s.reps) || '-'}`)
    .join(', ');
}

// §2.4 — previous logged instances, newest first, + top-set sparkline.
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
    </div>
  `;
}

// Each exercise block is wired independently and re-wired in isolation
// after an add/remove-set re-render, so listeners never stack up on
// sibling exercises.
function wireExerciseBlock(block, week, sessionIndex, session, container) {
  const exIndex = Number(block.getAttribute('data-ex-index'));
  const exercise = session.exercises[exIndex];
  const baseline = prBaseline(exercise.name, week, sessionIndex);

  block.querySelector('[data-detail-toggle]').addEventListener('click', () => {
    block.querySelector('[data-detail-body]').classList.toggle('hidden');
  });

  const doneCb = block.querySelector('[data-ex-done]');
  doneCb.addEventListener('change', () => {
    setExerciseDone(week, sessionIndex, session.label, exercise.name, doneCb.checked);
    block.classList.toggle('ex-done', doneCb.checked);
    // Keep the sticky header progress bar in sync without a full re-render.
    const fill = container.querySelector('#session-progress-fill');
    if (fill) {
      const done = exerciseProgress(week, sessionIndex, session);
      fill.style.width = `${(done / session.exercises.length) * 100}%`;
    }
  });

  const notesInput = block.querySelector('[data-ex-notes]');
  notesInput.addEventListener('input', () => {
    setExerciseNotes(week, sessionIndex, session.label, exercise.name, notesInput.value);
  });

  block.querySelector('[data-add-set]').addEventListener('click', () => {
    addSet(week, sessionIndex, session.label, exercise.name, computePrefill(week, sessionIndex, exercise.name));
    refreshExercise(block, week, sessionIndex, session, exIndex, container);
  });

  block.querySelectorAll('.set-row').forEach((row) => {
    const setId = row.getAttribute('data-set-id');

    row.querySelectorAll('[data-set-field]').forEach((input) => {
      input.addEventListener('input', () => {
        updateSet(week, sessionIndex, session.label, exercise.name, setId, { [input.getAttribute('data-set-field')]: input.value });
        evalPRRow(row, baseline);
      });
    });

    row.querySelector('[data-set-done]').addEventListener('click', () => {
      const nowDone = !row.classList.contains('set-done');
      updateSet(week, sessionIndex, session.label, exercise.name, setId, { done: nowDone });
      row.classList.toggle('set-done', nowDone);
      row.querySelector('[data-set-done]').setAttribute('aria-pressed', nowDone ? 'true' : 'false');
      if (nowDone) startRestTimer();
    });

    row.querySelector('[data-remove-set]').addEventListener('click', () => {
      removeSet(week, sessionIndex, session.label, exercise.name, setId);
      refreshExercise(block, week, sessionIndex, session, exIndex, container);
    });
  });
}

// Prefill from the previous set in this session; for the first set, fall
// back to the last real set of the most recent previous log (§2.1).
function computePrefill(week, sessionIndex, exerciseName) {
  const log = getSessionLog(week, sessionIndex);
  const sets = (log && log.exercises[exerciseName] && log.exercises[exerciseName].sets) || [];
  const lastReal = [...sets].reverse().find((s) => s.weight !== '' || s.reps !== '');
  if (lastReal) return { weight: lastReal.weight, reps: lastReal.reps };
  const prev = getMostRecentPreviousLog(exerciseName, week, sessionIndex);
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

function refreshExercise(block, week, sessionIndex, session, exIndex, container) {
  const exercise = session.exercises[exIndex];
  const wrapper = document.createElement('div');
  wrapper.innerHTML = exerciseBlock(week, sessionIndex, session.label, exercise, exIndex).trim();
  const newBlock = wrapper.firstElementChild;
  // Preserve the open/closed state of the detail panel across re-renders.
  if (!block.querySelector('[data-detail-body]').classList.contains('hidden')) {
    newBlock.querySelector('[data-detail-body]').classList.remove('hidden');
  }
  block.replaceWith(newBlock);
  wireExerciseBlock(newBlock, week, sessionIndex, session, container);
}
