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
} from '../store.js';
import { navigate } from '../router.js';

export function render(container, params) {
  const week = parseInt(params.week, 10);
  const sessionIndex = parseInt(params.sessionIndex, 10);
  const weekData = getWeek(week);
  const session = weekData.sessions[sessionIndex];

  if (!session) {
    container.innerHTML = `<p class="empty-state">Session not found.</p>`;
    return;
  }

  renderSession(container, week, sessionIndex, weekData, session);
}

function renderSession(container, week, sessionIndex, weekData, session) {
  const log = getSessionLog(week, sessionIndex);
  const sessionDone = !!(log && log.done);

  container.innerHTML = `
    <div class="session-header">
      <button class="back-btn" id="back-to-week">‹ Week ${week}</button>
      <h1 class="session-title">${escapeHtml(session.label)}</h1>
      <label class="session-done-toggle ${sessionDone ? 'is-done' : ''}">
        <input type="checkbox" id="session-done-checkbox" ${sessionDone ? 'checked' : ''} />
        <span>${sessionDone ? 'Session complete ✅' : 'Mark session complete'}</span>
      </label>
    </div>
    <div class="exercise-list" id="exercise-list"></div>
  `;

  container.querySelector('#back-to-week').addEventListener('click', () => navigate(`/home/${week}`));
  container.querySelector('#session-done-checkbox').addEventListener('change', (e) => {
    setSessionDone(week, sessionIndex, session.label, e.target.checked);
    renderSession(container, week, sessionIndex, weekData, session);
  });

  const list = container.querySelector('#exercise-list');
  list.innerHTML = session.exercises.map((ex, i) => exerciseBlock(week, sessionIndex, session.label, ex, i)).join('');
  list.querySelectorAll('.exercise-block').forEach((block) => wireExerciseBlock(block, week, sessionIndex, session));
}

function exerciseBlock(week, sessionIndex, sessionLabel, exercise, exIndex) {
  const cue = getExerciseCue(exercise.name);
  const prevLog = getMostRecentPreviousLog(exercise.name, week, sessionIndex);
  const log = getSessionLog(week, sessionIndex);
  const exLog = (log && log.exercises[exercise.name]) || { sets: [], done: false, notes: '' };

  return `
    <div class="exercise-block ${exLog.done ? 'ex-done' : ''}" data-ex-index="${exIndex}" data-ex-name="${escapeHtml(exercise.name)}">
      <div class="exercise-head">
        <button class="exercise-name-btn" data-cue-toggle="${exIndex}">
          ${escapeHtml(exercise.name)} <span class="info-dot">${cue ? 'ⓘ' : ''}</span>
        </button>
        <label class="ex-done-check">
          <input type="checkbox" data-ex-done="${exIndex}" ${exLog.done ? 'checked' : ''} />
        </label>
      </div>
      <div class="exercise-prescription">${escapeHtml(exercise.prescription)} <span class="muted">· ${escapeHtml(exercise.tempo)}</span></div>

      ${cue ? `<div class="exercise-cue hidden" data-cue-body="${exIndex}">
        <p><strong>Cue:</strong> ${escapeHtml(cue[0])}</p>
        ${cue[1] && cue[1] !== '—' ? `<p><strong>Swap:</strong> ${escapeHtml(cue[1])}</p>` : ''}
      </div>` : ''}

      ${prevLog ? `<div class="prev-log">
        <span class="prev-log-label">Last time (W${prevLog.week} ${escapeHtml(prevLog.sessionLabel.split('·')[0].trim())}):</span>
        <span class="prev-log-sets">${prevLog.exercise.sets
          .filter((s) => s.weight !== '' || s.reps !== '')
          .map((s) => `${escapeHtml(s.weight) || '-'}×${escapeHtml(s.reps) || '-'}`)
          .join(', ')}</span>
        <span class="prev-log-hint">Beat it 💪</span>
      </div>` : ''}

      <div class="set-list" data-set-list="${exIndex}">
        ${exLog.sets.map((s) => setRow(exIndex, s)).join('')}
      </div>
      <button class="add-set-btn" data-add-set="${exIndex}">+ Add set</button>

      <input type="text" class="ex-notes" data-ex-notes="${exIndex}" placeholder="RPE / notes (optional)" value="${escapeHtml(exLog.notes)}" />
    </div>
  `;
}

function setRow(exIndex, set) {
  return `
    <div class="set-row" data-set-id="${set.id}">
      <input type="number" inputmode="decimal" step="any" class="set-input weight" placeholder="kg" value="${escapeHtml(set.weight)}" data-set-field="weight" />
      <span class="set-x">×</span>
      <input type="number" inputmode="numeric" class="set-input reps" placeholder="reps" value="${escapeHtml(set.reps)}" data-set-field="reps" />
      <input type="text" inputmode="decimal" class="set-input rpe" placeholder="RPE" value="${escapeHtml(set.rpe)}" data-set-field="rpe" />
      <button class="remove-set-btn" data-remove-set aria-label="Remove set">×</button>
    </div>
  `;
}

// Each exercise block is wired independently and re-wired in isolation
// after an add/remove-set re-render, so listeners never stack up on
// sibling exercises.
function wireExerciseBlock(block, week, sessionIndex, session) {
  const exIndex = Number(block.getAttribute('data-ex-index'));
  const exercise = session.exercises[exIndex];

  const cueToggle = block.querySelector('[data-cue-toggle]');
  if (cueToggle) {
    cueToggle.addEventListener('click', () => {
      const body = block.querySelector('[data-cue-body]');
      if (body) body.classList.toggle('hidden');
    });
  }

  const doneCb = block.querySelector('[data-ex-done]');
  doneCb.addEventListener('change', () => {
    setExerciseDone(week, sessionIndex, session.label, exercise.name, doneCb.checked);
    block.classList.toggle('ex-done', doneCb.checked);
  });

  const notesInput = block.querySelector('[data-ex-notes]');
  notesInput.addEventListener('input', () => {
    setExerciseNotes(week, sessionIndex, session.label, exercise.name, notesInput.value);
  });

  const addSetBtn = block.querySelector('[data-add-set]');
  addSetBtn.addEventListener('click', () => {
    addSet(week, sessionIndex, session.label, exercise.name);
    refreshExercise(block, week, sessionIndex, session, exIndex);
  });

  block.querySelectorAll('[data-set-field]').forEach((input) => {
    input.addEventListener('input', () => {
      const setId = input.closest('.set-row').getAttribute('data-set-id');
      updateSet(week, sessionIndex, session.label, exercise.name, setId, { [input.getAttribute('data-set-field')]: input.value });
    });
  });

  block.querySelectorAll('[data-remove-set]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const setId = btn.closest('.set-row').getAttribute('data-set-id');
      removeSet(week, sessionIndex, session.label, exercise.name, setId);
      refreshExercise(block, week, sessionIndex, session, exIndex);
    });
  });
}

function refreshExercise(block, week, sessionIndex, session, exIndex) {
  const exercise = session.exercises[exIndex];
  const wrapper = document.createElement('div');
  wrapper.innerHTML = exerciseBlock(week, sessionIndex, session.label, exercise, exIndex).trim();
  const newBlock = wrapper.firstElementChild;
  block.replaceWith(newBlock);
  wireExerciseBlock(newBlock, week, sessionIndex, session);
}
