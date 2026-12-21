/* Skaner przechowuje tylko publiczny ekran bramki i jego statyczne zasoby.
 * Dane wejść, zamówienia, panel i połączenia API nigdy nie trafiają do tego cache. */
const CACHE = 'gate-scanner-v5';
const scanner = path => /^\/bilety\/skaner(?:\/[1-9]\d*)?\/?$/.test(path);
const asset = path => path.startsWith('/_next/static/') && /\.(js|css|woff2?)$/.test(path);

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('gate-scanner-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function fresh(cache, request) {
  const response = await fetch(request);
  if (response.status === 200 && !response.redirected && response.type === 'basic') {
    await cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

// Przy pierwszej instalacji zasoby widoku pobrano jeszcze przed aktywacją skanera.
self.addEventListener('message', event => {
  if (event.data?.type !== 'gate-ready' || !event.source?.url) return;
  const page = new URL(event.source.url);
  if (page.origin !== self.location.origin || !scanner(page.pathname)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const urls = new Set();
    // Po instalacji z widoku konkretnego wydarzenia przeglądarka nie pobrała
    // jeszcze skryptów strony wyboru otwieranej przez skrót w trybie samolotowym.
    await Promise.allSettled([...new Set([page.pathname, '/bilety/skaner'])].map(async path => {
      const request = new Request(new URL(path, page), { credentials: 'omit' });
      const response = await fresh(cache, request);
      if (!response.ok || response.redirected) return;
      const html = await response.text();
      for (const match of html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)=["']([^"']+)["']/gi)) {
        const url = new URL(match[1].replace(/&amp;/g, '&'), page);
        if (url.origin === page.origin && asset(url.pathname)) urls.add(url.pathname + url.search);
      }
    }));
    for (const value of event.data.resources || []) {
      const url = new URL(value, page);
      if (url.origin === page.origin && asset(url.pathname)) urls.add(url.pathname + url.search);
    }
    await Promise.allSettled([...urls].map(async url => {
      if (!await cache.match(url)) {
        await fresh(cache, new Request(new URL(url, page), {credentials: 'omit'}));
      }
    }));
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const navigation = request.mode === 'navigate' && scanner(url.pathname) && !url.search;
  if (!navigation && !asset(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (!navigation) return (await cache.match(request)) || fresh(cache, request);
    // Formularz GET bez nazwanych pól dodaje pusty „?”. Cache API rozróżnia
    // ten adres i zwykły link do tej samej bramki. Parametry odrzucamy powyżej.
    const gateUrl = new URL(url.pathname, url.origin).href;
    // Przy każdym połączeniu pobierz aktualną wersję ekranu.
    try {
      const response = await fresh(cache, new Request(gateUrl, {credentials: 'omit'}));
      if (response.status < 500) return response;
      return (await cache.match(gateUrl)) || response;
    } catch {
      return (await cache.match(gateUrl)) || (await cache.match('/bilety/skaner')) || Response.error();
    }
  })());
});
