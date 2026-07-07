// App-shell service worker. Only caches static program files —
// it never touches localStorage, so user logs are never affected
// by an app update or cache eviction.
const CACHE_NAME = 'rft-cache-v2';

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
  './js/views/home.js',
  './js/views/session.js',
  './js/views/progress.js',
  './js/views/reference.js',
  './js/views/nutrition.js',
  './js/views/backup.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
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
    fetch(event.request)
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
