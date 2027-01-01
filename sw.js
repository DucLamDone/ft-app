/* Service Worker — Gia Phả PWA (Offline-First) */
const CACHE_NAME = 'gia-pha-shell-v10';
const DATA_CACHE_NAME = 'gia-pha-data-v1';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './css/print.css',
  './js/lunar.js',
  './js/qr.js',
  './js/default-data.js',
  './js/crypto.js',
  './js/storage.js',
  './js/graph.js',
  './js/ics.js',
  './js/export.js',
  './js/tree-canvas.js',
  './js/ui-modals.js',
  './js/app.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        APP_SHELL.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== DATA_CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Bypass GitHub API and cross-origin requests
  if (url.hostname === 'api.github.com' || url.origin !== self.location.origin) {
    return;
  }

  // data.json: Network-first, ignore ?t=... query string for cache key
  if (url.pathname.endsWith('/data.json') || url.pathname === '/data.json') {
    const cleanKey = new Request(url.origin + url.pathname);
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(DATA_CACHE_NAME).then((cache) => cache.put(cleanKey, copy));
          }
          return res;
        })
        .catch(() =>
          caches.open(DATA_CACHE_NAME).then((cache) => cache.match(cleanKey))
        )
    );
    return;
  }

  // App shell: Cache-first, update fallback via network
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) {
        return cached;
      }
      return fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => {
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        });
    })
  );
});
