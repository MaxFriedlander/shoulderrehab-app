// V4 §2.4 — the plan-edit bottom sheet. One shared component for editing,
// swapping, removing and adding exercises. Every mutating action asks the
// scope (this week / from this week on / all weeks, defaulting to onward)
// and writes a planOverrides entry — the plan template itself is never
// touched.

import { escapeHtml } from '../utils.js';
import { getPlan, getExerciseCue } from '../planData.js';
import { addPlanOverride, getPlanOverridesArray } from '../store.js';

let sheetEl = null;

// All unique exercise names: template sessions + weekly cardio + homeSwaps
// targets + any names the user has created via overrides.
function allExerciseNames() {
  const names = new Set();
  const plan = getPlan();
  for (const w of plan.weeks) {
    for (const s of w.sessions) for (const e of s.exercises) names.add(e.name);
    for (const c of w.cardio) names.add(c.name);
  }
  for (const target of Object.values(plan.homeSwaps || {})) names.add(target);
  for (const ov of getPlanOverridesArray()) {
    if (ov.exercise && ov.exercise.name) names.add(ov.exercise.name);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

function close() {
  if (sheetEl) {
    sheetEl.remove();
    sheetEl = null;
  }
}

// opts: { week, sessionPrefix, index, exercise (effective def; null when
// adding), onDone(changed) }
export function openEditSheet(opts) {
  close();
  const isNew = !opts.exercise;
  const ex = opts.exercise || { name: '', prescription: '', tempo: '', type: 'strength' };
  const firstSwap = !localStorage.getItem('seenSwapHint');

  sheetEl = document.createElement('div');
  sheetEl.className = 'sheet-backdrop';
  sheetEl.innerHTML = `
    <div class="sheet" role="dialog" aria-label="${isNew ? 'Add exercise' : 'Edit exercise'}">
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <strong>${isNew ? 'Add exercise' : 'Edit exercise'}</strong>
        <button class="text-btn" data-sheet-close aria-label="Close">✕</button>
      </div>

      <label class="field field-full">
        <span>Name</span>
        <input type="text" data-ed-name value="${escapeHtml(ex.name)}" placeholder="Exercise name" />
      </label>
      <button class="pill-btn sheet-swap-toggle" data-swap-toggle>Swap — pick from the plan ▾</button>
      <div class="swap-panel hidden" data-swap-panel>
        <input type="text" class="swap-search" data-swap-search placeholder="Search exercises…" />
        <div class="swap-list" data-swap-list></div>
        ${firstSwap ? '<p class="muted swap-hint">History is tracked per exercise name — a swap starts a fresh history line; the old one comes back if you swap back.</p>' : ''}
      </div>

      <div class="sheet-two-col">
        <label class="field">
          <span>Sets × reps</span>
          <input type="text" data-ed-presc value="${escapeHtml(ex.prescription)}" placeholder="e.g. 3 × 10 @ RPE 7–8" />
        </label>
        <label class="field">
          <span>Tempo / notes</span>
          <input type="text" data-ed-tempo value="${escapeHtml(ex.tempo)}" placeholder="e.g. 2s" />
        </label>
      </div>
      <label class="check-row sheet-cardio-row">
        <input type="checkbox" data-ed-cardio ${ex.type === 'cardio' ? 'checked' : ''} />
        <span class="check-row-text"><strong>Cardio item</strong> <span class="muted">logs duration/distance instead of sets</span></span>
      </label>

      <div class="field field-full">
        <span>Apply to</span>
        <div class="segmented scope-seg" data-scope-seg>
          <button class="segment" data-scope="week">This week</button>
          <button class="segment active" data-scope="onward">From this week on</button>
          <button class="segment" data-scope="all">All weeks</button>
        </div>
      </div>

      <button class="primary-btn" data-sheet-save>${isNew ? 'Add exercise' : 'Save changes'}</button>
      ${isNew ? '' : '<button class="danger-btn sheet-remove" data-sheet-remove>Remove from plan</button>'}
    </div>
  `;
  document.body.appendChild(sheetEl);

  const q = (sel) => sheetEl.querySelector(sel);
  let scope = 'onward';

  sheetEl.addEventListener('click', (e) => {
    if (e.target === sheetEl) close();
  });
  q('[data-sheet-close]').addEventListener('click', close);

  sheetEl.querySelectorAll('[data-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      scope = btn.getAttribute('data-scope');
      sheetEl.querySelectorAll('[data-scope]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  // Swap picker
  const swapPanel = q('[data-swap-panel]');
  const swapList = q('[data-swap-list]');
  const renderSwapList = (filter = '') => {
    const f = filter.toLowerCase();
    const names = allExerciseNames().filter((n) => n.toLowerCase().includes(f)).slice(0, 40);
    swapList.innerHTML = names
      .map((n) => {
        const cue = getExerciseCue(n);
        return `<button class="swap-option" data-swap-name="${escapeHtml(n)}">
          <strong>${escapeHtml(n)}</strong>
          ${cue ? `<span class="muted">${escapeHtml(cue[0])}</span>` : ''}
        </button>`;
      })
      .join('') || '<p class="muted swap-empty">No matches.</p>';
    swapList.querySelectorAll('[data-swap-name]').forEach((btn) => {
      btn.addEventListener('click', () => {
        q('[data-ed-name]').value = btn.getAttribute('data-swap-name');
        localStorage.setItem('seenSwapHint', '1');
        swapPanel.classList.add('hidden');
      });
    });
  };
  q('[data-swap-toggle]').addEventListener('click', () => {
    swapPanel.classList.toggle('hidden');
    if (!swapPanel.classList.contains('hidden')) renderSwapList(q('[data-swap-search]').value);
  });
  q('[data-swap-search]').addEventListener('input', (e) => renderSwapList(e.target.value));

  q('[data-sheet-save]').addEventListener('click', () => {
    const name = q('[data-ed-name]').value.trim();
    const prescription = q('[data-ed-presc]').value.trim();
    const tempo = q('[data-ed-tempo]').value.trim();
    const type = q('[data-ed-cardio]').checked ? 'cardio' : 'strength';
    if (!name) { q('[data-ed-name]').focus(); return; }

    if (isNew) {
      addPlanOverride({
        target: { week: opts.week, session: opts.sessionPrefix, index: opts.index },
        scope,
        op: 'add',
        exercise: { name, prescription, tempo, type },
      });
    } else {
      // op:"edit" carries only changed fields (plan.md §2.2)
      const changed = {};
      if (name !== ex.name) changed.name = name;
      if (prescription !== ex.prescription) changed.prescription = prescription;
      if (tempo !== ex.tempo) changed.tempo = tempo;
      if (type !== (ex.type || 'strength')) changed.type = type;
      if (Object.keys(changed).length === 0) { close(); return; }
      addPlanOverride({
        target: { week: opts.week, session: opts.sessionPrefix, index: opts.index },
        scope,
        op: 'edit',
        exercise: changed,
      });
    }
    close();
    opts.onDone(true);
  });

  const removeBtn = q('[data-sheet-remove]');
  if (removeBtn) {
    removeBtn.addEventListener('click', () => {
      if (!confirm(`Remove "${ex.name}" (${scope === 'week' ? 'this week only' : scope === 'onward' ? 'from this week on' : 'all weeks'})?`)) return;
      addPlanOverride({
        target: { week: opts.week, session: opts.sessionPrefix, index: opts.index },
        scope,
        op: 'remove',
      });
      close();
      opts.onDone(true);
    });
  }
}
