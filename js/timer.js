// Rest timer: a singleton sticky bar that lives on <body>, outside the
// router's #app-content, so in-view re-renders (which replace innerHTML)
// can't kill a running countdown. Deliberately not persisted across full
// page reloads.

import { getRestTimerSeconds } from './store.js';

let barEl = null;
let intervalId = null;
let endsAt = 0;
let totalMs = 0;
let hideTimeout = null;

function ensureBar() {
  if (barEl && document.body.contains(barEl)) return barEl;
  barEl = document.createElement('div');
  barEl.className = 'timer-bar hidden';
  barEl.innerHTML = `
    <div class="timer-track"><div class="timer-fill"></div></div>
    <div class="timer-row">
      <span class="timer-label">Rest</span>
      <span class="timer-time" data-timer-time>0:00</span>
      <button class="timer-btn" data-timer-add>+15s</button>
      <button class="timer-btn timer-skip" data-timer-skip>Skip</button>
    </div>
  `;
  barEl.querySelector('[data-timer-add]').addEventListener('click', () => {
    if (!intervalId) return;
    endsAt += 15000;
    totalMs += 15000;
    tick();
  });
  barEl.querySelector('[data-timer-skip]').addEventListener('click', () => stopRestTimer());
  document.body.appendChild(barEl);
  return barEl;
}

function formatTime(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function tick() {
  const remaining = endsAt - Date.now();
  if (remaining <= 0) {
    complete();
    return;
  }
  barEl.querySelector('[data-timer-time]').textContent = formatTime(remaining);
  barEl.querySelector('.timer-fill').style.width = `${(remaining / totalMs) * 100}%`;
}

function complete() {
  clearInterval(intervalId);
  intervalId = null;
  barEl.querySelector('[data-timer-time]').textContent = '0:00';
  barEl.querySelector('.timer-fill').style.width = '0%';
  barEl.classList.add('timer-done');
  if (navigator.vibrate) navigator.vibrate(200);
  hideTimeout = setTimeout(() => stopRestTimer(), 1800);
}

export function startRestTimer() {
  const bar = ensureBar();
  clearInterval(intervalId);
  clearTimeout(hideTimeout);
  bar.classList.remove('timer-done', 'hidden');
  totalMs = getRestTimerSeconds() * 1000;
  endsAt = Date.now() + totalMs;
  tick();
  intervalId = setInterval(tick, 250);
}

export function stopRestTimer() {
  clearInterval(intervalId);
  clearTimeout(hideTimeout);
  intervalId = null;
  if (barEl) {
    barEl.classList.add('hidden');
    barEl.classList.remove('timer-done');
  }
}
