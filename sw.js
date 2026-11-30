const CACHE_NAME = 'banquet-v4';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(k => k !== CACHE_NAME)
            .map(k => caches.delete(k))
        )
      )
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

          caches
            .open(CACHE_NAME)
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
    d = event.data
      ? event.data.json()
      : {};
  } catch (_) {
    d = {
      title: 'Banquet Takvimi',
      body: event.data ? event.data.text() : ''
    };
  }

  /* ---------------------------------------------
     EMOJİ TEMİZLEME
  --------------------------------------------- */

  const clean = v =>
    String(v ?? '')
      .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/^\s+|\s+$/g, '')
      .trim();

  let title = clean(d.title || 'Banquet Takvimi');
  let body = clean(d.body || '');

  /* ---------------------------------------------
     ESKİ "Yeni Organizasyon: ..." FORMATINI DÜZELT
  --------------------------------------------- */

  if (/^Yeni Organizasyon\s*:/i.test(title)) {

    const name = clean(
      title.replace(
        /^Yeni Organizasyon\s*:\s*/i,
        ''
      )
    );

    title = 'Yeni Organizasyon';

    if (
      name &&
      !/^Organizasyon Adı\s*:/im.test(body)
    ) {
      body =
        `Organizasyon Adı: ${name}\n` +
        body;
    }
  }

  /* ---------------------------------------------
     BİLDİRİM SATIRLARINI SABİT SIRAYA KOY
  --------------------------------------------- */

  const lines = body
    .split(/\r?\n/)
    .map(clean)
    .filter(Boolean);

  const take = label => {
    return lines.find(x =>
      new RegExp(
        `^${label}\\s*:`,
        'i'
      ).test(x)
    );
  };

  const used = new Set();
  const ordered = [];

  const add = label => {

    const value = take(label);

    if (
      value &&
      !used.has(value)
    ) {
      used.add(value);
      ordered.push(value);
    }
  };

  /* ---------------------------------------------
     YENİ ORGANİZASYON
  --------------------------------------------- */

  if (/^Yeni Organizasyon$/i.test(title)) {

    [
      'Organizasyon Adı',
      'Tarih',
      'Saat / Salon',
      'Kişi Sayısı - Durum',
      'Giren'
    ].forEach(add);
  }

  /* ---------------------------------------------
     REVİZE
  --------------------------------------------- */

  else if (/^Revize$/i.test(title)) {

    [
      'Organizasyon Adı',
      'Tarih',
      'Saat / Salon',
      'Değişiklik',
      'Düzenleyen'
    ].forEach(add);
  }

  /* ---------------------------------------------
     İPTAL
  --------------------------------------------- */

  else if (/^İptal Edildi$/i.test(title)) {

    [
      'Organizasyon Adı',
      'Tarih',
      'Saat / Salon',
      'İptal Eden'
    ].forEach(add);
  }

  /* ---------------------------------------------
     SİLİNDİ
  --------------------------------------------- */

  else if (/^Silindi$/i.test(title)) {

    [
      'Organizasyon Adı',
      'Tarih',
      'Saat / Salon',
      'Silen'
    ].forEach(add);
  }

  /* ---------------------------------------------
     GERİ ALINDI
  --------------------------------------------- */

  else if (/^Geri alındı$/i.test(title)) {

    [
      'Organizasyon Adı',
      'Tarih',
      'Saat / Salon',
      'Düzenleyen'
    ].forEach(add);
  }

  /* ---------------------------------------------
     SON BİLDİRİM METNİ
  --------------------------------------------- */

  if (ordered.length) {
    body = ordered.join('\n');
  }

  /* ---------------------------------------------
     BİLDİRİMİ GÖSTER
  --------------------------------------------- */

  const notifyPromise =
    self.registration.showNotification(
      title || 'Banquet Takvimi',
      {
        body,
        tag: d.tag || undefined,

        icon: 'icon-192.png',
        badge: 'icon-192.png',

        data: {
          url: d.url || './'
        }
      }
    );

  /* ---------------------------------------------
     UYGULAMA AÇIKSA VERİYİ YENİLE
  --------------------------------------------- */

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

/* ---------------------------------------------
   BİLDİRİME TIKLANINCA UYGULAMAYI AÇ
--------------------------------------------- */

self.addEventListener(
  'notificationclick',
  event => {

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

          return self.clients.openWindow(
            target
          );
        })

    );
  }
);
