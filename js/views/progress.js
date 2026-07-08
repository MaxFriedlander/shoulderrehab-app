import { escapeHtml, formatDateHuman } from '../utils.js';
import { getCheckins, addCheckin, deleteCheckin, getShoulderChecks, getAllSessionLogs } from '../store.js';
import { lineChartSVG } from '../charts.js';
import { PATTERNS, weeklyBestForPattern, overallBest } from '../patterns.js';

// v2 slimmed the form (§3.1); HISTORY_FIELDS keeps every key ever written
// so old check-ins (waist, sleep, manual lifts, …) still render in History.
const FORM_FIELDS = [
  { key: 'bodyweight', label: 'Bodyweight (kg)', type: 'number' },
  { key: 'energy', label: 'Energy (1-5)', type: 'number' },
  { key: 'kneePainR', label: 'Knee AM pain R (0-10)', type: 'number' },
  { key: 'shoulderPain', label: 'Shoulder pain (0-10)', type: 'number' },
];

const TOGGLE_FIELDS = [
  { key: 'cardioToday', label: 'Cardio today' },
  { key: 'shoulderRehabToday', label: 'Shoulder rehab done today' },
  { key: 'bendToday', label: 'Bend today' },
];

const HISTORY_FIELDS = [
  { key: 'bodyweight', label: 'Bodyweight' },
  { key: 'waist', label: 'Waist' },
  { key: 'sleep', label: 'Sleep' },
  { key: 'energy', label: 'Energy' },
  { key: 'kneePainL', label: 'Knee AM pain L' },
  { key: 'kneePainR', label: 'Knee AM pain R' },
  { key: 'shoulderPain', label: 'Shoulder pain' },
  { key: 'cardioToday', label: 'Cardio today' },
  { key: 'shoulderRehabToday', label: 'Shoulder rehab' },
  { key: 'bendToday', label: 'Bend today' },
  { key: 'squat', label: 'Squat top set' },
  { key: 'hinge', label: 'Hinge top set' },
  { key: 'press', label: 'Press top set' },
  { key: 'pull', label: 'Pull top set' },
];

export function render(container) {
  renderAll(container);
}

function renderAll(container) {
  const checkins = getCheckins();

  container.innerHTML = `
    <h1 class="page-title">Progress</h1>

    <section class="card">
      <h2 class="section-title">New check-in</h2>
      <form id="checkin-form" class="checkin-form">
        <label class="field">
          <span>Date</span>
          <input type="date" name="date" value="${new Date().toISOString().slice(0, 10)}" required />
        </label>
        ${FORM_FIELDS.map(
          (f) => `
          <label class="field">
            <span>${escapeHtml(f.label)}</span>
            <input type="${f.type}" name="${f.key}" inputmode="decimal" step="any" />
          </label>`
        ).join('')}
        <div class="field field-full">
          <span>Today's habits — tap to mark yes</span>
          <div class="toggle-chip-row">
            ${TOGGLE_FIELDS.map(
              (t) => `<button type="button" class="toggle-chip" data-toggle="${t.key}">${escapeHtml(t.label)}</button>`
            ).join('')}
          </div>
        </div>
        <label class="field field-full">
          <span>Notes</span>
          <input type="text" name="notes" />
        </label>
        <button type="submit" class="primary-btn">Save check-in</button>
      </form>
    </section>

    <section class="card">
      <h2 class="section-title">Bodyweight trend</h2>
      <div class="chart-wrap">${lineChartSVG(checkinSeries(checkins, 'bodyweight'), { color: '#3b82f6', unit: 'kg' })}</div>
    </section>

    <section class="card">
      <h2 class="section-title">Lift progress</h2>
      <p class="muted lift-derived-note">Derived automatically from your logged sets.</p>
      <div class="lift-charts">
        ${PATTERNS.map(patternChart).join('')}
      </div>
    </section>

    <section class="card">
      <h2 class="section-title">Shoulder pain trend</h2>
      <div class="chart-wrap">${lineChartSVG(shoulderPainSeries(checkins), { color: '#f472b6' })}</div>
      <p class="muted">Post-session checks and check-in entries, merged by date.</p>
    </section>

    <section class="card">
      <h2 class="section-title">History</h2>
      <div class="checkin-history">
        ${checkins.length === 0 ? '<p class="empty-state">No check-ins yet.</p>' : checkins.slice().reverse().map(checkinRow).join('')}
      </div>
    </section>
  `;

  container.querySelectorAll('[data-toggle]').forEach((chip) => {
    chip.addEventListener('click', () => chip.classList.toggle('on'));
  });

  container.querySelector('#checkin-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    const entry = { date: form.date.value };
    for (const f of FORM_FIELDS) entry[f.key] = form[f.key].value;
    for (const t of TOGGLE_FIELDS) {
      entry[t.key] = form.querySelector(`[data-toggle="${t.key}"]`).classList.contains('on') ? 'y' : '';
    }
    entry.notes = form.notes.value;
    addCheckin(entry);
    renderAll(container);
  });

  container.querySelectorAll('[data-delete-checkin]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (confirm('Delete this check-in entry? This cannot be undone.')) {
        deleteCheckin(btn.getAttribute('data-delete-checkin'));
        renderAll(container);
      }
    });
  });
}

