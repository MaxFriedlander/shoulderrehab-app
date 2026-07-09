// Rest timer: a singleton sticky bar that lives on <body>, outside the
// router's #app-content, so in-view re-renders (which replace innerHTML)
// can't kill a running countdown. Deliberately not persisted across full
// page reloads.
//
// v3 (§C4): duration comes from the per-exercise override when set, a
// two-tone chime plays on completion (Web Audio, unlocked on first user
// gesture, gated by the sound setting), a local notification fires if the
// page is hidden, and an optional inline chip next to the triggering set
// row mirrors the countdown.

import { getRestSecondsFor, getSoundOn } from './store.js';

let barEl = null;
let intervalId = null;
let endsAt = 0;
let totalMs = 0;
let hideTimeout = null;
let inlineChip = null;

// --- Web Audio chime, created/unlocked on user gestures ---
let audioCtx = null;

function unlockAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  if (!audioCtx) {
    try { audioCtx = new Ctx(); } catch { return; }
  }
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
}

function chime() {
  if (!getSoundOn() || !audioCtx || audioCtx.state !== 'running') return;
  try {
    const t0 = audioCtx.currentTime;
    [880, 1174.7].forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = t0 + i * 0.18;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    });
  } catch {
    // audio is best-effort
  }
}

function notifyIfHidden() {
  if (typeof Notification === 'undefined') return;
  if (document.visibilityState !== 'hidden') return;
  if (Notification.permission !== 'granted') return;
  try {
    // eslint-disable-next-line no-new
    new Notification('Rest over — back to work');
  } catch {
    // some platforms only allow SW-based notifications; fine to skip
  }
}

function ensureBar() {
  if (barEl && document.body.contains(barEl)) return barEl;
  barEl = document.createElement('div');
  barEl.className = 'timer-bar hidden';
  barEl.innerHTML = `
    <div class="timer-track"><div class="timer-fill"></div></div>
    <div class="timer-row">
      <svg class="timer-icon"><use href="#icon-timer"/></svg>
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

function updateInlineChip(text) {
  if (!inlineChip) return;
  if (!inlineChip.isConnected) {
    inlineChip = null; // the view re-rendered; drop the stale reference
    return;
  }
  if (text == null) {
    inlineChip.classList.add('hidden');
  } else {
    inlineChip.classList.remove('hidden');
    inlineChip.textContent = text;
  }
}

function tick() {
  const remaining = endsAt - Date.now();
  if (remaining <= 0) {
    complete();
    return;
  }
  const label = formatTime(remaining);
  barEl.querySelector('[data-timer-time]').textContent = label;
  barEl.querySelector('.timer-fill').style.width = `${(remaining / totalMs) * 100}%`;
  updateInlineChip(label);
}

function complete() {
  clearInterval(intervalId);
  intervalId = null;
  barEl.querySelector('[data-timer-time]').textContent = '0:00';
  barEl.querySelector('.timer-fill').style.width = '0%';
  barEl.classList.add('timer-done');
  if (navigator.vibrate) navigator.vibrate(200);
  chime();
  notifyIfHidden();
  updateInlineChip(null);
  hideTimeout = setTimeout(() => stopRestTimer(), 1800);
}

export function startRestTimer(exerciseName, chipEl = null) {
  const bar = ensureBar();
  clearInterval(intervalId);
  clearTimeout(hideTimeout);
  updateInlineChip(null);
  inlineChip = chipEl;
  bar.classList.remove('timer-done', 'hidden');
  totalMs = getRestSecondsFor(exerciseName) * 1000;
  endsAt = Date.now() + totalMs;
  tick();
  intervalId = setInterval(tick, 250);
}

export function stopRestTimer() {
  clearInterval(intervalId);
  clearTimeout(hideTimeout);
  intervalId = null;
  updateInlineChip(null);
  inlineChip = null;
  if (barEl) {
    barEl.classList.add('hidden');
    barEl.classList.remove('timer-done');
  }
}
