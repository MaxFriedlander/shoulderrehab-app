import { APP_VERSION } from '../version.js';
import { escapeHtml } from '../utils.js';

// Static, hand-written changelog. Newest release first.
const RELEASES = [
  {
    version: '2.1.0',
    date: '8 Jul 2026',
    groups: [
      {
        title: 'New',
        items: [
          'Cardio tab in Reference — every cardio block in the program, week ranges and doses, in one place',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Weekly cardio now sits in the Sessions list as tappable tick-off cards (with how many per week), instead of a separate section below',
        ],
      },
    ],
  },
  {
    version: '2.0.0',
    date: '8 Jul 2026',
    groups: [
      {
        title: 'New',
        items: [
          'Today card on Home — jump straight into your next session',
          'Rest timer with configurable duration (60/90/120/180s) and vibration',
          'Set prefill from your last effort + 🔥 PR flashes when you beat it',
          'Post-session shoulder pain check and pain trend chart',
          'Lift progress charts now auto-derived from your logged sets (no manual entry)',
          '28-week adherence heatmap on Home — the comeback at a glance',
          'Exercise history — tap any exercise name',
          'Phases tab in Reference with goals and outcomes for each training phase',
          "What's New tab (you're reading it)",
        ],
      },
      {
        title: 'Changed',
        items: [
          'Progress check-in slimmed down (bodyweight, energy, knee R, shoulder pain, daily toggles); y/n fields are now one-tap chips',
          'Refreshed athletic visual design — richer phase colours, completion ring, bolder numbers',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'Inputs sized to prevent iOS zoom; set rows always fit the screen',
          'Data now saves instantly when the app is backgrounded',
        ],
      },
    ],
  },
  {
    version: '1.0.0',
    date: '6 Jul 2026',
    groups: [
      {
        title: 'Initial release',
        items: [
          '28-week plan, session logging, check-ins, reference protocols, nutrition targets, offline PWA, JSON backup',
        ],
      },
    ],
  },
];

export function render(container) {
  container.innerHTML = `
    <h1 class="page-title">What's New</h1>
    <p class="muted whatsnew-version">Current version: v${escapeHtml(APP_VERSION)}</p>
    ${RELEASES.map(
      (rel) => `
      <section class="card release-card">
        <div class="release-head">
          <h2 class="section-title">v${escapeHtml(rel.version)}</h2>
          <span class="muted">${escapeHtml(rel.date)}</span>
        </div>
        ${rel.groups
          .map(
            (g) => `
          <div class="release-group">
            <h3 class="release-group-title">${escapeHtml(g.title)}</h3>
            <ul class="principle-list">
              ${g.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
            </ul>
          </div>`
          )
          .join('')}
      </section>`
    ).join('')}
  `;
}
