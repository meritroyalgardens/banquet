const CACHE_NAME = 'banquet-v5';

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
    ''
  );

  const actor = clean(
    d.actor_name ||
    d.data?.actor_name ||
    d.data?.actorName ||
    ''
  );

  const changes = Array.isArray(d.changes)
    ? d.changes
    : (
      Array.isArray(d.data?.changes)
        ? d.data.changes
        : []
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

  // Eski sunucu payload'larında başlık
  // "Yeni Organizasyon: ..." veya
  // "Yeni Rezervasyon: ..." gelebilir.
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

  // Sunucu action alanlarını gönderiyorsa,
  // eksik/generic body'yi burada tamamla.
  const normalizedAction =
    action
      .toLowerCase()
      .replace(/ı/g, 'i');

  const hasUsefulBody =
    /Organizasyon Adı\s*:/i.test(body) ||
    /Değişiklik\s*:/i.test(body) ||
    /İşlem\s*:/i.test(body);

  if (!hasUsefulBody && normalizedAction) {

    const lines = [];

    if (
      normalizedAction === 'yeni' ||
      normalizedAction === 'yeni_rezervasyon'
    ) {

      title = 'Yeni Organizasyon';

      lines.push(
        'İşlem: Yeni rezervasyon oluşturuldu'
      );

      lines.push(
        `Organizasyon Adı: ${eventName || '—'}`
      );

      lines.push(
        `Tarih: ${clean(snapshot.date || '—')}`
      );

      lines.push(
        `Saat / Salon: ${clean(snapshot.start || '—')}–${clean(snapshot.end || '—')} / ${clean(snapshot.hall || '—')}`
      );

      lines.push(
        `Kişi Sayısı - Durum: ${clean(snapshot.pax ?? '—')} - ${clean(snapshot.status || '—')}`
      );

      lines.push(
        `Giren: ${actor || '—'}`
      );

    } else if (
      normalizedAction === 'revize' ||
      normalizedAction === 'revized'
    ) {

      title = 'Revize';

      lines.push(
        'İşlem: Organizasyon revize edildi'
      );

      lines.push(
        `Organizasyon Adı: ${eventName || '—'}`
      );

      lines.push(
        `Tarih: ${clean(snapshot.date || '—')}`
      );

      lines.push(
        `Saat / Salon: ${clean(snapshot.start || '—')}–${clean(snapshot.end || '—')} / ${clean(snapshot.hall || '—')}`
      );

      lines.push(
        `Değişiklik: ${
          changes.length
            ? changes
                .map(
                  c =>
                    `${clean(c.l)}: ${clean(c.o || '—')} → ${clean(c.n || '—')}`
                )
                .join('\n')
            : '—'
        }`
      );

      lines.push(
        `Düzenleyen: ${actor || '—'}`
      );

    } else if (
      normalizedAction === 'silindi' ||
      normalizedAction === 'silme'
    ) {

      title = 'Silindi';

      lines.push(
        'İşlem: Organizasyon silindi'
      );

      lines.push(
        `Organizasyon Adı: ${eventName || '—'}`
      );

      lines.push(
        `Tarih: ${clean(snapshot.date || '—')}`
      );

      lines.push(
        `Saat / Salon: ${clean(snapshot.start || '—')}–${clean(snapshot.end || '—')} / ${clean(snapshot.hall || '—')}`
      );

      lines.push(
        `Silen: ${actor || '—'}`
      );

    } else if (
      normalizedAction === 'iptal' ||
      normalizedAction === 'cancelled'
    ) {

      title = 'İptal Edildi';

      lines.push(
        'İşlem: Organizasyon iptal edildi'
      );

      lines.push(
        `Organizasyon Adı: ${eventName || '—'}`
      );

      lines.push(
        `Tarih: ${clean(snapshot.date || '—')}`
      );

      lines.push(
        `Saat / Salon: ${clean(snapshot.start || '—')}–${clean(snapshot.end || '—')} / ${clean(snapshot.hall || '—')}`
      );

      lines.push(
        `İptal Eden: ${actor || '—'}`
      );
    }

    if (lines.length) {
      body = lines.join('\n');
    }
  }

  // Sunucu body'si varsa bile
  // başlık/alan sırasını normalize et.
  const lines = body
    .split(/\r?\n/)
    .map(clean)
    .filter(Boolean);

  const take = label =>
    lines.find(
      x =>
        new RegExp(
          `^${label}\\s*:`,
          'i'
        ).test(x)
    );

  const used = new Set();
  const ordered = [];

  const add = label => {
    const v = take(label);

    if (
      v &&
      !used.has(v)
    ) {
      used.add(v);
      ordered.push(v);
    }
  };

  if (/^Yeni Organizasyon$/i.test(title)) {

    [
      'İşlem',
      'Organizasyon Adı',
      'Tarih',
      'Saat / Salon',
      'Kişi Sayısı - Durum',
      'Giren'
    ].forEach(add);

  } else if (/^Revize$/i.test(title)) {

    [
      'İşlem',
      'Organizasyon Adı',
      'Tarih',
      'Saat / Salon',
      'Değişiklik',
      'Düzenleyen'
    ].forEach(add);

  } else if (/^İptal Edildi$/i.test(title)) {

    [
      'İşlem',
      'Organizasyon Adı',
      'Tarih',
      'Saat / Salon',
      'İptal Eden'
    ].forEach(add);

  } else if (/^Silindi$/i.test(title)) {

    [
      'İşlem',
      'Organizasyon Adı',
      'Tarih',
      'Saat / Salon',
      'Silen'
    ].forEach(add);

  } else if (/^Geri alındı$/i.test(title)) {

    [
      'İşlem',
      'Organizasyon Adı',
      'Tarih',
      'Saat / Salon',
      'Düzenleyen'
    ].forEach(add);
  }

  if (ordered.length) {
    body = ordered.join('\n');
  }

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
