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

async function fresh(cache, request, requireStorage = false) {
  const response = await fetch(request);
  if (response.status === 200 && !response.redirected && response.type === 'basic') {
    const saved = cache.put(request, response.clone());
    if (requireStorage) await saved;
    else await saved.catch(() => undefined);
  } else if (requireStorage) {
    throw new Error('Zasób skanera jest niedostępny.');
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
    const pages = await Promise.allSettled([...new Set([page.pathname, '/bilety/skaner'])].map(async path => {
      const request = new Request(new URL(path, page), { credentials: 'omit', redirect: 'manual' });
      const response = await fresh(cache, request, true);
      const html = await response.text();
      let hasScript = false;
      for (const match of html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)=["']([^"']+)["']/gi)) {
        const url = new URL(match[1].replace(/&amp;/g, '&'), page);
        if (url.origin !== page.origin || !asset(url.pathname)) continue;
        if (url.pathname.endsWith('.js')) hasScript = true;
        urls.add(url.pathname + url.search);
      }
      return hasScript;
    }));
    for (const value of event.data.resources || []) {
      const url = new URL(value, page);
      if (url.origin === page.origin && asset(url.pathname)) urls.add(url.pathname + url.search);
    }
    const resources = await Promise.allSettled([...urls].map(async url => {
      if (!await cache.match(url)) {
        await fresh(cache, new Request(new URL(url, page), { credentials: 'omit', redirect: 'manual' }), true);
      }
    }));
    return pages.every(p => p.status === 'fulfilled' && p.value) &&
      resources.every(r => r.status === 'fulfilled');
  })().catch(() => false).then(ready => event.ports?.[0]?.postMessage({ ready })));
});

async function openScanner(request, url) {
  let response;
  try {
    // Oryginalna nawigacja zachowuje sesję i przekierowanie do logowania Cloudflare.
    // Do cache ekranu trafiają wyłącznie anonimowe odpowiedzi z gate-ready.
    response = await fetch(request);
    if (response.status < 500) return response;
  } catch {
    // Bez sieci spróbuj otworzyć przygotowaną wcześniej bramkę.
  }
  try {
    const cache = await caches.open(CACHE);
    // Formularz GET bez nazwanych pól dodaje pusty „?”. Cache rozróżnia te adresy.
    const cached = await cache.match(new URL(url.pathname, url.origin).href);
    if (cached) return cached;
    if (!response) {
      const picker = await cache.match('/bilety/skaner');
      if (picker) return picker;
    }
  } catch {
    // Przeglądarka może ograniczyć dostęp do pamięci offline.
  }
  return response || new Response(
    '<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Skaner biletów</title><h1>Nie udało się otworzyć skanera</h1>' +
    '<p>Sprawdź połączenie z internetem i otwórz skaner ponownie. Zapisane skany pozostają na urządzeniu.</p>' +
    '<a href="' + url.pathname + '">Spróbuj ponownie</a></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && scanner(url.pathname) && !url.search) {
    event.respondWith(openScanner(request, url));
    return;
  }
  if (!asset(url.pathname)) return;
  event.respondWith((async () => {
    try {
      const cache = await caches.open(CACHE);
      return (await cache.match(request)) || fresh(cache, request);
    } catch {
      return fetch(request);
    }
  })());
});
