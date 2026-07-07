import { escapeHtml, formatDateHuman } from '../utils.js';
import { getCheckins, addCheckin, deleteCheckin } from '../store.js';
import { lineChartSVG } from '../charts.js';

const FIELDS = [
  { key: 'bodyweight', label: 'Bodyweight (kg)', type: 'number' },
  { key: 'waist', label: 'Waist (cm)', type: 'number' },
  { key: 'sleep', label: 'Sleep (h)', type: 'number' },
  { key: 'energy', label: 'Energy (1-5)', type: 'number' },
  { key: 'kneePainL', label: 'Knee AM pain L (0-10)', type: 'number' },
  { key: 'kneePainR', label: 'Knee AM pain R (0-10)', type: 'number' },
  { key: 'shoulderPain', label: 'Shoulder pain (0-10)', type: 'number' },
  { key: 'cardioToday', label: 'Cardio today y/n', type: 'text' },
  { key: 'shoulderRehabToday', label: 'Shoulder rehab done today y/n', type: 'text' },
  { key: 'bendToday', label: 'Bend today y/n', type: 'text' },
  { key: 'squat', label: 'Squat top set', type: 'text' },
  { key: 'hinge', label: 'Hinge top set', type: 'text' },
  { key: 'press', label: 'Press top set', type: 'text' },
  { key: 'pull', label: 'Pull top set', type: 'text' },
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
        ${FIELDS.map(
          (f) => `
          <label class="field">
            <span>${escapeHtml(f.label)}</span>
            <input type="${f.type}" name="${f.key}" ${f.type === 'number' ? 'inputmode="decimal" step="any"' : ''} />
          </label>`
        ).join('')}
        <label class="field field-full">
          <span>Notes</span>
          <input type="text" name="notes" />
        </label>
        <button type="submit" class="primary-btn">Save check-in</button>
      </form>
    </section>

    <section class="card">
      <h2 class="section-title">Bodyweight trend</h2>
      <div class="chart-wrap">${lineChartSVG(seriesFor(checkins, 'bodyweight'), { color: '#3b82f6', unit: 'kg' })}</div>
    </section>

    <section class="card">
      <h2 class="section-title">Key lifts</h2>
      <div class="lift-charts">
        ${['squat', 'hinge', 'press', 'pull']
          .map(
            (key) => `
          <div class="lift-chart">
            <div class="lift-chart-title">${cap(key)}</div>
            ${lineChartSVG(numericSeriesFor(checkins, key), { color: liftColor(key), width: 300, height: 110 })}
          </div>`
          )
          .join('')}
      </div>
    </section>

    <section class="card">
      <h2 class="section-title">History</h2>
      <div class="checkin-history">
        ${checkins.length === 0 ? '<p class="empty-state">No check-ins yet.</p>' : checkins.slice().reverse().map(checkinRow).join('')}
      </div>
    </section>
  `;

  container.querySelector('#checkin-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    const entry = { date: form.date.value };
    for (const f of FIELDS) {
      entry[f.key] = form[f.key].value;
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

function checkinRow(c) {
  const parts = FIELDS.filter((f) => c[f.key] !== '' && c[f.key] != null)
    .map((f) => `<span class="checkin-chip">${escapeHtml(f.label.split(' (')[0])}: ${escapeHtml(c[f.key])}</span>`)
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

function seriesFor(checkins, key) {
  return checkins
    .filter((c) => c[key] !== '' && c[key] != null && !Number.isNaN(Number(c[key])))
    .map((c) => ({ x: shortDate(c.date), y: Number(c[key]) }));
}

function numericSeriesFor(checkins, key) {
  return checkins
    .filter((c) => c[key] !== '' && c[key] != null)
    .map((c) => ({ x: shortDate(c.date), y: parseFloat(c[key]) }))
    .filter((p) => !Number.isNaN(p.y));
}

function shortDate(iso) {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function liftColor(key) {
  return { squat: '#f59e0b', hinge: '#10b981', press: '#ef4444', pull: '#8b5cf6' }[key] || '#3b82f6';
}
