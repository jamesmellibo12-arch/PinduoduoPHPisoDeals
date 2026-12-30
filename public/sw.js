/**
 * PINDUODUO PH – Network-First Auto-Updating Service Worker
 *
 * Strategy:
 * - ALWAYS network-first for HTML, JS, CSS, and same-origin static assets so
 *   members always receive fresh deployments instead of stale cached code.
 * - NEVER cache or intercept Supabase API, Auth, Storage, Realtime, or Functions
 *   requests so Admin edits (products, banners, Daily Verse, orders, points)
 *   reflect immediately.
 * - Immediately activates new versions via skipWaiting() + clients.claim().
 */

const CACHE_NAME = 'pdd-ph-runtime-v1';

function isBypassedRequest(url, request) {
  if (request.method !== 'GET') return true;

  // Never cache cross-origin requests (including all Supabase endpoints)
  if (url.origin !== self.location.origin) return true;

  const pathname = url.pathname.toLowerCase();

  // Never intercept service worker, manifest, or API/Supabase proxy paths
  if (
    pathname === '/sw.js' ||
    pathname === '/manifest.webmanifest' ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/rest/') ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/storage/') ||
    pathname.startsWith('/realtime/') ||
    pathname.startsWith('/functions/')
  ) {
    return true;
  }

  // Extra safety guard for any Supabase hostname pattern
  const host = url.hostname.toLowerCase();
  if (host.includes('supabase.co') || host.includes('supabase.in')) {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (isBypassedRequest(url, request)) {
    return;
  }

  const isNavigation =
    request.mode === 'navigate' ||
    (request.headers.get('accept') || '').includes('text/html');

  event.respondWith(
    (async () => {
      try {
        const networkResponse = await fetch(
          isNavigation ? new Request(request, { cache: 'no-store' }) : request,
        );

        // Cache successful same-origin responses strictly as an offline fallback
        if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
          const clone = networkResponse.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(request, clone))
            .catch(() => {
              // Ignore quota or private-mode cache errors
            });
        }

        return networkResponse;
      } catch {
        const cached = await caches.match(request);
        if (cached) return cached;

        if (isNavigation) {
          const shell = await caches.match('/');
          if (shell) return shell;
        }

        return new Response('Offline — please reconnect to load the latest updates.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
    })(),
  );
});
