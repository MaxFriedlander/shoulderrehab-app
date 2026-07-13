import { getPlan, getEffectiveWeek } from '../planData.js';
import { escapeHtml } from '../utils.js';
import { navigate } from '../router.js';
import { computeCurrentWeek } from './home.js';

const TABS = [
  { key: 'phases', label: 'Phases' },
  { key: 'cardio', label: 'Cardio' },
  { key: 'principles', label: 'Principles' },
  { key: 'knee', label: 'Knee & Tendon' },
  { key: 'shoulder', label: 'Shoulder' },
  { key: 'upper', label: 'Upper Body' },
  { key: 'mobility', label: 'Mobility' },
];

export function render(container, params) {
  const active = TABS.some((t) => t.key === params.tab) ? params.tab : 'phases';

  container.innerHTML = `
    <h1 class="page-title">Reference</h1>
    <div class="tab-row">
      ${TABS.map((t) => `<button class="tab-btn ${t.key === active ? 'active' : ''}" data-tab="${t.key}">${escapeHtml(t.label)}</button>`).join('')}
    </div>
    <div id="reference-body">${renderTab(active)}</div>
  `;

  container.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(`/reference/${btn.getAttribute('data-tab')}`));
  });

  container.querySelectorAll('[data-phase-week]').forEach((card) => {
    card.addEventListener('click', () => navigate(`/home/${card.getAttribute('data-phase-week')}`));
  });
}

function renderTab(tab) {
  if (tab === 'phases') return renderPhases();
  if (tab === 'cardio') return renderCardio();
  if (tab === 'principles') return renderPrinciples();
  if (tab === 'knee') return renderProtocol(getPlan().kneeProtocol, 'Knee & Tendon Protocol');
  if (tab === 'shoulder') return renderProtocol(getPlan().shoulderProtocol, 'Shoulder Rehab Protocol');
  if (tab === 'upper') return renderUpperBody();
  if (tab === 'mobility') return renderMobility();
  return '';
}

// V4 §1.2 — per-muscle-group progression + time rules from
// plan_data.upperBodyReference (content authored in the program review).
function renderUpperBody() {
  const ref = getPlan().upperBodyReference;
  if (!ref) return '<p class="empty-state">No upper-body reference in this plan.</p>';
  return `
    <section class="card">
      <h2 class="section-title">Time rules</h2>
      <ul class="principle-list">
        ${ref.timeRules.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
      </ul>
    </section>
    ${ref.groups
      .map(
        (g) => `
      <section class="card">
        <h2 class="section-title">${escapeHtml(g.name)}</h2>
        <table class="proto-table">
          <thead><tr><th>Weeks</th><th>Progression</th></tr></thead>
          <tbody>
            ${g.rows.map((row) => `<tr><td class="upper-weeks">${escapeHtml(row[0])}</td><td>${escapeHtml(row[1])}</td></tr>`).join('')}
          </tbody>
        </table>
      </section>`
      )
      .join('')}
  `;
}

// ---- Cardio summary (derived entirely from plan_data, nothing invented) ----

// Matches genuinely cardio/conditioning session exercises. Tuned against the
// real plan: excludes strength/rehab moves that merely contain a matching
// word (banded lateral walk, walking lunge, shoulder rehab circuit).
const CARDIO_NAME = /cardio|zone|stairmaster|hike|bike|skipping|shadow boxing|interval|circuit|walk/i;
const CARDIO_EXCLUDE = /clamshell|lunge|lateral walk|rehab/i;

function isCardioExercise(ex) {
  if (CARDIO_EXCLUDE.test(ex.name)) return false;
  return CARDIO_NAME.test(ex.name) || /zone/i.test(ex.tempo || '');
}

