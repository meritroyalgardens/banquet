'use strict';

const CACHE_NAME = 'banquet-v6';
const APP_CACHE_PREFIX = 'banquet-';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith(APP_CACHE_PREFIX) && key !== CACHE_NAME)
          .map(key => caches.delete(key))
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
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request, { cache: 'no-store' });
      if (response && response.status === 200 && response.type !== 'opaque') {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await cache.match(request);
      if (cached) return cached;
      throw error;
    }
  })());
});

function cleanText(value) {
  return String(value ?? '')
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

function firstValue(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return value;
    }
  }
  return '';
}

function formatDate(value) {
  if (!value) return '—';

  const raw = String(value).trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);

  if (match) {
    return `${match[3]}.${match[2]}.${match[1]}`;
  }

  const parsed = new Date(raw);

  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  }

  return cleanText(raw) || '—';
}

function parseBody(body) {
  const result = {};

  String(body || '').split(/\r?\n/).forEach(line => {
    const index = line.indexOf(':');
    if (index < 0) return;

    const key = cleanText(line.slice(0, index))
      .toLocaleLowerCase('tr-TR');

    const value = cleanText(line.slice(index + 1));

    if (key) result[key] = value;
  });

  return result;
}

function getActionLabel(action, fallbackTitle) {
  const labels = {
    yeni: 'Yeni Organizasyon',
    revize: 'Organizasyon Revize Edildi',
    iptal: 'Organizasyon İptal Edildi',
    silindi: 'Organizasyon Silindi',
    geri_alindi: 'Organizasyon Geri Alındı',
    geri_al: 'Organizasyon Geri Alındı',
    restore: 'Organizasyon Geri Alındı',
    deleted: 'Organizasyon Silindi',
    cancelled: 'Organizasyon İptal Edildi',
    updated: 'Organizasyon Revize Edildi',
    created: 'Yeni Organizasyon'
  };

  if (labels[action]) return labels[action];

  const title = cleanText(fallbackTitle);

  if (/yeni organizasyon/i.test(title)) return labels.yeni;
  if (/revize/i.test(title)) return labels.revize;
  if (/iptal/i.test(title)) return labels.iptal;
  if (/silindi|silinen/i.test(title)) return labels.silindi;
  if (/geri al/i.test(title)) return labels.geri_alindi;

  return title || 'Organizasyon Bildirimi';
}

function formatChanges(changes) {
  if (typeof changes === 'string') {
    return cleanText(changes);
  }

  if (!Array.isArray(changes) || !changes.length) {
    return '';
  }

  return changes.map(change => {
    if (typeof change === 'string') {
      return cleanText(change);
    }

    const label = cleanText(firstValue(
      change.l,
      change.label,
      change.field,
      'Alan'
    ));

    const oldValue = cleanText(firstValue(
      change.o,
      change.old,
      change.old_value,
      '—'
    ));

    const newValue = cleanText(firstValue(
      change.n,
      change.new,
      change.new_value,
      '—'
    ));

    return `${label}: ${oldValue} → ${newValue}`;
  }).filter(Boolean).join('\n');
}

