import { loadPlan } from './planData.js';
import { route, notFound, startRouter, navigate } from './router.js';
import * as home from './views/home.js';
import * as session from './views/session.js';
import * as progress from './views/progress.js';
import * as reference from './views/reference.js';
import * as nutrition from './views/nutrition.js';
import * as backup from './views/backup.js';

const appEl = document.getElementById('app-content');

function mount(view, params = {}) {
  try {
    view.render(appEl, params);
  } catch (err) {
    console.error(err);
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
notFound(() => navigate('/home'));

function initNav() {
  document.querySelectorAll('#bottom-nav [data-nav-link]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.getAttribute('data-nav-link')));
  });
}

async function boot() {
  try {
    await loadPlan();
  } catch (err) {
    console.error(err);
    appEl.innerHTML = `<p class="empty-state">Could not load the training plan (plan_data.json). Make sure it was loaded once while online, then try again.</p>`;
    return;
  }
  initNav();
  startRouter();
}

boot();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => console.error('SW registration failed', err));
  });
}