// Per-week cardio picture: the dedicated weekly cardio[] entries plus any
// cardio-type exercises written inside the sessions. Weeks with an identical
// picture are grouped into a range card.
function cardioSummaryRanges() {
  const plan = getPlan();
  const summaries = plan.weeks.map((tw) => {
    const w = getEffectiveWeek(tw.week);
    const inSession = [];
    for (const s of w.sessions) {
      const short = s.label.split('·')[0].trim();
      for (const ex of s.exercises) {
        if (isCardioExercise(ex)) inSession.push({ session: short, ...ex });
      }
    }
    return { week: w.week, phase: w.phase, dedicated: w.cardio || [], inSession };
  });

  const ranges = [];
  for (const s of summaries) {
    const last = ranges[ranges.length - 1];
    const sig = JSON.stringify([s.dedicated, s.inSession]);
    if (last && last.sig === sig && last.endWeek === s.week - 1) {
      last.endWeek = s.week;
    } else {
      ranges.push({ startWeek: s.week, endWeek: s.week, phase: s.phase, dedicated: s.dedicated, inSession: s.inSession, sig });
    }
  }
  return ranges;
}

// §C8 — interval-training explainer from plan_data.cardioGuide, rendered
// above the derived per-week summary.
function renderCardioGuide() {
  const guide = getPlan().cardioGuide;
  if (!guide) return '';
  return `
    <section class="card">
      <h2 class="section-title">How to read the cardio</h2>
      <p class="muted">${escapeHtml(guide.intro)}</p>
    </section>
    ${guide.types
      .map(
        (t) => `
      <section class="card cardio-type-card">
        <h2 class="section-title">${escapeHtml(t.name)}</h2>
        <p class="cardio-guide-p"><strong>What:</strong> ${escapeHtml(t.what)}</p>
        <p class="cardio-guide-p"><strong>Feels like:</strong> ${escapeHtml(t.feel)}</p>
        <p class="cardio-guide-p"><strong>Why:</strong> ${escapeHtml(t.why)}</p>
        <p class="cardio-guide-p"><strong>How:</strong> ${escapeHtml(t.how)}</p>
      </section>`
      )
      .join('')}
    <section class="card">
      <h2 class="section-title">Cardio rules</h2>
      <ul class="principle-list">
        ${guide.rules.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
      </ul>
    </section>
  `;
}

function renderCardio() {
  const plan = getPlan();
  return `
    ${renderCardioGuide()}
    <section class="card">
      <h2 class="section-title">Cardio across the program</h2>
      <p class="muted">Summarised from every week of the plan. In some blocks cardio is its own weekly sessions; in others it's built into the training sessions themselves.</p>
    </section>
    ${cardioSummaryRanges()
      .map((r) => {
        const phase = plan.phases.find((p) => p.id === r.phase);
        const weeksLabel = r.startWeek === r.endWeek ? `Week ${r.startWeek}` : `Weeks ${r.startWeek}–${r.endWeek}`;
        return `
        <section class="card cardio-range-card" style="--phase-color:${phase.color}">
          <div class="cardio-range-head">
            <h2 class="section-title">${weeksLabel}</h2>
            <span class="phase-chip cardio-range-chip">${escapeHtml(phase.name)}</span>
          </div>
          ${r.dedicated.length ? `
            <p class="cardio-count"><strong>${r.dedicated.length}× per week</strong> — dedicated cardio, any day:</p>
            <table class="proto-table">
              <thead><tr><th>Cardio</th><th>Dose</th><th>Tempo</th></tr></thead>
              <tbody>
                ${r.dedicated.map((c) => `<tr><td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.prescription)}</td><td>${escapeHtml(c.tempo)}</td></tr>`).join('')}
              </tbody>
            </table>` : ''}
          ${r.inSession.length ? `
            <p class="cardio-count"><strong>Inside the sessions:</strong></p>
            <table class="proto-table">
              <thead><tr><th></th><th>Cardio</th><th>Dose</th><th>Tempo</th></tr></thead>
              <tbody>
                ${r.inSession.map((c) => `<tr><td>${escapeHtml(c.session)}</td><td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.prescription)}</td><td>${escapeHtml(c.tempo)}</td></tr>`).join('')}
              </tbody>
            </table>` : ''}
          ${!r.dedicated.length && !r.inSession.length ? '<p class="muted">No cardio prescribed.</p>' : ''}
        </section>`;
      })
      .join('')}
  `;
}

