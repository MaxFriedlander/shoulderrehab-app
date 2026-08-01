import { getPlan, getEffectiveWeek, getPhase, getTotalWeeks, overridesForSlot } from '../planData.js';
import { weekNumberForDate, todayLocal, escapeHtml } from '../utils.js';
import {
  countSessionsDoneForWeek,
  getSessionLog,
  getCardioTicks,
  setCardioDone,
  cardioTickDone,
  updateWeeklyCardioLog,
  getMobilityCount,
  incrementMobilityCount,
  getMobilityTarget,
  setMobilityTarget,
  setLastOpenedWeek,
  getDailyActivityMap,
  currentStreakDays,
} from '../store.js';
import { formatDateISO } from '../utils.js';
import { navigate } from '../router.js';
import { openEditSheet } from './editsheet.js';
import { removePlanOverrides } from '../store.js';

export function computeCurrentWeek() {
  const plan = getPlan();
  return weekNumberForDate(plan.meta.startDate, todayLocal(), getTotalWeeks());
}

export function render(container, params) {
  const totalWeeks = getTotalWeeks();
  const currentWeek = computeCurrentWeek();
  let week = params.week ? parseInt(params.week, 10) : currentWeek;
  if (!Number.isFinite(week) || week < 1 || week > totalWeeks) week = currentWeek;
  setLastOpenedWeek(week);

  const weekData = getEffectiveWeek(week);
  const phase = getPhase(weekData.phase);
  const doneCount = countSessionsDoneForWeek(week);
  const floor = getPlan().meta.sessionsFloor;
  const target = getPlan().meta.sessionsTarget;
  const floorHit = doneCount >= floor;

  container.innerHTML = `
    ${week === currentWeek ? heroCard(week, weekData, phase) : ''}
    <div class="week-header" style="--phase-color:${phase.color}">
      <div class="week-switcher">
        <button class="icon-btn" id="prev-week" ${week <= 1 ? 'disabled' : ''} aria-label="Previous week">‹</button>
        <button class="week-title-btn" id="jump-week">
          <span class="week-num">Week ${week}<span class="of-total">/${totalWeeks}</span></span>
          <span class="week-dates">${escapeHtml(weekData.dates)}</span>
        </button>
        <button class="icon-btn" id="next-week" ${week >= totalWeeks ? 'disabled' : ''} aria-label="Next week">›</button>
      </div>
      ${week !== currentWeek ? `<button class="pill-btn today-btn" id="jump-today">Jump to today (Week ${currentWeek})</button>` : ''}
      <button class="phase-chip" id="phase-chip-btn" title="About this phase">${escapeHtml(phase.name)} ›</button>
      <p class="week-focus">${escapeHtml(weekData.focus)}</p>
      <div class="badge-row">
        ${weekData.rest ? '<span class="badge badge-rest"><svg class="badge-icon"><use href="#icon-moon"/></svg> Rest week</span>' : ''}
        ${weekData.deload ? '<span class="badge badge-deload">Deload</span>' : ''}
        ${weekData.christmas ? '<span class="badge badge-xmas">Christmas break</span>' : ''}
      </div>
      ${weekData.rest ? restCard() : completionRing(doneCount, target, floor, floorHit, phase.color)}
    </div>

    <div id="week-jump-list" class="week-jump-list hidden"></div>

    ${weekData.rest ? '' : `
    <section class="session-list">
      <h2 class="section-title">Sessions</h2>
      ${weekData.sessions.map((session, i) => sessionCard(week, session, i)).join('')}
      ${cardioCards(week, weekData.cardio || [])}
    </section>
    `}

    ${mobilitySection(week)}

    ${glanceSection(week, currentWeek)}
  `;

  container.querySelector('#prev-week').addEventListener('click', () => navigate(`/home/${week - 1}`));
  container.querySelector('#next-week').addEventListener('click', () => navigate(`/home/${week + 1}`));
  const jumpTodayBtn = container.querySelector('#jump-today');
  if (jumpTodayBtn) jumpTodayBtn.addEventListener('click', () => navigate(`/home/${currentWeek}`));

  container.querySelector('#phase-chip-btn').addEventListener('click', () => navigate('/reference/phases'));

  container.querySelector('#jump-week').addEventListener('click', () => {
    const list = container.querySelector('#week-jump-list');
    if (list.classList.contains('hidden')) {
      list.innerHTML = renderWeekJumpList(week, totalWeeks, currentWeek);
      list.classList.remove('hidden');
      list.querySelectorAll('[data-week]').forEach((el) => {
        el.addEventListener('click', () => navigate(`/home/${el.getAttribute('data-week')}`));
      });
    } else {
      list.classList.add('hidden');
    }
  });

  container.querySelectorAll('[data-session-link]').forEach((el) => {
    el.addEventListener('click', () => navigate(el.getAttribute('data-session-link')));
  });

  container.querySelectorAll('[data-glance-week]').forEach((el) => {
    el.addEventListener('click', () => navigate(`/home/${el.getAttribute('data-glance-week')}`));
  });

  // Cardio cards toggle + log in place — no full re-render needed.
  container.querySelectorAll('[data-cardio-idx]').forEach((el) => {
    el.addEventListener('click', () => {
      const card = el.closest('.cardio-card');
      const nowDone = !card.classList.contains('session-done');
      setCardioDone(week, Number(el.getAttribute('data-cardio-idx')), nowDone);
      card.classList.toggle('session-done', nowDone);
      el.querySelector('.session-card-check').textContent = nowDone ? '✅' : '⬜️';
      el.setAttribute('aria-pressed', nowDone ? 'true' : 'false');
    });
  });
  container.querySelectorAll('[data-cardio-duration]').forEach((el) => {
    el.addEventListener('input', () => {
      updateWeeklyCardioLog(week, Number(el.getAttribute('data-cardio-duration')), { duration: el.value });
    });
  });
  container.querySelectorAll('[data-cardio-distance]').forEach((el) => {
    el.addEventListener('input', () => {
      updateWeeklyCardioLog(week, Number(el.getAttribute('data-cardio-distance')), { distanceOrLevel: el.value });
    });
  });
  container.querySelectorAll('[data-cardio-edit]').forEach((el) => {
    el.addEventListener('click', () => {
      const i = Number(el.getAttribute('data-cardio-edit'));
      openEditSheet({
        week,
        sessionPrefix: 'cardio',
        index: i,
        exercise: (getEffectiveWeek(week).cardio || [])[i],
        onDone: () => render(container, { week: String(week) }),
      });
    });
  });
  container.querySelectorAll('[data-cardio-restore]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const i = Number(el.getAttribute('data-cardio-restore'));
      const ovs = overridesForSlot(week, 'cardio', i);
      if (ovs.length && confirm('Restore this cardio item to the plan?')) {
        removePlanOverrides(ovs.map((o) => o.id));
        render(container, { week: String(week) });
      }
    });
  });

  container.querySelectorAll('[data-mob-inc]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = Number(el.getAttribute('data-mob-inc'));
      const routine = getPlan().mobility[id];
      const target = getMobilityTarget(id, routine.weeklyTarget || 3);
      const count = getMobilityCount(week, id);
      // target-1 routines behave like the old checkbox: tap toggles
      incrementMobilityCount(week, id, target === 1 && count >= 1 ? -count : 1);
      refreshMobilityRoutine(container, week, id);
    });
  });
  container.querySelectorAll('[data-mob-dec]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = Number(el.getAttribute('data-mob-dec'));
      incrementMobilityCount(week, id, -1);
      refreshMobilityRoutine(container, week, id);
    });
  });
  container.querySelectorAll('[data-mob-detail]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-mob-detail');
      container.querySelector(`[data-mob-detail-body="${id}"]`).classList.toggle('hidden');
    });
  });
  container.querySelectorAll('[data-mob-target-inc], [data-mob-target-dec]').forEach((el) => {
    el.addEventListener('click', () => {
      const inc = el.hasAttribute('data-mob-target-inc');
      const id = Number(el.getAttribute(inc ? 'data-mob-target-inc' : 'data-mob-target-dec'));
      const routine = getPlan().mobility[id];
      const current = getMobilityTarget(id, routine.weeklyTarget || 3);
      const next = Math.min(14, Math.max(1, current + (inc ? 1 : -1)));
      // storing the plan's own value still counts as an explicit choice; keep it simple
      setMobilityTarget(id, next);
      refreshMobilityRoutine(container, week, id);
    });
  });

  const mobilityToggle = container.querySelector('#mobility-toggle');
  if (mobilityToggle) {
    mobilityToggle.addEventListener('click', () => {
      container.querySelector('#mobility-body').classList.toggle('hidden');
      mobilityToggle.classList.toggle('expanded');
    });
  }

  animateRing(container);
}

