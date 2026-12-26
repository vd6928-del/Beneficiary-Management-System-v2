/**
 * Safe Service Worker for live deployments without force-reloading mid-edit.
 * - Never caches /api/*, /version.json, /sw.js, or HTML navigations.
 * - Caches immutable hashed static assets under /assets/* for fast repeat loads.
 * - Only activates a waiting worker when the app explicitly sends { type: 'SKIP_WAITING' }.
 */

const CACHE_NAME = 'portal-static-assets-v1';

self.addEventListener('install', () => {
  // Deliberately stay in 'installed' (waiting) state until the client safely allows skipWaiting.
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('portal-static-assets-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin requests (Cloud Run API, Firebase Auth, CDNs)
  if (url.origin !== self.location.origin) return;

  // Never cache API routes, version manifest, service worker script, or HTML navigations
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/version.json' ||
    url.pathname === '/sw.js' ||
    url.pathname === '/index.html' ||
    request.mode === 'navigate'
  ) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  // Cache-first only for Vite content-hashed static bundles under /assets/
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response && response.ok && response.type === 'basic') {
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          });
        })
      )
    );
  }
});
