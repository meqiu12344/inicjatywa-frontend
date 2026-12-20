// Separate registration for reminders. Never intercept page or scanner requests.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));

self.addEventListener('push', event => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    // A user-visible push always needs a notification, even with no usable payload.
  }
  const text = (value, fallback) => typeof value === 'string' && value.trim() ? value : fallback;
  event.waitUntil(self.registration.showNotification(text(payload?.title, 'Inicjatywa Katolicka'), {
    body: text(payload?.body, 'Masz przypomnienie o obserwowanym wydarzeniu.'),
    tag: text(payload?.tag, 'initiative-reminder'),
    icon: '/images/favicon.ico',
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL('/moja-inicjatywa', self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const dashboard = windows.find(client => client.url === target);
    if (dashboard) return dashboard.focus();
    return self.clients.openWindow(target);
  })());
});