// §1.1 — surfaces the next incomplete session of the current week.
function heroCard(week, weekData, phase) {
  if (weekData.rest) {
    return `
      <section class="hero-card hero-rest" style="--phase-color:${phase.color}">
        <div class="hero-eyebrow">Today · Week ${week}</div>
        <div class="hero-title">Resting this week 🌙</div>
        <p class="hero-sub">${escapeHtml(weekData.focus)} Back to it next week.</p>
      </section>
    `;
  }

  let nextIndex = -1;
  for (let i = 0; i < weekData.sessions.length; i += 1) {
    const log = getSessionLog(week, i);
    if (!log || !log.done) { nextIndex = i; break; }
  }

  if (nextIndex === -1) {
    return `
      <section class="hero-card hero-complete" style="--phase-color:${phase.color}">
        <div class="hero-eyebrow">Today · Week ${week}</div>
        <div class="hero-title">Week complete 💪</div>
        <p class="hero-sub">All ${weekData.sessions.length} sessions done. Recover well.</p>
      </section>
    `;
  }

  const session = weekData.sessions[nextIndex];
  return `
    <section class="hero-card" style="--phase-color:${phase.color}">
      <div class="hero-eyebrow">Today · Week ${week} · next up</div>
      <div class="hero-title">${escapeHtml(session.label)}</div>
      <p class="hero-sub">${session.exercises.length} exercises</p>
      <button class="hero-start" data-session-link="/session/${week}/${nextIndex}">Start session →</button>
    </section>
  `;
}

