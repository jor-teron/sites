const CACHE_NAME = 'homescreen-v2';

const ASSETS = [
  './',
  './index.html',
  './ui/homescreen.css',
  './ui/tokens.css',
  './ui/layout.css',
  './ui/modals.css',
  './core/main.js',
  './core/about.js',
  './core/admin.js',
  './core/bridge.js',
  './core/clock.js',
  './core/contacts.js',
  './core/grid.js',
  './core/pin.js',
  './core/prefs.js',
  './core/storage.js',
  './core/toast.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
