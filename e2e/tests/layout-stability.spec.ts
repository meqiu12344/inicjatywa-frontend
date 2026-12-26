import type { Page } from '@playwright/test';
import { E2E } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Kontrola początkowego HTML i lokalnych atrap API.');

const headers = {
  'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin,
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type',
};

const event = {
  id: 91234, title: 'Warsztaty pisania ikon', slug: 'warsztaty', lat: 50.06, lng: 19.93,
  start: new Date(Date.now() + 86400000).toISOString(), end: null, city: 'Kraków', place: 'Kraków',
  category: 'Warsztaty', event_type: 'free', image: null, past: false, recurring: false,
  promoted: false, recommended: false, start_time_unknown: false, ticket_price: null,
};

// Measure relative to the main area so the surrounding test banner does not affect the result.
async function layout(page: Page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const top = document.querySelector('main')!.getBoundingClientRect().top;
    const footer = document.querySelector('footer')!.getBoundingClientRect().top;
    return {
      heading: document.querySelector('main h1')!.getBoundingClientRect().top - top,
      footer: footer - top,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
}

async function stable(page: Page, initial: Awaited<ReturnType<typeof layout>>) {
  const final = await layout(page);
  expect(initial.overflow || final.overflow).toBe(false);
  expect(Math.abs(final.heading - initial.heading)).toBeLessThanOrEqual(2);
  expect(Math.abs(final.footer - initial.footer)).toBeLessThanOrEqual(3);
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
  test(`Mapa przy ${viewport.width} px zachowuje filtry i miejsce po opóźnieniu, błędzie i ponowieniu`, async ({ page, browser }) => {
    await page.setViewportSize(viewport);
    const html = await browser.newPage({ viewport, javaScriptEnabled: false });
    await html.goto(E2E.baseURL + '/mapa');
    await expect(html.getByLabel('Miejscowość', { exact: true })).toBeVisible();
    await expect(html.getByRole('group', { name: 'Termin' })).toBeVisible();
    const initial = await layout(html);
    expect(initial.footer).toBeGreaterThan(650);
    await html.close();

    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    let requests = 0;
    await page.route(url => url.hostname.endsWith('tile.openstreetmap.org'), route =>
      route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>' }));
    await page.route(url => url.pathname === '/api/auth/initiative/map/' || url.pathname === '/api/events/globe/', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (++requests === 1) {
        await pending;
        return route.fulfill({ status: 503, headers, json: {} });
      }
      const json = route.request().url().includes('/globe/')
        ? [{ id: event.id, lat: event.lat, lng: event.lng }]
        : { center: null, city: '', events: [event], next: null, owner_id: null, has_preferences: false };
      return route.fulfill({ headers, json });
    });
    await page.route(url => url.pathname === '/api/events/', route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      return route.fulfill({ headers, json: { count: 1, next: null, previous: null, results: [{
        ...event, location_type: 'onsite', location: { city: event.city }, start_date: event.start, categories: [],
      }] } });
    });
    await page.goto('/mapa');
    await expect.poll(() => requests).toBe(1);
    const main = page.getByRole('main');
    await expect(main.getByText('Szukam wydarzeń na mapie…')).toBeVisible();
    await stable(page, initial);
    release();
    const retry = main.getByRole('button', { name: 'Spróbuj ponownie' });
    await expect(retry).toBeVisible();
    await stable(page, initial);
    await expect(main.getByText(/Brak wydarzeń/)).toHaveCount(0);
    const reject = page.getByRole('button', { name: 'Odrzuć opcjonalne' });
    if (await reject.isVisible()) await reject.click();
    await retry.click();
    await expect(main.locator('.leaflet-container')).toBeVisible();
    await expect(main.getByRole('heading', { name: event.title })).toBeVisible();
    await stable(page, initial);
  });

  test(`Strefa prasowa i formularze przy ${viewport.width} px mają gotowy układ przed uruchomieniem JS`, async ({ page, browser }) => {
    await page.setViewportSize(viewport);
    const html = await browser.newPage({ viewport, javaScriptEnabled: false });
    for (const [path, title] of [
      ['/dla-mediow', 'IK Media Hub'],
      ['/dla-mediow/rejestracja', 'Utwórz konto'],
      ['/dla-mediow/logowanie', 'Zaloguj się'],
    ]) {
      await html.goto(E2E.baseURL + path);
      await expect(html.getByRole('heading', { level: 1, name: title })).toBeVisible();
      if (path === '/dla-mediow') await expect(html.getByRole('heading', { name: 'Dostęp dla mediów' })).toBeVisible();
      else await expect(html.locator('main input[name="email"]')).toBeDisabled();
      const initial = await layout(html);
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      if (path !== '/dla-mediow') await expect(page.locator('main input[name="email"]')).toBeEnabled();
      await stable(page, initial);
    }
    await html.close();
  });
}
