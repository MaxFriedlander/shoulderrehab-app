import { loadPlan, getPhaseForWeek } from './planData.js';
import { route, notFound, startRouter, navigate, onNavigate } from './router.js';
import { showToast } from './toast.js';
import * as home from './views/home.js';
import { computeCurrentWeek } from './views/home.js';
import * as session from './views/session.js';
import * as progress from './views/progress.js';
import * as reference from './views/reference.js';
import * as nutrition from './views/nutrition.js';
import * as backup from './views/backup.js';
import * as whatsnew from './views/whatsnew.js';
import * as more from './views/more.js';

const appEl = document.getElementById('app-content');

function mount(view, params = {}) {
  try {
    view.render(appEl, params);
  } catch (err) {
    console.error(err);
    showToast('Something went wrong rendering this screen.', { type: 'error' });
    appEl.innerHTML = `<p class="empty-state">Something went wrong rendering this screen. Try reloading.</p>`;
  }
}

route('/home', () => mount(home));
route('/home/:week', (p) => mount(home, p));
route('/session/:week/:sessionIndex', (p) => mount(session, p));
route('/progress', () => mount(progress));
route('/reference', () => mount(reference));
route('/reference/:tab', (p) => mount(reference, p));
route('/nutrition', () => mount(nutrition));
route('/backup', () => mount(backup));
route('/whatsnew', () => mount(whatsnew));
route('/more', () => mount(more));
notFound(() => navigate('/home'));

function initNav() {
  document.querySelectorAll('#bottom-nav [data-nav-link]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.getAttribute('data-nav-link')));
  });
}

// §C2: the app's brand accent follows the current training phase. Set as a
// CSS variable on <body> at boot and on every navigation (cheap, and keeps
// it fresh when a week boundary passes while the app stays open).
function updatePhaseAccent() {
  try {
    const phase = getPhaseForWeek(computeCurrentWeek());
    if (phase) document.body.style.setProperty('--phase-accent', phase.color);
  } catch {
    // plan not loaded yet — boot() sets it after load
  }
}

// §E2: keep the screen awake while a session view is mounted. Silent
// failure is fine (unsupported browsers, low battery, etc.).
let wakeLock = null;
let onSessionRoute = false;

async function acquireWakeLock() {
  try {
    wakeLock = await navigator.wakeLock?.request?.('screen');
  } catch {
    wakeLock = null;
  }
}

function releaseWakeLock() {
  try {
    wakeLock?.release?.();
  } catch {
    // already released
  }
  wakeLock = null;
}

function syncWakeLock(path) {
  onSessionRoute = path.startsWith('/session/');
  if (onSessionRoute) acquireWakeLock(); else releaseWakeLock();
}

document.addEventListener('visibilitychange', () => {
  // The OS drops wake locks on hide; re-acquire when we come back.
  if (document.visibilityState === 'visible' && onSessionRoute) acquireWakeLock();
});

async function boot() {
  // Ask the browser to protect our origin's storage from eviction.
  // Fire-and-forget: a rejection just means we keep best-effort storage.
  navigator.storage?.persist?.().catch(() => {});
  try {
    await loadPlan();
  } catch (err) {
    console.error(err);
    appEl.innerHTML = `<p class="empty-state">Could not load the training plan (plan_data.json). Make sure it was loaded once while online, then try again.</p>`;
    return;
  }
  initNav();
  onNavigate((path) => {
    updatePhaseAccent();
    syncWakeLock(path);
  });
  updatePhaseAccent();
  startRouter();
}

boot();

// §E3: update flow. No more auto-reload — a new version waits until the
// user opts in via a persistent toast, so the app never reloads itself
// mid-workout. Tapping the toast tells the waiting worker to take over,
// and only that user-initiated controllerchange triggers the reload.
if ('serviceWorker' in navigator) {
  let userAcceptedUpdate = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (userAcceptedUpdate) window.location.reload();
  });

  const offerUpdate = (reg) => {
    showToast('Update ready — tap to refresh', {
      sticky: true,
      onClick: () => {
        userAcceptedUpdate = true;
        reg.waiting?.postMessage('skipWaiting');
      },
    });
  };

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('sw.js')
      .then((reg) => {
        reg.update().catch(() => {});
        if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg);
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(reg);
          });
        });
      })
      .catch((err) => console.error('SW registration failed', err));
  });
}
