// Service Worker for Barbearia Maicon Douglas
// Handles real background Web Push notifications (even when browser/site is closed)
// and click-to-focus routing across Desktop, Android Chrome, and iOS Home Screen PWA.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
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
