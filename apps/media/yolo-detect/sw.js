/* App-scoped offline Service Worker for YOLO26n Object Detector */
const SHELL_CACHE = 'yolo-detect-shell-v3';

const SHELL_ASSETS = [
  './',
  './index.html',
  './yolo-detect.html',
  './yd_main.js',
  './ui/yd_base.css',
  './ui/yd_canvas.js',
  './ui/yd_camera.js',
  './core/yd_labels.js',
  './core/yd_models.js',
  './core/yd_preprocess.js',
  './core/yd_postprocess.js',
  './core/yd_worker.js',
  './vendor/ort/ort.webgpu.min.js',
  './vendor/ort/ort-wasm-simd-threaded.jsep.mjs',
  './vendor/ort/ort-wasm-simd-threaded.jsep.wasm'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('yolo-detect-shell-') && k !== SHELL_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Let the ONNX model pass through to yd_worker.js so streaming progress + yolo-detect-v1 cache work
  if (url.pathname.endsWith('.onnx')) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
