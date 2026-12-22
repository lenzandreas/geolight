// Geolight service worker: precaches the whole build (list and version injected at build time by
// vite.config.ts) and serves it cache-first. A cache is written only once, on install, and never
// mixes builds: a new build brings a new worker with a cache of its own, which takes over when complete.
const CACHE = 'geolight-__VERSION__';
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (event) => {
  // 'reload' skips the browser's HTTP cache, which may still hold files of the build before.
  const files = PRECACHE.map((url) => new Request(url, { cache: 'reload' }));
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(files)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(req, { ignoreSearch: true }))
      // Not part of the build: the network, or a plain error response rather than none at all.
      .then((cached) => cached || fetch(req).catch(() => Response.error())),
  );
});
