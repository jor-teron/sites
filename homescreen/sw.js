const CACHE_NAME = 'homescreen-v7';

const ASSETS = [
  './',
  './index.html',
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
  './core/toast.js',
  './apps/notepad/',
  './apps/notepad/index.html',
  './apps/notepad/app.css',
  './apps/notepad/app.js',
  './apps/camera/',
  './apps/camera/index.html',
  './apps/camera/app.css',
  './apps/camera/app.js',
  './apps/flashlight/',
  './apps/flashlight/index.html',
  './apps/flashlight/app.css',
  './apps/flashlight/app.js',
  './apps/photos/',
  './apps/photos/index.html',
  './apps/photos/app.css',
  './apps/photos/app.js',
  './apps/emergency/',
  './apps/emergency/index.html',
  './apps/emergency/app.css',
  './apps/emergency/app.js'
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
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(event.request).then((cached) => {
        const networkFetch = fetch(event.request)
          .then((res) => {
            if (res && res.ok) cache.put(event.request, res.clone());
            return res;
          })
          .catch(() => cached);
        if (cached) {
          event.waitUntil(networkFetch);
          return cached;
        }
        return networkFetch;
      })
    )
  );
});
