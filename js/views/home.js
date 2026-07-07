import { getPlan, getWeek, getPhase, getTotalWeeks } from '../planData.js';
import { weekNumberForDate, todayLocal, formatDateHuman, escapeHtml } from '../utils.js';
import {
  countSessionsDoneForWeek,
  getSessionLog,
  getCardioTicks,
  setCardioDone,
  getMobilityTicks,
  setMobilityTick,
  setLastOpenedWeek,
} from '../store.js';
import { navigate } from '../router.js';

function computeCurrentWeek() {
  const plan = getPlan();
  return weekNumberForDate(plan.meta.startDate, todayLocal(), getTotalWeeks());
}

export function render(container, params) {
  const totalWeeks = getTotalWeeks();
  const currentWeek = computeCurrentWeek();
  let week = params.week ? parseInt(params.week, 10) : currentWeek;
  if (!Number.isFinite(week) || week < 1 || week > totalWeeks) week = currentWeek;
  setLastOpenedWeek(week);

  const weekData = getWeek(week);
  const phase = getPhase(weekData.phase);
  const doneCount = countSessionsDoneForWeek(week);
  const floor = getPlan().meta.sessionsFloor;
  const target = getPlan().meta.sessionsTarget;
  const floorHit = doneCount >= floor;

  container.innerHTML = `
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
      <div class="phase-chip">${escapeHtml(phase.name)}</div>
      <p class="week-focus">${escapeHtml(weekData.focus)}</p>
      <div class="badge-row">
        ${weekData.deload ? '<span class="badge badge-deload">Deload</span>' : ''}
        ${weekData.christmas ? '<span class="badge badge-xmas">Christmas break</span>' : ''}
      </div>
      <div class="completion-card ${floorHit ? 'floor-hit' : ''}">
        <div class="completion-count">${doneCount}<span class="of">/${target}</span></div>
        <div class="completion-label">
          sessions done ${floorHit ? '<span class="floor-check">Floor hit ✅</span>' : `<span class="floor-need">${Math.max(floor - doneCount, 0)} more to hit floor (${floor})</span>`}
        </div>
      </div>
    </div>

    <div id="week-jump-list" class="week-jump-list hidden"></div>

    <section class="session-list">
      <h2 class="section-title">Sessions</h2>
      ${weekData.sessions.map((session, i) => sessionCard(week, session, i)).join('')}
    </section>

    ${weekData.cardio && weekData.cardio.length ? cardioSection(week, weekData.cardio) : ''}

    ${mobilitySection(week)}
  `;

  container.querySelector('#prev-week').addEventListener('click', () => navigate(`/home/${week - 1}`));
  container.querySelector('#next-week').addEventListener('click', () => navigate(`/home/${week + 1}`));
  const jumpTodayBtn = container.querySelector('#jump-today');
  if (jumpTodayBtn) jumpTodayBtn.addEventListener('click', () => navigate(`/home/${currentWeek}`));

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

  container.querySelectorAll('[data-cardio-idx]').forEach((el) => {
    el.addEventListener('change', () => {
      setCardioDone(week, Number(el.getAttribute('data-cardio-idx')), el.checked);
    });
  });

  const mobilityCountEl = container.querySelector('#mobility-count');
  container.querySelectorAll('[data-mobility-key]').forEach((el) => {
    el.addEventListener('change', () => {
      const [sec, item] = el.getAttribute('data-mobility-key').split('_');
      setMobilityTick(week, Number(sec), Number(item), el.checked);
      if (mobilityCountEl) {
        mobilityCountEl.textContent = container.querySelectorAll('[data-mobility-key]:checked').length;
      }
    });
  });

  const mobilityToggle = container.querySelector('#mobility-toggle');
  if (mobilityToggle) {
    mobilityToggle.addEventListener('click', () => {
      container.querySelector('#mobility-body').classList.toggle('hidden');
      mobilityToggle.classList.toggle('expanded');
    });
  }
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
          <div class="session-card-label">${escapeHtml(session.label)}${optional ? '' : ''}</div>
          <div class="session-card-sub">${exCount} exercises · ${loggedCount} logged</div>
        </div>
      </div>
      <div class="chevron">›</div>
    </button>
  `;
}

function cardioSection(week, cardio) {
  const ticks = getCardioTicks(week);
  return `
    <section class="cardio-section">
      <h2 class="section-title">Cardio this week</h2>
      <div class="check-list">
        ${cardio
          .map(
            (c, i) => `
          <label class="check-row">
            <input type="checkbox" data-cardio-idx="${i}" ${ticks[i] ? 'checked' : ''} />
            <span class="check-row-text">
              <strong>${escapeHtml(c.name)}</strong>
              <span class="muted">${escapeHtml(c.prescription)} · ${escapeHtml(c.tempo)}</span>
            </span>
          </label>`
          )
          .join('')}
      </div>
    </section>
  `;
}

function mobilitySection(week) {
  const mobility = getPlan().mobility || [];
  const ticks = getMobilityTicks(week);
  const totalItems = mobility.reduce((sum, s) => sum + s.items.length, 0);
  const doneItems = Object.values(ticks).filter(Boolean).length;
  return `
    <section class="mobility-section">
      <button class="section-title-toggle" id="mobility-toggle">
        <span>Mobility this week (<span id="mobility-count">${doneItems}</span>/${totalItems})</span>
        <span class="toggle-caret">▾</span>
      </button>
      <div id="mobility-body" class="hidden">
        ${mobility
          .map(
            (sec, si) => `
          <div class="mobility-group">
            <div class="mobility-group-title">${escapeHtml(sec.section)} <span class="muted">· ${escapeHtml(sec.when)}</span></div>
            <div class="check-list">
              ${sec.items
                .map(
                  (item, ii) => `
                <label class="check-row">
                  <input type="checkbox" data-mobility-key="${si}_${ii}" ${ticks[`${si}_${ii}`] ? 'checked' : ''} />
                  <span class="check-row-text">
                    <strong>${escapeHtml(item[0])}</strong>
                    <span class="muted">${escapeHtml(item[1])}</span>
                  </span>
                </label>`
                )
                .join('')}
            </div>
          </div>`
          )
          .join('')}
      </div>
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
      html += `<button class="jump-week-btn ${w.week === activeWeek ? 'active' : ''} ${w.week === currentWeek ? 'is-today' : ''}" data-week="${w.week}">
        <span>${w.week}</span>
        ${floorHit ? '<span class="dot dot-done"></span>' : doneCount > 0 ? '<span class="dot dot-partial"></span>' : ''}
      </button>`;
    }
    html += `</div></div>`;
  }
  return html;
}
