import { escapeHtml, formatDateHuman, parseISODate, weekNumberForDate } from '../utils.js';
import {
  getCheckins,
  addCheckin,
  deleteCheckin,
  getShoulderChecks,
  getKneeChecks,
  getAllSessionLogs,
  currentStreakDays,
} from '../store.js';
import { getPlan, getTotalWeeks } from '../planData.js';
import { lineChartSVG, painLoadChartSVG, wireChartTooltips } from '../charts.js';
import { PATTERNS, weeklyBestE1RMForPattern } from '../patterns.js';
import { computeCurrentWeek } from './home.js';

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

// Form expansion is deliberately not persisted (§C7).
let formOpen = false;

export function render(container) {
  formOpen = false;
  renderAll(container);
}

function renderAll(container) {
  container.innerHTML = `
    <h1 class="page-title">Progress</h1>

    <div id="stats-header">${statsHeader()}</div>

    <section class="card">
      <button class="secondary-btn" id="new-checkin-btn" ${formOpen ? 'hidden' : ''}>+ New check-in</button>
      <div id="checkin-form-wrap" ${formOpen ? '' : 'hidden'}>
        <h2 class="section-title">New check-in</h2>
        ${checkinForm()}
      </div>
    </section>

    <section class="card">
      <h2 class="section-title">Bodyweight trend</h2>
      <p class="muted lift-derived-note">Solid line = 7-day average.</p>
      <div class="chart-wrap" id="bw-chart">${bodyweightChart()}</div>
    </section>

    <section class="card">
      <h2 class="section-title">Lift progress <span class="muted">e1RM</span></h2>
      <p class="muted lift-derived-note">Estimated 1RM (Epley) from your logged sets, best set per week.</p>
      <div class="lift-charts">
        ${PATTERNS.map(patternChart).join('')}
      </div>
    </section>

    <section class="card">
      <h2 class="section-title">Pain vs training load</h2>
      <div class="chart-wrap">${painLoadChart()}</div>
      <div class="pl-legend">
        <span class="pl-key"><span class="pl-swatch pl-swatch-bar"></span> weekly volume</span>
        <span class="pl-key"><span class="pl-swatch pl-swatch-shoulder"></span> shoulder pain</span>
        <span class="pl-key"><span class="pl-swatch pl-swatch-knee"></span> knee pain</span>
      </div>
    </section>

    <section class="card">
      <h2 class="section-title">History</h2>
      <div class="checkin-history" id="checkin-history">${historyList()}</div>
    </section>
  `;

  wireAll(container);
}

// --- §C7 stats header --------------------------------------------------------

function statsHeader() {
  const checkins = getCheckins();
  const currentWeek = computeCurrentWeek();
  const floor = getPlan().meta.sessionsFloor;

  // Bodyweight + Δ vs ~7 days ago (down = green: this is a recomp plan).
  const bwEntries = checkins.filter((c) => c.bodyweight !== '' && c.bodyweight != null && !Number.isNaN(Number(c.bodyweight)));
  const latest = bwEntries[bwEntries.length - 1] || null;
  let deltaHtml = '';
  if (latest) {
    const latestDate = parseISODate(latest.date);
    const weekAgo = bwEntries.filter((c) => (latestDate - parseISODate(c.date)) / 86400000 >= 7).pop();
    if (weekAgo) {
      const delta = Number(latest.bodyweight) - Number(weekAgo.bodyweight);
      const down = delta < 0;
      deltaHtml = `<span class="stat-delta ${down ? 'delta-good' : delta > 0 ? 'delta-bad' : ''}">${down ? '▼' : delta > 0 ? '▲' : '·'} ${Math.abs(delta).toFixed(1)}kg / 7d</span>`;
    }
  }

  const logs = getAllSessionLogs();
  const totalDone = logs.filter((l) => l.done).length;
  // Rest weeks (no structured sessions) don't carry a floor expectation —
  // exclude them so "sessions vs floor" doesn't perpetually read as behind
  // once a rest week has passed.
  const elapsedTrainingWeeks = getPlan().weeks.filter((w) => w.week <= currentWeek && !w.rest).length;
  const elapsedFloor = elapsedTrainingWeeks * floor;

  let weekVolume = 0;
  for (const log of logs) {
    if (log.week !== currentWeek || !log.exercises) continue;
    for (const ex of Object.values(log.exercises)) {
      for (const s of ex.sets || []) {
        const w = parseFloat(s.weight);
        const r = parseFloat(s.reps);
        if (!Number.isNaN(w) && !Number.isNaN(r)) weekVolume += w * r;
      }
    }
  }

  const streak = currentStreakDays();

  return `
    <div class="stats-grid">
      <div class="stat-card">
        <span class="stat-num">${latest ? escapeHtml(latest.bodyweight) : '—'}</span>
        <span class="stat-lbl">kg bodyweight ${deltaHtml}</span>
      </div>
      <div class="stat-card">
        <span class="stat-num">${totalDone}<span class="stat-sub">/${elapsedFloor}</span></span>
        <span class="stat-lbl">sessions vs floor to W${currentWeek}</span>
      </div>
      <div class="stat-card">
        <span class="stat-num">${streak}</span>
        <span class="stat-lbl">day streak <svg class="streak-icon"><use href="#icon-flame"/></svg></span>
      </div>
      <div class="stat-card">
        <span class="stat-num">${Math.round(weekVolume).toLocaleString()}</span>
        <span class="stat-lbl">kg volume this week</span>
      </div>
    </div>
  `;
}

// --- Check-in form -------------------------------------------------------------

function checkinForm() {
  return `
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
  `;
}

