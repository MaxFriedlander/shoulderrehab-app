import { getPlan } from '../planData.js';
import { escapeHtml } from '../utils.js';
import { navigate } from '../router.js';
import { computeCurrentWeek } from './home.js';

const TABS = [
  { key: 'phases', label: 'Phases' },
  { key: 'principles', label: 'Principles' },
  { key: 'knee', label: 'Knee & Tendon' },
  { key: 'shoulder', label: 'Shoulder' },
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
  if (tab === 'principles') return renderPrinciples();
  if (tab === 'knee') return renderProtocol(getPlan().kneeProtocol, 'Knee & Tendon Protocol');
  if (tab === 'shoulder') return renderProtocol(getPlan().shoulderProtocol, 'Shoulder Rehab Protocol');
  if (tab === 'mobility') return renderMobility();
  return '';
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