function buildNotification(payload) {
  const nested = payload && payload.data && typeof payload.data === 'object'
    ? payload.data
    : {};

  const p = { ...payload, ...nested };

  const originalBody = firstValue(p.body, p.message, '');
  const bodyFields = parseBody(originalBody);

  const snapshot = p.snapshot && typeof p.snapshot === 'object'
    ? p.snapshot
    : {};

  const action = cleanText(firstValue(
    p.action,
    p.event_action,
    p.type,
    ''
  )).toLocaleLowerCase('tr-TR');

  const title = getActionLabel(
    action,
    firstValue(p.title, p.notification_title, '')
  );

  const eventName = cleanText(firstValue(
    p.event_name,
    p.eventName,
    p.name,
    snapshot.name,
    bodyFields['organizasyon adı'],
    bodyFields['organizasyon adi'],
    '—'
  ));

  const date = formatDate(firstValue(
    snapshot.date,
    snapshot.event_date,
    p.event_date,
    p.date,
    bodyFields['tarih'],
    '—'
  ));

  const snapshotStart = firstValue(
    snapshot.start,
    snapshot.start_time,
    p.start,
    p.start_time,
    ''
  );

  const snapshotEnd = firstValue(
    snapshot.end,
    snapshot.end_time,
    p.end,
    p.end_time,
    ''
  );

  const snapshotHall = firstValue(
    snapshot.hall,
    p.hall,
    ''
  );

  let timeHall = '';

  if (snapshotStart || snapshotEnd || snapshotHall) {
    const start = cleanText(snapshotStart).slice(0, 5);
    const end = cleanText(snapshotEnd).slice(0, 5);
    const hall = cleanText(snapshotHall || '—');

    timeHall = `${start || '—'}${end ? `–${end}` : ''} / ${hall}`;
  } else {
    timeHall = cleanText(firstValue(
      bodyFields['saat / salon'],
      '—'
    ));
  }

  const paxDetail = firstValue(
    bodyFields['kişi sayısı - durum'],
    bodyFields['kisi sayisi - durum'],
    ''
  );

  const paxFromDetail = paxDetail
    ? String(paxDetail).split(/\s*[-–—]\s*/)[0]
    : '';

  const pax = cleanText(firstValue(
    snapshot.pax,
    p.pax,
    bodyFields['pax'],
    bodyFields['kişi sayısı'],
    bodyFields['kisi sayisi'],
    paxFromDetail,
    '—'
  ));

  const actor = cleanText(firstValue(
    p.actor_name,
    p.actorName,
    p.actor,
    bodyFields['giren'],
    bodyFields['düzenleyen'],
    bodyFields['duzenleyen'],
    bodyFields['iptal eden'],
    bodyFields['silen'],
    bodyFields['geri alan'],
    '—'
  ));

  const lines = [
    `Organizasyon Adı: ${eventName}`,
    `Tarih: ${date}`,
    `Saat / Salon: ${timeHall || '—'}`,
    `Pax: ${pax}`
  ];

  if (action === 'revize' || /revize/i.test(title)) {
    const changes = formatChanges(firstValue(
      p.changes,
      snapshot.changes,
      bodyFields['değişiklik'],
      bodyFields['degisiklik'],
      []
    ));

    if (changes) {
      lines.push(`Değişiklik: ${changes}`);
    }

    lines.push(`Düzenleyen: ${actor}`);

  } else if (
    action === 'iptal' ||
    action === 'cancelled' ||
    /iptal/i.test(title)
  ) {
    lines.push(`İptal Eden: ${actor}`);

  } else if (
    action === 'silindi' ||
    action === 'deleted' ||
    /silindi/i.test(title)
  ) {
    lines.push(`Silen: ${actor}`);

  } else if (
    action === 'geri_alindi' ||
    action === 'geri_al' ||
    action === 'restore' ||
    /geri al/i.test(title)
  ) {
    lines.push(`Geri Alan: ${actor}`);

  } else {
    lines.push(`Giren: ${actor}`);
  }

  const body = lines.map(cleanText).join('\n');

  const targetUrl = firstValue(
    p.url,
    p.target_url,
    './'
  );

  const tag = firstValue(
    p.tag,
    p.event_id ? `banquet-event-${p.event_id}` : 'banquet-event'
  );

  return {
    title,

    options: {
      body,
      icon: './icon-192.png',
      badge: './icon-192.png',
      tag: String(tag),
      renotify: false,

      data: {
        url: String(targetUrl),
        action,
        eventId: p.event_id || p.eventId || null
      },

      timestamp: Date.now()
    }
  };
}

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let payload = {};

    if (event.data) {
      try {
        payload = event.data.json();
      } catch (_) {
        payload = {
          body: event.data.text()
        };
      }
    }

    const notification = buildNotification(payload || {});

    await self.registration.showNotification(
      notification.title,
      notification.options
    );

    const clientsList = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    });

    for (const client of clientsList) {
      client.postMessage({
        type: 'REVIZE_SYNC'
      });
    }
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();

  event.waitUntil((async () => {
    const target = new URL(
      event.notification.data && event.notification.data.url
        ? event.notification.data.url
        : './',
      self.registration.scope
    ).href;

    const clientsList = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    });

    for (const client of clientsList) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus();

        client.postMessage({
          type: 'REVIZE_SYNC'
        });

        return;
      }
    }

    await self.clients.openWindow(target);
  })());
});