// §4 — vertical timeline of the 5 phases, current one highlighted.
function renderPhases() {
  const plan = getPlan();
  const currentWeek = computeCurrentWeek();
  const currentPhaseId = plan.weeks.find((w) => w.week === currentWeek).phase;

  return `
    <div class="phase-timeline">
      ${plan.phases
        .map((phase) => {
          const firstWeek = plan.weeks.find((w) => w.phase === phase.id).week;
          const isCurrent = phase.id === currentPhaseId;
          return `
          <button class="phase-tl-card ${isCurrent ? 'is-current' : ''}" style="--phase-color:${phase.color}" data-phase-week="${firstWeek}">
            <span class="phase-tl-marker"></span>
            <span class="phase-tl-body">
              <span class="phase-tl-head">
                <strong>${escapeHtml(phase.name)}</strong>
                ${isCurrent ? '<span class="you-are-here">You are here</span>' : ''}
              </span>
              <span class="phase-tl-when muted">Weeks ${escapeHtml(phase.weeks)} · ${escapeHtml(phase.dates)}</span>
              <span class="phase-tl-goals"><strong>Goals & outcomes:</strong> ${escapeHtml(phase.summary)}</span>
              <span class="phase-tl-link muted">Go to week ${firstWeek} ›</span>
            </span>
          </button>`;
        })
        .join('')}
    </div>
  `;
}

function renderPrinciples() {
  const meta = getPlan().meta;
  return `
    <section class="card">
      <h2 class="section-title">Focus areas</h2>
      <ul class="tag-list">
        ${meta.focusAreas.map((f) => `<li class="tag">${escapeHtml(f)}</li>`).join('')}
      </ul>
    </section>
    <section class="card">
      <h2 class="section-title">Principles</h2>
      <ul class="principle-list">
        ${meta.principles.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}
      </ul>
    </section>
  `;
}

function renderProtocol(protocol, title) {
  return `
    <section class="card">
      <h2 class="section-title">${escapeHtml(title)} — Rules</h2>
      <ul class="principle-list">
        ${protocol.rules.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
      </ul>
    </section>
    ${protocol.stages
      .map(
        (stage) => `
      <section class="card">
        <h2 class="section-title">Stage ${stage.stage} · ${escapeHtml(stage.name)}</h2>
        <p class="muted stage-phase">${escapeHtml(stage.phase)}</p>
        <table class="proto-table">
          <thead><tr><th>Exercise</th><th>Prescription</th><th>Tempo</th></tr></thead>
          <tbody>
            ${stage.items.map((item) => `<tr><td>${escapeHtml(item[0])}</td><td>${escapeHtml(item[1])}</td><td>${escapeHtml(item[2])}</td></tr>`).join('')}
          </tbody>
        </table>
      </section>`
      )
      .join('')}
  `;
}

function renderMobility() {
  const mobility = getPlan().mobility;
  return mobility
    .map(
      (sec) => `
    <section class="card">
      <h2 class="section-title">${escapeHtml(sec.section)}</h2>
      <p class="muted stage-phase">${escapeHtml(sec.when)}</p>
      <table class="proto-table">
        <thead><tr><th>Item</th><th>Dose</th><th>Why</th></tr></thead>
        <tbody>
          ${sec.items.map((item) => `<tr><td>${escapeHtml(item[0])}</td><td>${escapeHtml(item[1])}</td><td>${escapeHtml(item[2])}</td></tr>`).join('')}
        </tbody>
      </table>
    </section>`
    )
    .join('');
}
