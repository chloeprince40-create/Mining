// Service worker template. scripts/build.mjs replaces the cache name and precache list below.
const CACHE = '__CACHE__';
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) =>
        Promise.all(
          PRECACHE.map((url) =>
            c.add(new Request(url, { credentials: 'same-origin' })).catch(() => {}),
          ),
        ),
      )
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
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // API responses are never cached. When the network is down, return a small
  // JSON offline response so the app can show its offline state without a
  // browser network error page or console noise.
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(
      fetch(req).catch(() => new Response(JSON.stringify({ ok: false, offline: true, error: 'OFFLINE' }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
      })),
    );
    return;
  }
  if (req.method !== 'GET') return;

  // Always check the network for the service worker itself; never serve a
  // stale sw.js from cache (cache-first would freeze the worker forever).
  if (url.pathname === '/sw.js') {
    e.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }

  // Page loads: serve the cached shell at once, then refresh it in the background.
  // Offline always falls back to the cached shell, never the browser error page.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cached = await caches.match('/index.html');
      if (cached) {
        e.waitUntil(
          fetch(req)
            .then((res) => {
              if (res && res.ok && res.type === 'basic') {
                const copy = res.clone();
                caches.open(CACHE).then((c) => c.put('/index.html', copy)).catch(() => {});
              }
            })
            .catch(() => {}),
        );
        return cached;
      }
      try {
        const res = await fetch(req);
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/index.html', copy)).catch(() => {});
        }
        return res;
      } catch {
        return (await caches.match('/index.html')) || (await caches.match('/')) || new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } });
      }
    })());
    return;
  }

  // Cache-first for hashed bundles, art, flags, icons and styles; runtime cache on miss.
  e.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    }),
  );
});

/* v61 */
