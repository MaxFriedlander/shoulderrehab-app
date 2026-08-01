import { APP_VERSION } from '../version.js';
import { escapeHtml } from '../utils.js';

// Static, hand-written changelog. Newest release first.
const RELEASES = [
  {
    version: '5.0.0',
    date: '13 Jul 2026',
    groups: [
      {
        title: 'Changed',
        items: [
          'Program start moved to Mon 3 Aug 2026 — Weeks 1–6 unchanged, just re-dated',
          'A genuine Week 22 rest week now covers the Christmas/New Year break — no structured sessions',
          'The program finishes at peak intensity (old Week 27 content) instead of tapering — no more Week 28 taper',
          '27 weeks total, finishing w/c 1 Feb 2027',
        ],
      },
    ],
  },
  {
    version: '4.0.0',
    date: '13 Jul 2026',
    groups: [
      {
        title: 'New',
        items: [
          'Upper body strength integrated across all 28 weeks — overhead press from W9 (physio gate), a proper arm progression, close-grip pressing instead of dips (excluded entirely)',
          'Edit the plan live: tap the pencil on any exercise to edit, swap, remove or add — this week, from this week on, or all weeks. Edits never touch the plan itself and can be restored any time',
          'Mobility routines are weekly tallies now: count vs target with dots, editable targets',
          'Cardio items log duration and distance/level — no kg, reps or RPE anywhere cardio appears',
          'Upper Body tab in Reference: per-muscle progression and the 60-minute time rules',
        ],
      },
      {
        title: 'Changed',
        items: [
          'W9 and W17 focus updated (overhead enters W9 now); S2 sessions trimmed to protect the 60-minute target',
          'Backups now carry plan edits and mobility targets',
        ],
      },
    ],
  },
  {
    version: '3.0.0',
    date: '9 Jul 2026',
    groups: [
      {
        title: 'New',
        items: [
          'Focus Mode — one exercise per screen with auto-advance',
          'Session summary — duration, volume, PRs, plus shoulder AND knee pain checks',
          'Home/Gym mode — every machine exercise swaps to its home version automatically',
          'Daily streak heatmap on Home',
          'Progress stats header, tap-to-inspect charts, e1RM lift trends, 7-day weight average',
          'Pain vs training load chart',
          'Plate calculator + warm-up ramp on barbell lifts',
          'Rest timer chime, per-exercise durations, and locked-screen notification',
          'Cardio explained — what Zone 2, intervals, strides and circuits actually mean',
          'Share backups straight to Files/AirDrop',
        ],
      },
      {
        title: 'Changed',
        items: [
          'Program rebuilt for Phase 4 — boxing out, ski-legs + running prep in, real week-to-week progression, and a proper taper',
          'Copenhagen adductor work, dead hangs, RPE targets and cardio progression added across the plan',
          '4-tab navigation with a new More screen; fresh icons; screen stays awake during sessions',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'Session counting for weeks with extra sessions',
          'No more scroll-jump when saving a check-in',
          'App no longer auto-reloads mid-workout on update — updates wait for your tap',
        ],
      },
    ],
  },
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
