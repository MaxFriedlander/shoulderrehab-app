// App-shell service worker. Only caches static program files —
// it never touches localStorage, so user logs are never affected
// by an app update or cache eviction.
// Keep in sync with CACHE_LABEL in js/version.js.
const CACHE_NAME = 'rft-cache-v4';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './plan_data.json',
  './css/styles.css',
  './js/app.js',
  './js/router.js',
  './js/planData.js',
  './js/store.js',
  './js/utils.js',
  './js/charts.js',
  './js/version.js',
  './js/toast.js',
  './js/patterns.js',
  './js/timer.js',
  './js/views/home.js',
  './js/views/session.js',
  './js/views/progress.js',
  './js/views/reference.js',
  './js/views/nutrition.js',
  './js/views/backup.js',
  './js/views/whatsnew.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
];

self.addEventListener('install', (event) => {
  // `cache: 'reload'` bypasses the browser's own HTTP cache for the
  // precache fetch, so a plain dev server without cache-control headers
  // can't cause us to precache an already-stale copy of a file.
  const requests = PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' }));
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(requests)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first: whenever you're online you always get the current file
// (and the cache is refreshed for later), so app updates show up on the
// very next reload instead of one reload behind. Only falls back to the
// cached copy when the network request fails, which is what makes the
// app still work with no connection at all.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request, { cache: 'no-store' })
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return networkResponse;
      })
      .catch(() => caches.match(event.request))
  );
});
