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
  onNavigate(() => updatePhaseAccent());
  updatePhaseAccent();
  startRouter();
}

boot();

// Auto-update: once a newly-deployed service worker takes over, reload once
// so you always land on the current version instead of needing to know to
// manually reload twice. Skipped on a first-ever install (nothing stale to
// fix yet), and debounced so it can only ever fire a single reload.
if ('serviceWorker' in navigator) {
  let refreshing = false;
  const hadController = !!navigator.serviceWorker.controller;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('sw.js')
      .then((reg) => reg.update().catch(() => {}))
      .catch((err) => console.error('SW registration failed', err));
  });
}