// §1.2 — radial progress ring, phase-coloured, animated on render.
const RING_R = 40;
const RING_C = 2 * Math.PI * RING_R;

function completionRing(done, target, floor, floorHit, color) {
  const pct = Math.min(done / target, 1);
  return `
    <div class="completion-ring-card ${floorHit ? 'floor-hit' : ''}">
      <div class="ring-wrap">
        <svg viewBox="0 0 96 96" class="ring-svg" aria-hidden="true">
          <circle class="ring-track" cx="48" cy="48" r="${RING_R}" />
          <circle class="ring-fill" cx="48" cy="48" r="${RING_R}"
            style="stroke:${color}; stroke-dasharray:${RING_C.toFixed(1)}; stroke-dashoffset:${RING_C.toFixed(1)}"
            data-ring-target="${(RING_C * (1 - pct)).toFixed(1)}" />
        </svg>
        <div class="ring-center"><span class="ring-num">${done}</span><span class="ring-of">/${target}</span></div>
      </div>
      <div class="completion-label">
        sessions done ${floorHit ? '<span class="floor-check">Floor hit ✅</span>' : `<span class="floor-need">${Math.max(floor - done, 0)} more to hit floor (${floor})</span>`}
      </div>
    </div>
  `;
}

// Rest weeks (no structured sessions) get this instead of the completion
// ring — showing "0/4 sessions done" during a deliberate week off would
// just be nagging.
function restCard() {
  return `
    <div class="rest-card">
      <svg class="rest-card-icon"><use href="#icon-moon"/></svg>
      <div class="rest-card-text">
        <strong>No sessions this week — by design.</strong>
        <span class="muted">Mobility and cardio are still here if you want them.</span>
      </div>
    </div>
  `;
}

