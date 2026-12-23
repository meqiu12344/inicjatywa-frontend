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

const publicResponse = response => response?.status === 200 && !response.redirected && response.type === 'basic';
const mime = response => response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();

async function usableAsset(response, path, inspectScript = false) {
  if (!publicResponse(response)) return false;
  const type = mime(response);
  if (path.endsWith('.css')) return type === 'text/css';
  if (!path.endsWith('.js')) return type !== 'text/html';
  if (!/^(?:text|application)\/(?:x-)?(?:java|ecma)script$/.test(type)) return false;
  if (!inspectScript) return true;
  // Niektóre odpowiedzi zastępcze mają status 200 i typ nadany na podstawie rozszerzenia.
  const body = (await response.clone().text()).trimStart();
  return body.length > 0 && !body.startsWith('<');
}

async function fresh(cache, request, requireStorage = false) {
  const response = await fetch(request);
  if (await usableAsset(response, new URL(request.url).pathname, requireStorage)) {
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
    // Nie zastępuj ostatniej działającej wersji HTML przed zapisaniem wszystkich
    // jej zależności. W trakcie publikacji część nowych plików może być niedostępna.
    const pages = await Promise.all([...new Set([page.pathname, '/bilety/skaner'])].map(async path => {
      const request = new Request(new URL(path, page), { credentials: 'omit', redirect: 'manual', cache: 'no-store' });
      const response = await fetch(request);
      if (!publicResponse(response) || mime(response) !== 'text/html') throw new Error('Brak strony skanera.');
      const html = await response.clone().text();
      let hasScript = false;
      for (const match of html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)=["']([^"']+)["']/gi)) {
        const url = new URL(match[1].replace(/&amp;/g, '&'), page);
        if (url.origin !== page.origin || !asset(url.pathname)) continue;
        if (url.pathname.endsWith('.js') && /^<script\b/i.test(match[0])) hasScript = true;
        urls.add(url.pathname + url.search);
      }
      if (!hasScript) throw new Error('Brak skryptów skanera.');
      return { request, response };
    }));
    for (const value of event.data.resources || []) {
      const url = new URL(value, page);
      if (url.origin === page.origin && asset(url.pathname)) urls.add(url.pathname + url.search);
    }
    const resources = await Promise.allSettled([...urls].map(async url => {
      const target = new URL(url, page);
      if (!await usableAsset(await cache.match(url), target.pathname, true)) {
        await fresh(cache, new Request(target, { credentials: 'omit', redirect: 'manual', cache: 'no-store' }), true);
      }
    }));
    if (resources.some(r => r.status === 'rejected')) return false;
    await Promise.all(pages.map(({ request, response }) => cache.put(request, response)));
    return true;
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
      const cached = await cache.match(request);
      return await usableAsset(cached, url.pathname) ? cached : fresh(cache, request);
    } catch {
      return fetch(request);
    }
  })());
});
