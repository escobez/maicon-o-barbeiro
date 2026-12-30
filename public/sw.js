// Unified Service Worker for Barbearia Maicon Douglas
// 1. Offline-resilient App Shell caching (never caches /api/*, dev Vite modules, or Firestore traffic)
// 2. Real background Web Push notifications (even when browser/app is closed)
// 3. Smart notification click routing across Android, Desktop, and iOS Home Screen PWA

const CACHE_NAME = 'bmd-app-shell-v2';
const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('bmd-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isStaticCacheablePath(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/uploads/') ||
    pathname.startsWith('/src/assets/') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/icon.svg' ||
    pathname === '/apple-touch-icon.png' ||
    pathname.startsWith('/pwa-')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle same-origin requests; let Firebase, Google Fonts, etc. pass directly
  if (url.origin !== self.location.origin) return;

  // Never cache API endpoints, service worker itself, or Vite dev runtime endpoints
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/sw.js' ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/node_modules/') ||
    (url.pathname.startsWith('/src/') && !url.pathname.startsWith('/src/assets/'))
  ) {
    return;
  }

  // HTML navigations: Network-First with cached app-shell fallback when offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/');
          return cached || Response.error();
        })
    );
    return;
  }

  // Static app assets, icons & barber photos: Stale-While-Revalidate
  if (isStaticCacheablePath(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone()).catch(() => undefined);
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    );
  }
});

// Receive background Web Push messages from the server
self.addEventListener('push', (event) => {
  let title = 'Barbearia Maicon Douglas';
  let body = 'Você tem uma atualização de agendamento.';
  let tag = 'bmd-push';
  let url = '/';

  if (event.data) {
    try {
      const payload = event.data.json();
      if (payload && typeof payload === 'object') {
        if (typeof payload.title === 'string' && payload.title.trim()) {
          title = payload.title.trim().slice(0, 120);
        }
        if (typeof payload.body === 'string' && payload.body.trim()) {
          body = payload.body.trim().slice(0, 500);
        }
        if (typeof payload.tag === 'string' && payload.tag.trim()) {
          tag = payload.tag.trim().slice(0, 80);
        }
        if (
          typeof payload.url === 'string' &&
          (payload.url.startsWith('/') || payload.url.startsWith('#'))
        ) {
          url = payload.url;
        }
      }
    } catch {
      const text = event.data.text();
      if (text && text.trim()) {
        body = text.trim().slice(0, 500);
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      renotify: true,
      data: { url },
    })
  );
});

// Handle notification click: focus an existing tab or open the target URL
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl =
    (event.notification && event.notification.data && event.notification.data.url) || '/';
  const safeUrl =
    typeof rawUrl === 'string' && (rawUrl.startsWith('/') || rawUrl.startsWith('#'))
      ? rawUrl
      : '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            if (safeUrl && safeUrl !== '/' && 'navigate' in client) {
              return client
                .navigate(safeUrl)
                .then(() => client.focus())
                .catch(() => client.focus());
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(safeUrl);
        }
        return undefined;
      })
  );
});
