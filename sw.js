const CACHE_NAME = 'banquet-v6';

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

  // Bildirim metnindeki emoji ve görünmez varyasyon işaretlerini temizle.
  const clean = v => String(v ?? '')
    .replace(
      /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{2B00}-\u{2BFF}\uFE0F\u200D]/gu,
      ''
    )
    .replace(/^[\s:–—-]+|[\s:–—-]+$/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim();

  const action = clean(
    d.action ||
    d.data?.action ||
    ''
  );

  const snapshot =
    d.snapshot ||
    d.data?.snapshot ||
    {};

  const eventName = clean(
    d.event_name ||
    d.data?.event_name ||
    d.data?.eventName ||
    snapshot.name ||
    snapshot.event_name ||
    ''
  );

  const actor = clean(
    d.actor_name ||
    d.data?.actor_name ||
    d.data?.actorName ||
    ''
  );

  let title = clean(
    d.title ||
    d.data?.title ||
    'Banquet Takvimi'
  );

  let body = clean(
    d.body ||
    d.data?.body ||
    ''
  );

  if (
    /^Yeni Organizasyon\s*:/i.test(title) ||
    /^Yeni Rezervasyon\s*:/i.test(title)
  ) {
    const name = clean(
      title.replace(
        /^(Yeni Organizasyon|Yeni Rezervasyon)\s*:\s*/i,
        ''
      )
    );

    title = 'Yeni Organizasyon';

    if (
      name &&
      !/^Organizasyon Adı\s*:/im.test(body)
    ) {
      body =
        `Organizasyon Adı: ${name}\n${body}`;
    }
  }

  const normalizedAction =
    action
      .toLowerCase()
      .replace(/ı/g, 'i');

  if (
    normalizedAction === 'yeni' ||
    normalizedAction === 'yeni_rezervasyon' ||
    /^Yeni Organizasyon/i.test(title) ||
    /^Yeni Rezervasyon/i.test(title)
  ) {
    title = 'Yeni Organizasyon';
  } else if (
    normalizedAction === 'revize' ||
    normalizedAction === 'revized' ||
    /^Revize/i.test(title)
  ) {
    title = 'Revize';
  } else if (
    normalizedAction === 'silindi' ||
    normalizedAction === 'silme' ||
    /^Silindi/i.test(title)
  ) {
    title = 'Silindi';
  } else if (
    normalizedAction === 'iptal' ||
    normalizedAction === 'cancelled' ||
    /^İptal/i.test(title)
  ) {
    title = 'İptal Edildi';
  } else if (
    normalizedAction === 'geri_alindi' ||
    normalizedAction === 'geri_alındı' ||
    /^Geri al[ıi]nd[ıi]/i.test(title)
  ) {
    title = 'Geri alındı';
  }

  const parsed = new Map();
  for (const rawLine of body.split(/\r?\n/)) {
    const cLine = clean(rawLine);
    if (!cLine || /^from Banquet$/i.test(cLine)) continue;
    const idx = cLine.indexOf(':');
    if (idx > 0) {
      const k = clean(cLine.slice(0, idx));
      const v = clean(cLine.slice(idx + 1));
      if (k && v && v !== '—' && !parsed.has(k)) {
        parsed.set(k, v);
      }
    }
  }

  const hasSlot =
    snapshot.start !== undefined ||
    snapshot.end !== undefined ||
    snapshot.hall !== undefined;
  const builtSlot = hasSlot
    ? `${clean(snapshot.start || '—')}–${clean(snapshot.end || '—')} / ${clean(snapshot.hall || '—')}`
    : '';

  const hasPaxStatus =
    snapshot.pax !== undefined ||
    snapshot.status !== undefined;
  const builtPaxStatus = hasPaxStatus
    ? `${clean(snapshot.pax ?? '—')} - ${clean(snapshot.status || '—')}`
    : '';

  const getVal = (label, fallback = '') => {
    const p = parsed.get(label);
    return p || clean(fallback);
  };

  const orgName = getVal('Organizasyon Adı', eventName);
  const slotStr = getVal('Saat / Salon', builtSlot);
  const paxStatusStr = getVal('Kişi Sayısı - Durum', builtPaxStatus);

  const lines = ['from Banquet'];

  if (orgName) lines.push(`Organizasyon Adı: ${orgName}`);
  if (slotStr) lines.push(`Saat / Salon: ${slotStr}`);
  if (paxStatusStr) lines.push(`Kişi Sayısı - Durum: ${paxStatusStr}`);

  if (title === 'Yeni Organizasyon') {
    const giren = getVal('Giren', actor);
    if (giren) lines.push(`Giren: ${giren}`);
  } else if (title === 'Revize' || title === 'Geri alındı') {
    const duzenleyen = getVal('Düzenleyen', actor || getVal('Giren', ''));
    if (duzenleyen) lines.push(`Düzenleyen: ${duzenleyen}`);
  } else if (title === 'İptal Edildi') {
    const iptalEden = getVal('İptal Eden', actor || getVal('Giren', ''));
    if (iptalEden) lines.push(`İptal Eden: ${iptalEden}`);
  } else if (title === 'Silindi') {
    const silen = getVal('Silen', actor || getVal('Giren', ''));
    if (silen) lines.push(`Silen: ${silen}`);
  } else if (actor) {
    lines.push(`Giren: ${actor}`);
  }

  body = lines.join('\n');

  const notifyPromise =
    self.registration.showNotification(
      title || 'Banquet Takvimi',
      {
        body,

        tag:
          d.tag ||
          d.data?.tag ||
          undefined,

        icon: 'icon-192.png',
        badge: 'icon-192.png',

        data: {
          url:
            d.url ||
            d.data?.url ||
            './'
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

  const target =
    new URL(
      (
        event.notification.data &&
        event.notification.data.url
      ) || './',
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
            c.url.startsWith(
              self.registration.scope
            ) &&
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
```[cite: 4]