// --- Charts --------------------------------------------------------------------

function bodyweightChart() {
  const entries = getCheckins().filter((c) => c.bodyweight !== '' && c.bodyweight != null && !Number.isNaN(Number(c.bodyweight)));
  const points = entries.map((c) => ({ x: shortDate(c.date), y: Number(c.bodyweight), date: c.date }));
  if (!points.length) return lineChartSVG([], {});
  // 7-day trailing moving average by date (§C7).
  const ma = points.map((p) => {
    const end = parseISODate(p.date).getTime();
    const start = end - 6 * 86400000;
    const window = points.filter((q) => {
      const t = parseISODate(q.date).getTime();
      return t >= start && t <= end;
    });
    return Math.round((window.reduce((s, q) => s + q.y, 0) / window.length) * 10) / 10;
  });
  return lineChartSVG(points, { color: '#3b82f6', unit: 'kg', ma });
}

function patternChart(pattern) {
  const series = weeklyBestE1RMForPattern(getAllSessionLogs(), pattern);
  if (!series.length) {
    return `
      <div class="lift-chart">
        <div class="lift-chart-title">${escapeHtml(pattern.label)}</div>
        <p class="empty-state">No logged sets yet — they'll appear automatically.</p>
      </div>`;
  }
  const points = series.map((p) => ({ x: `W${p.week}`, y: Math.round(p.e1rm) }));
  const best = series.reduce((a, b) => (b.e1rm > a.e1rm ? b : a));
  return `
    <div class="lift-chart">
      <div class="lift-chart-title">${escapeHtml(pattern.label)} <span class="muted">e1RM</span></div>
      <div class="chart-wrap">${lineChartSVG(points, { color: pattern.color, width: 300, height: 110, unit: 'kg' })}</div>
      <div class="lift-best muted">Best: ${best.weight}kg × ${best.reps} (e1RM ${Math.round(best.e1rm)}kg), W${best.week}</div>
    </div>
  `;
}

// §C7 — weekly volume bars + mean shoulder/knee pain lines. Post-session
// checks carry a week; check-in pain values are mapped to a week by date.
function painLoadChart() {
  const startDate = getPlan().meta.startDate;
  const totalWeeks = getTotalWeeks();
  const weeks = new Map(); // week -> { volume, shoulder: [], knee: [] }
  const rowFor = (w) => {
    if (!weeks.has(w)) weeks.set(w, { volume: 0, shoulder: [], knee: [] });
    return weeks.get(w);
  };

  for (const log of getAllSessionLogs()) {
    if (!log.exercises) continue;
    let vol = 0;
    for (const ex of Object.values(log.exercises)) {
      for (const s of ex.sets || []) {
        const w = parseFloat(s.weight);
        const r = parseFloat(s.reps);
        if (!Number.isNaN(w) && !Number.isNaN(r)) vol += w * r;
      }
    }
    if (vol > 0) rowFor(log.week).volume += vol;
  }
  for (const c of getShoulderChecks()) rowFor(c.week).shoulder.push(Number(c.pain));
  for (const c of getKneeChecks()) rowFor(c.week).knee.push(Number(c.pain));
  for (const c of getCheckins()) {
    const week = weekNumberForDate(startDate, parseISODate(c.date), totalWeeks);
    if (c.shoulderPain !== '' && c.shoulderPain != null && !Number.isNaN(Number(c.shoulderPain))) rowFor(week).shoulder.push(Number(c.shoulderPain));
    if (c.kneePainR !== '' && c.kneePainR != null && !Number.isNaN(Number(c.kneePainR))) rowFor(week).knee.push(Number(c.kneePainR));
  }

  const mean = (arr) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);
  const rows = [...weeks.entries()]
    .map(([week, r]) => ({ week, volume: Math.round(r.volume), shoulder: mean(r.shoulder), knee: mean(r.knee) }))
    .sort((a, b) => a.week - b.week);

  return painLoadChartSVG(rows);
}

// --- History -------------------------------------------------------------------

function historyList() {
  const checkins = getCheckins();
  if (!checkins.length) return '<p class="empty-state">No check-ins yet.</p>';
  return checkins.slice().reverse().map(checkinRow).join('');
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

// --- Wiring --------------------------------------------------------------------

function wireAll(container) {
  container.querySelectorAll('.chart-wrap').forEach(wireChartTooltips);

  const newBtn = container.querySelector('#new-checkin-btn');
  newBtn.addEventListener('click', () => {
    formOpen = true;
    newBtn.hidden = true;
    container.querySelector('#checkin-form-wrap').hidden = false;
  });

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

    // §E6: update only the affected sections in place — no full re-render,
    // no scroll jump.
    container.querySelector('#stats-header').innerHTML = statsHeader();
    container.querySelector('#bw-chart').innerHTML = bodyweightChart();
    container.querySelector('#checkin-history').innerHTML = historyList();
    wireHistoryDeletes(container);
    form.reset();
    container.querySelectorAll('[data-toggle]').forEach((chip) => chip.classList.remove('on'));
  });

  wireHistoryDeletes(container);
}

function wireHistoryDeletes(container) {
  container.querySelectorAll('[data-delete-checkin]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (confirm('Delete this check-in entry? This cannot be undone.')) {
        deleteCheckin(btn.getAttribute('data-delete-checkin'));
        container.querySelector('#stats-header').innerHTML = statsHeader();
        container.querySelector('#bw-chart').innerHTML = bodyweightChart();
        container.querySelector('#checkin-history').innerHTML = historyList();
        wireHistoryDeletes(container);
      }
    });
  });
}

function shortDate(iso) {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