// §3.3 — per-pattern top-set weight per week, from session logs.
function patternChart(pattern) {
  const series = weeklyBestForPattern(getAllSessionLogs(), pattern);
  if (!series.length) {
    return `
      <div class="lift-chart">
        <div class="lift-chart-title">${escapeHtml(pattern.label)}</div>
        <p class="empty-state">No logged sets yet — they'll appear automatically.</p>
      </div>`;
  }
  const points = series.map((p) => ({ x: `W${p.week}`, y: p.weight }));
  const best = overallBest(series);
  return `
    <div class="lift-chart">
      <div class="lift-chart-title">${escapeHtml(pattern.label)}</div>
      ${lineChartSVG(points, { color: pattern.color, width: 300, height: 110, unit: 'kg' })}
      <div class="lift-best muted">Best: ${best.weight}kg × ${best.reps}, W${best.week}</div>
    </div>
  `;
}

// §3.4 — merge post-session shoulder checks with check-in shoulder-pain
// values into a single date-sorted series.
function shoulderPainSeries(checkins) {
  const points = [];
  for (const c of getShoulderChecks()) {
    if (c.pain != null && !Number.isNaN(Number(c.pain))) points.push({ date: c.date, y: Number(c.pain) });
  }
  for (const c of checkins) {
    if (c.shoulderPain !== '' && c.shoulderPain != null && !Number.isNaN(Number(c.shoulderPain))) {
      points.push({ date: c.date, y: Number(c.shoulderPain) });
    }
  }
  points.sort((a, b) => a.date.localeCompare(b.date));
  return points.map((p) => ({ x: shortDate(p.date), y: p.y }));
}

function checkinRow(c) {
  const parts = HISTORY_FIELDS.filter((f) => c[f.key] !== '' && c[f.key] != null)
    .map((f) => `<span class="checkin-chip">${escapeHtml(f.label)}: ${escapeHtml(c[f.key])}</span>`)
    .join('');
  return `
    <div class="checkin-row">
      <div class="checkin-row-head">
        <strong>${formatDateHuman(c.date)}</strong>
        <button class="text-btn danger" data-delete-checkin="${c.id}">Delete</button>
      </div>
      <div class="checkin-chips">${parts || '<span class="muted">No values</span>'}</div>
      ${c.notes ? `<p class="checkin-notes">${escapeHtml(c.notes)}</p>` : ''}
    </div>
  `;
}

function checkinSeries(checkins, key) {
  return checkins
    .filter((c) => c[key] !== '' && c[key] != null && !Number.isNaN(Number(c[key])))
    .map((c) => ({ x: shortDate(c.date), y: Number(c[key]) }));
}

function shortDate(iso) {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
