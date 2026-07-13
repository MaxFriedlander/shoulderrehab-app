// App-shell service worker. Only caches static program files —
// it never touches localStorage, so user logs are never affected
// by an app update or cache eviction.
// Keep in sync with CACHE_LABEL in js/version.js.
const CACHE_NAME = 'rft-cache-v6';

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
  './js/plates.js',
  './js/views/home.js',
  './js/views/session.js',
  './js/views/progress.js',
  './js/views/reference.js',
  './js/views/nutrition.js',
  './js/views/backup.js',
  './js/views/whatsnew.js',
  './js/views/more.js',
  './js/views/editsheet.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
];

self.addEventListener('install', (event) => {
  // `cache: 'reload'` bypasses the browser's own HTTP cache for the
  // precache fetch, so a plain dev server without cache-control headers
  // can't cause us to precache an already-stale copy of a file.
  //
  // §E3: no skipWaiting here — a new version installs and then WAITS until
  // the user accepts the in-app "Update ready" toast, which posts the
  // skipWaiting message below. The app must never reload itself mid-session.
  const requests = PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(requests)));
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// §E3 stale-while-revalidate: respond from cache immediately when present
// (instant app-shell loads), and fire a background fetch that refreshes the
// cache for next time. Cache misses go to the network and get cached. A
// changed sw.js still triggers the install/waiting/update-toast cycle above,
// which is what actually ships new versions atomically.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const refresh = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => cached);

      return cached || refresh;
    })
  );
});
