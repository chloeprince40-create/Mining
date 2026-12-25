// Service worker template. scripts/build.mjs replaces the cache name and precache list below.
const CACHE = "vein-v2-e4e59e64";
const PRECACHE = ["/","/index.html","/app.812da9d34d.js","/manifest.webmanifest","/icons/icon-192.png","/icons/icon-512.png","/privacy.html","/how-to-play.html"];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // API responses are never cached or intercepted here.
  if (url.pathname.startsWith('/api/')) return;

  // Always check the network for the service worker itself; never serve a
  // stale sw.js from cache (cache-first would freeze the worker forever).
  if (url.pathname === '/sw.js') {
    e.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }

  // Network-first for the app bundle and page loads so a new deploy is picked up on the next refresh.
  if (url.pathname === '/app.js' || req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('/index.html', copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(req)) || (await caches.match('/index.html')) || (await caches.match('/'))),
    );
    return;
  }

  // Cache-first for hashed bundles, flags and icons; runtime cache on miss.
  e.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      });
    }),
  );
});

/* v60 */