function animateRing(container) {
  const fill = container.querySelector('.ring-fill');
  if (!fill) return;
  const target = fill.getAttribute('data-ring-target');
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    fill.style.transition = 'none';
    fill.style.strokeDashoffset = target;
    return;
  }
  // Two frames so the initial (full-offset) state paints before transitioning.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    fill.style.strokeDashoffset = target;
  }));
}

function sessionCard(week, session, sessionIndex) {
  const log = getSessionLog(week, sessionIndex);
  const done = !!(log && log.done);
  const optional = /optional/i.test(session.label);
  const exCount = session.exercises.length;
  const loggedCount = log ? Object.values(log.exercises || {}).filter((e) => e.sets && e.sets.length).length : 0;
  return `
    <button class="session-card ${done ? 'session-done' : ''}" data-session-link="/session/${week}/${sessionIndex}">
      <div class="session-card-main">
        <div class="session-card-check">${done ? '✅' : '⬜️'}</div>
        <div>
          <div class="session-card-label">${escapeHtml(session.label)}${optional ? ' <span class="badge badge-optional">Optional</span>' : ''}</div>
          <div class="session-card-sub">${exCount} exercises · ${loggedCount} logged</div>
        </div>
      </div>
      <div class="chevron">›</div>
    </button>
  `;
}

// Weekly cardio lives inside the Sessions list. V4 (§4): each card logs
// duration + optional distance/level — no kg, no reps, no RPE — alongside
// the tick. Tick state and log fields share one store entry per slot.
function cardioCards(week, cardio) {
  if (!cardio.length) return '';
  const ticks = getCardioTicks(week);
  return `
    <div class="cardio-divider">Cardio · ${cardio.length}× this week <span class="muted">any day, on top of the lifts</span></div>
    ${cardio
      .map((c, i) => {
        const tick = ticks[i];
        const done = cardioTickDone(tick);
        const logged = tick && typeof tick === 'object' ? tick : {};
        return `
        <div class="session-card cardio-card ${done ? 'session-done' : ''}" data-cardio-card="${i}">
          <button class="cardio-card-head" data-cardio-idx="${i}" aria-pressed="${done ? 'true' : 'false'}">
            <div class="session-card-check">${done ? '✅' : '⬜️'}</div>
            <div>
              <div class="session-card-label">${escapeHtml(c.name)} <span class="badge badge-cardio">Cardio</span>${c.edited ? ` <span class="badge badge-edited" data-cardio-restore="${i}">edited</span>` : ''}</div>
              <div class="session-card-sub">${escapeHtml(c.prescription)} · ${escapeHtml(c.tempo)}</div>
            </div>
          </button>
          <button class="ex-edit-btn cardio-edit" data-cardio-edit="${i}" aria-label="Edit cardio item">
            <svg class="ex-edit-icon"><use href="#icon-pencil"/></svg>
          </button>
          <div class="cardio-log-row">
            <label class="cardio-log-field">
              <span>Duration</span>
              <div class="cardio-input-wrap">
                <input type="number" inputmode="decimal" step="any" class="set-input" data-cardio-duration="${i}" value="${escapeHtml(logged.duration ?? '')}" placeholder="min" />
                <span class="cardio-unit">min</span>
              </div>
            </label>
            <label class="cardio-log-field">
              <span>Distance / level <span class="muted">(optional)</span></span>
              <input type="text" class="set-input cardio-distance" data-cardio-distance="${i}" value="${escapeHtml(logged.distanceOrLevel ?? '')}" placeholder="km · level · notes" />
            </label>
          </div>
        </div>`;
      })
      .join('')}
  `;
}

