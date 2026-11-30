const CACHE_NAME = 'banquet-v3';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(k => k !== CACHE_NAME)
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request, { cache: 'no-store' })
      .then(response => {
        if (response && response.status === 200) {
          const copy = response.clone();

          caches.open(CACHE_NAME)
            .then(cache => cache.put(event.request, copy))
            .catch(() => {});
        }

        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

self.addEventListener('push', event => {
  let d = {};

  try {
    d = event.data ? event.data.json() : {};
  } catch (_) {
    d = {
      title: 'Banquet Takvimi',
      body: event.data ? event.data.text() : ''
    };
  }

  const notifyPromise =
    self.registration.showNotification(
      d.title || 'Banquet Takvimi',
      {
        body: d.body || '',
        tag: d.tag || undefined,
        icon: 'icon-192.png',
        badge: 'icon-192.png',
        data: {
          url: d.url || './'
        }
      }
    );

  const syncClientsPromise =
    self.clients
      .matchAll({
        type: 'window',
        includeUncontrolled: true
      })
      .then(list => {
        for (const c of list) {
          c.postMessage({
            type: 'REVIZE_SYNC'
          });
        }
      });

  event.waitUntil(
    Promise.all([
      notifyPromise,
      syncClientsPromise
    ])
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();

  const target = new URL(
    (event.notification.data &&
      event.notification.data.url) || './',
    self.registration.scope
  ).href;

  event.waitUntil(
    self.clients
      .matchAll({
        type: 'window',
        includeUncontrolled: true
      })
      .then(list => {
        for (const c of list) {
          if (
            c.url.startsWith(self.registration.scope) &&
            'focus' in c
          ) {
            c.postMessage({
              type: 'REVIZE_SYNC'
            });

            return c.focus();
          }
        }

        return self.clients.openWindow(target);
      })
  );
});
