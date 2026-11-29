const CACHE_VERSION = '__GAMBITFORGE_SW_VERSION__';
const CACHE_NAME = `gambitforge-${CACHE_VERSION}`;
const FONT_CACHE_NAME = 'gambitforge-fonts-v1';
const PRECACHE_URLS = /*__GAMBITFORGE_PRECACHE_URLS__*/ [];

function isApiRequest(url) {
  if (url.origin !== self.location.origin) return false;
  const scopePath = new URL(self.registration.scope).pathname;
  return (
    url.pathname.startsWith(`${scopePath}api/`) ||
    url.pathname === `${scopePath}api` ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/api'
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      if (PRECACHE_URLS.length > 0) {
        const cache = await caches.open(CACHE_NAME);
        await Promise.all(
          PRECACHE_URLS.map(async (relUrl) => {
            try {
              const absoluteUrl = new URL(relUrl, self.registration.scope).href;
              const response = await fetch(
                new Request(absoluteUrl, { cache: 'reload' })
              );
              if (response.ok) {
                await cache.put(absoluteUrl, response);
              }
            } catch {
              // Ignore individual transient precache error
            }
          })
        );
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith('gambitforge-') &&
              key !== CACHE_NAME &&
              key !== FONT_CACHE_NAME
          )
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // CRITICAL: NEVER cache API requests (auth, cloud sync, external Lichess/Chess.com games)
  if (isApiRequest(url)) {
    return;
  }

  // Never serve stale sw.js from cache
  if (url.origin === self.location.origin && url.pathname.endsWith('/sw.js')) {
    return;
  }

  // Cross-origin: only stale-while-revalidate Google Fonts stylesheets/woff2
  if (url.origin !== self.location.origin) {
    if (
      url.hostname === 'fonts.googleapis.com' ||
      url.hostname === 'fonts.gstatic.com'
    ) {
      event.respondWith(
        (async () => {
          const cache = await caches.open(FONT_CACHE_NAME);
          const cached = await cache.match(event.request);
          const networkPromise = fetch(event.request)
            .then((res) => {
              if (res && res.ok) {
                void cache.put(event.request, res.clone());
              }
              return res;
            })
            .catch(() => cached ?? Response.error());
          return cached ?? networkPromise;
        })()
      );
    }
    return;
  }

  // Navigation: Network-First so updates land immediately, with offline fallback
  if (event.request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const networkRes = await fetch(event.request);
          if (networkRes && networkRes.ok) {
            await cache.put(
              new URL('./index.html', self.registration.scope).href,
              networkRes.clone()
            );
          }
          return networkRes;
        } catch {
          const indexUrl = new URL('./index.html', self.registration.scope).href;
          return (
            (await caches.match(event.request)) ??
            (await caches.match(indexUrl)) ??
            (await caches.match(self.registration.scope)) ??
            Response.error()
          );
        }
      })()
    );
    return;
  }

  // Static assets (JS, CSS, Stockfish .wasm/.js, piece SVGs, icons, webmanifest): Cache-First
  event.respondWith(
    (async () => {
      const cached = await caches.match(event.request);
      if (cached) {
        return cached;
      }
      const response = await fetch(event.request);
      if (response && response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(event.request, response.clone());
      }
      return response;
    })()
  );
});