function mobilitySection(week) {
  const routines = getPlan().mobility || [];
  const hit = routines.filter((r, id) => getMobilityCount(week, id) >= getMobilityTarget(id, r.weeklyTarget || 3)).length;
  return `
    <section class="mobility-section">
      <button class="section-title-toggle" id="mobility-toggle">
        <span>Mobility this week (<span id="mobility-hit">${hit}</span>/${routines.length} targets hit)</span>
        <span class="toggle-caret">▾</span>
      </button>
      <div id="mobility-body" class="hidden">
        ${routines.map((r, id) => mobilityRoutineRow(week, r, id)).join('')}
      </div>
    </section>
  `;
}

// V4 §3: one tally row per routine — count vs weekly target with dots,
// tap-to-increment, small minus to decrement. Target-1 routines behave
// like the old checkbox (a tap on a full target-1 routine unticks it).
function mobilityRoutineRow(week, routine, id) {
  const count = getMobilityCount(week, id);
  const target = getMobilityTarget(id, routine.weeklyTarget || 3);
  return `
    <div class="mobility-routine ${count >= target ? 'mob-hit' : ''}" data-routine="${id}">
      <div class="mob-row">
        <button class="mob-info" data-mob-detail="${id}">
          <strong>${escapeHtml(routine.section)}</strong>
          <span class="muted">${escapeHtml(routine.when)}</span>
        </button>
        <div class="mob-tally">
          <button class="mob-btn mob-dec" data-mob-dec="${id}" aria-label="Decrement">−</button>
          <button class="mob-count-btn" data-mob-inc="${id}" aria-label="Log one ${escapeHtml(routine.section)}">
            <span class="mob-dots">${mobilityDots(count, target)}</span>
            <span class="mob-count">${count}/${target}</span>
          </button>
        </div>
      </div>
      <div class="mob-detail hidden" data-mob-detail-body="${id}">
        <div class="mob-target-row">
          <span class="setting-label">Weekly target</span>
          <div class="mob-tally">
            <button class="mob-btn" data-mob-target-dec="${id}" aria-label="Lower target">−</button>
            <span class="mob-target-val" data-mob-target-val="${id}">${target}</span>
            <button class="mob-btn" data-mob-target-inc="${id}" aria-label="Raise target">+</button>
          </div>
        </div>
        <div class="check-list">
          ${routine.items.map((item) => `
            <div class="check-row mob-item">
              <span class="check-row-text">
                <strong>${escapeHtml(item[0])}</strong>
                <span class="muted">${escapeHtml(item[1])}</span>
              </span>
            </div>`).join('')}
        </div>
      </div>
    </div>
  `;
}

function mobilityDots(count, target) {
  let dots = '';
  for (let i = 0; i < target; i += 1) {
    dots += `<span class="mob-dot ${i < count ? 'mob-dot-filled' : ''}"></span>`;
  }
  return dots;
}

function refreshMobilityRoutine(container, week, id) {
  const routines = getPlan().mobility || [];
  const routine = routines[id];
  const count = getMobilityCount(week, id);
  const target = getMobilityTarget(id, routine.weeklyTarget || 3);
  const row = container.querySelector(`.mobility-routine[data-routine="${id}"]`);
  row.classList.toggle('mob-hit', count >= target);
  row.querySelector('.mob-dots').innerHTML = mobilityDots(count, target);
  row.querySelector('.mob-count').textContent = `${count}/${target}`;
  const tv = row.querySelector(`[data-mob-target-val="${id}"]`);
  if (tv) tv.textContent = target;
  const hit = routines.filter((r, i) => getMobilityCount(week, i) >= getMobilityTarget(i, r.weeklyTarget || 3)).length;
  const hitEl = container.querySelector('#mobility-hit');
  if (hitEl) hitEl.textContent = hit;
}

