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

async function cachePage(pathname, res) {
  try {
    if (!res || !res.ok || res.type !== 'basic') return;
    const c = await caches.open(CACHE);
    await c.put(pathname, res);
  } catch {}
}

// Refresh one cached page from the network. Never throws, never blocks a page load.
async function refreshPage(pathname) {
  try {
    const res = await fetch(pathname, { cache: 'no-store', credentials: 'same-origin' });
    await cachePage(pathname, res);
  } catch {}
}

async function matchPage(pathname) {
  try {
    return (await caches.match(pathname)) || null;
  } catch {
    return null;
  }
}

async function handleNavigate(req) {
  try {
    const url = new URL(req.url);
    // '/' is the app shell; other paths (for example /privacy.html) use their own cached page.
    const key = url.pathname === '/' ? '/index.html' : url.pathname;
    let cached = await matchPage(key);
    if (!cached && key !== '/index.html') cached = await matchPage('/index.html');
    if (!cached) cached = await matchPage('/');
    if (cached) {
      // Background refresh: not tied to the navigate event, errors are swallowed.
      refreshPage(url.pathname === '/' ? '/index.html' : url.pathname);
      return cached;
    }
    try {
      const res = await fetch(req);
      try {
        if (res && res.ok && res.type === 'basic') cachePage(key, res.clone());
      } catch {}
      return res;
    } catch {
      const shell = (await matchPage('/index.html')) || (await matchPage('/'));
      if (shell) return shell;
      return new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } });
    }
  } catch {
    return new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } });
  }
}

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

  // Page loads: return the cached page (or the cached shell) at once, then
  // refresh it in the background. The refresh is fire-and-forget: it does not
  // use e.waitUntil on the navigate event and it never throws. Offline always
  // falls back to a cached page, never the browser error page.
  if (req.mode === 'navigate') {
    e.respondWith(handleNavigate(req));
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
