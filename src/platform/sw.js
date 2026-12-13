// Geolight service worker: precaches the whole build (list injected at build time by
// vite.config.ts), serves cache-first, and refreshes in the background.
const CACHE = 'geolight-__VERSION__';
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()),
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
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      // Refresh the copy in the background; waitUntil keeps the worker alive until it is stored.
      const network = fetch(req);
      event.waitUntil(network.then((res) => (res.ok ? cache.put(req, res.clone()) : undefined)).catch(() => undefined));
      // Nothing cached and no network: a plain error response rather than none at all.
      return cached || network.catch(() => Response.error());
    }),
  );
});