// §C5 (v3) — GitHub-style daily activity grid for the last 12 weeks, with
// the current streak above it. Display only; legacy undated ticks simply
// don't appear here (the weekly strip below still counts them).
function dailyActivitySection() {
  const map = getDailyActivityMap();
  const streak = currentStreakDays(map);
  const today = todayLocal();
  const todayISO = formatDateISO(today);

  // Column start: Monday 11 weeks back from this week's Monday (12 columns).
  const monday = new Date(today);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const start = new Date(monday);
  start.setDate(start.getDate() - 11 * 7);

  let cells = '';
  for (let col = 0; col < 12; col += 1) {
    for (let row = 0; row < 7; row += 1) {
      const d = new Date(start);
      d.setDate(d.getDate() + col * 7 + row);
      const iso = formatDateISO(d);
      const future = d > today;
      const cls = [
        'daily-cell',
        map[iso] ? 'daily-active' : '',
        iso === todayISO ? 'daily-today' : '',
        future ? 'daily-future' : '',
      ].filter(Boolean).join(' ');
      cells += `<span class="${cls}" title="${iso}"></span>`;
    }
  }

  return `
    <div class="daily-head">
      <span class="streak-badge${streak > 0 ? '' : ' streak-zero'}"><svg class="streak-icon"><use href="#icon-flame"/></svg> ${streak}-day streak</span>
      <span class="muted">Last 12 weeks</span>
    </div>
    <div class="daily-grid" aria-label="Daily activity, last 12 weeks">${cells}</div>
  `;
}

// §1.3 — 28-cell adherence heatmap, grouped and tinted by phase.
function glanceSection(activeWeek, currentWeek) {
  const plan = getPlan();
  const floor = plan.meta.sessionsFloor;
  let cells = '';
  for (const phase of plan.phases) {
    const weeksInPhase = plan.weeks.filter((w) => w.phase === phase.id);
    cells += `<div class="glance-phase" style="--phase-color:${phase.color}">
      ${weeksInPhase
        .map((w) => {
          if (w.rest) {
            const current = w.week === currentWeek ? 'is-current' : '';
            return `<button class="glance-cell status-rest ${current}" data-glance-week="${w.week}" title="Week ${w.week}: rest week" aria-label="Week ${w.week}, rest week">${w.week}</button>`;
          }
          const done = countSessionsDoneForWeek(w.week);
          const status = done >= floor ? 'status-done' : done > 0 ? 'status-partial' : 'status-none';
          const current = w.week === currentWeek ? 'is-current' : '';
          return `<button class="glance-cell ${status} ${current}" data-glance-week="${w.week}" title="Week ${w.week}: ${done} done" aria-label="Week ${w.week}, ${done} sessions done">${w.week}</button>`;
        })
        .join('')}
    </div>`;
  }
  return `
    <section class="glance-section">
      <h2 class="section-title">The comeback at a glance</h2>
      ${dailyActivitySection()}
      <div class="glance-grid">${cells}</div>
      <div class="glance-legend muted">solid = floor hit · dim = partial · outline = untouched</div>
    </section>
  `;
}

function renderWeekJumpList(activeWeek, totalWeeks, currentWeek) {
  const plan = getPlan();
  let html = '';
  for (const phase of plan.phases) {
    const weeksInPhase = plan.weeks.filter((w) => w.phase === phase.id);
    html += `<div class="jump-phase" style="--phase-color:${phase.color}"><div class="jump-phase-title">${escapeHtml(phase.name)}</div><div class="jump-week-grid">`;
    for (const w of weeksInPhase) {
      const doneCount = countSessionsDoneForWeek(w.week);
      const floorHit = doneCount >= plan.meta.sessionsFloor;
      const dot = w.rest
        ? '<span class="dot dot-rest"></span>'
        : floorHit ? '<span class="dot dot-done"></span>' : doneCount > 0 ? '<span class="dot dot-partial"></span>' : '';
      html += `<button class="jump-week-btn ${w.week === activeWeek ? 'active' : ''} ${w.week === currentWeek ? 'is-today' : ''}" data-week="${w.week}">
        <span>${w.week}</span>
        ${dot}
      </button>`;
    }
    html += `</div></div>`;
  }
  return html;
}
