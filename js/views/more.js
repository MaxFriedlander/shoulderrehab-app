import { navigate } from '../router.js';
import {
  getEquipmentMode,
  setEquipmentMode,
  getRestTimerSeconds,
  cycleRestTimerSeconds,
  getSoundOn,
  setSoundOn,
  resetPlanOverrides,
  getPlanOverridesArray,
} from '../store.js';

const LINKS = [
  { icon: 'icon-utensils', label: 'Nutrition', sub: 'Calorie, protein and water targets', route: '/nutrition' },
  { icon: 'icon-download', label: 'Backup', sub: 'Export, import, share your data', route: '/backup' },
  { icon: 'icon-sparkle', label: "What's New", sub: 'Release notes', route: '/whatsnew' },
];

export function render(container) {
  container.innerHTML = `
    <h1 class="page-title">More</h1>

    <div class="more-links">
      ${LINKS.map(
        (l) => `
        <button class="more-row" data-more-route="${l.route}">
          <svg class="more-row-icon"><use href="#${l.icon}"/></svg>
          <span class="more-row-text">
            <strong>${l.label}</strong>
            <span class="muted">${l.sub}</span>
          </span>
          <svg class="more-row-chevron"><use href="#icon-chevron"/></svg>
        </button>`
      ).join('')}
    </div>

    <section class="card">
      <h2 class="section-title">Settings</h2>

      <div class="setting-row">
        <span class="setting-label">Equipment</span>
        <div class="segmented" id="equipment-toggle">
          <button class="segment ${getEquipmentMode() === 'gym' ? 'active' : ''}" data-mode="gym">
            <svg class="segment-icon"><use href="#icon-dumbbell"/></svg> Gym
          </button>
          <button class="segment ${getEquipmentMode() === 'home' ? 'active' : ''}" data-mode="home">
            <svg class="segment-icon"><use href="#icon-home"/></svg> Home
          </button>
        </div>
      </div>
      <p class="muted setting-hint">Home mode swaps machine exercises for versions you can do with dumbbells, bands and bodyweight.</p>

      <div class="setting-row">
        <span class="setting-label">Rest timer default</span>
        <button class="pill-btn" id="rest-default">${getRestTimerSeconds()}s</button>
      </div>

      <div class="setting-row">
        <span class="setting-label">Rest timer sound</span>
        <button class="pill-btn ${getSoundOn() ? 'pill-on' : ''}" id="sound-toggle">${getSoundOn() ? 'On' : 'Off'}</button>
      </div>
      <p class="muted setting-hint">With sound on, you'll also get a notification when rest ends while the screen is off (if you allow notifications).</p>

      <div class="setting-row">
        <span class="setting-label">Plan edits</span>
        <button class="pill-btn" id="reset-plan-edits">Reset all (${getPlanOverridesArray().length})</button>
      </div>
      <p class="muted setting-hint">Removes every exercise edit, swap, removal and addition — the program returns to the plan as written. Your logged sets are untouched.</p>
    </section>
  `;

  container.querySelectorAll('[data-more-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.getAttribute('data-more-route')));
  });

  container.querySelectorAll('#equipment-toggle .segment').forEach((btn) => {
    btn.addEventListener('click', () => {
      setEquipmentMode(btn.getAttribute('data-mode'));
      container.querySelectorAll('#equipment-toggle .segment').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  container.querySelector('#rest-default').addEventListener('click', (e) => {
    e.target.textContent = `${cycleRestTimerSeconds()}s`;
  });

  container.querySelector('#reset-plan-edits').addEventListener('click', () => {
    const n = getPlanOverridesArray().length;
    if (!n) return;
    if (confirm(`Reset all ${n} plan edit${n > 1 ? 's' : ''}? The program returns to the plan as written. Logged sets are untouched.`)) {
      resetPlanOverrides();
      render(container);
    }
  });

  container.querySelector('#sound-toggle').addEventListener('click', (e) => {
    const on = !getSoundOn();
    setSoundOn(on);
    e.target.textContent = on ? 'On' : 'Off';
    e.target.classList.toggle('pill-on', on);
    // §C4: ask for notification permission the first time sound is enabled —
    // never unprompted on boot.
    if (on && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  });
}
