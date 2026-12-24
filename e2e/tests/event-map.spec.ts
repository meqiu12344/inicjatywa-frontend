import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Mapę z przykładowymi danymi sprawdzamy tylko w lokalnym środowisku E2E.');

const headers = {
  'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin,
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type',
};
const krakow = {
  id: 9201, slug: 'warsztaty', title: 'Warsztaty pisania ikon', city: 'Kraków', place: 'Kraków, Rynek Główny',
  lat: 50.061, lng: 19.937, start: new Date(Date.now() + 86400_000).toISOString(),
  start_time_unknown: false, end: null, image: null, past: false, recurring: false,
  category: 'Warsztaty', event_type: 'paid', ticket_price: '20.00', promoted: false, recommended: false,
};
const gdansk = {
  ...krakow, id: 9202, slug: 'koncert', title: 'Koncert organowy', city: 'Gdańsk', place: 'Gdańsk, Oliwa',
  lat: 54.41, lng: 18.558, category: 'Koncert', event_type: 'free', ticket_price: null, promoted: true,
};

async function openMap(page: Page) {
  const requests: URLSearchParams[] = [];
  await page.route(url => url.hostname.endsWith('tile.openstreetmap.org'), route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
  }));
  await page.route(url => url.pathname === '/api/auth/initiative/map/', route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (req.method() !== 'GET' || req.headers().authorization) {
      return route.fulfill({ status: 403, headers, json: {} });
    }
    const params = new URL(req.url()).searchParams;
    requests.push(params);
    const scope = params.get('scope') || 'all';
    const first = scope === 'all' && Number(params.get('page') ?? 1) === 1;
    return route.fulfill({ headers, json: {
      owner_id: null, has_preferences: false, city: '', center: null,
      events: first ? [krakow] : [gdansk], next: first ? 2 : null,
    } });
  });
  await page.goto('/mapa');
  await expectHealthyPage(page);
  const main = page.getByRole('main');
  const button = (name: string) => main.getByRole('button', { name, exact: true });
  const map = main.locator('.leaflet-container');
  await expect(map).toBeVisible();
  await expect(map.getByTitle(gdansk.title, { exact: true })).toBeVisible();
  return { main, map, button, requests };
}

test('Mapa pobiera kolejną stronę, a kliknięcie pinezki i strzałki zmienia wydarzenie oraz cel trasy', async ({ page }) => {
  const { main, map, button, requests } = await openMap(page);
  expect(requests.some(params => params.get('page') === '2')).toBe(true);
  expect(requests.every(params => !params.has('city'))).toBe(true);
  await map.getByTitle(gdansk.title, { exact: true }).click();
  const details = main.getByRole('link', { name: 'Zobacz wydarzenie' });
  const route = main.getByRole('link', { name: 'Wyznacz trasę' });
  for (const event of [gdansk, krakow]) {
    if (event === krakow) await button('Następne wydarzenie').click();
    await expect(main.getByRole('heading', { name: event.title })).toBeVisible();
    await expect(details).toHaveAttribute('href', '/wydarzenia/' + event.slug + '-' + event.id);
    const destination = new URL(await route.getAttribute('href') || '').searchParams.get('destination');
    expect(destination).toBe(event.lat + ',' + event.lng);
  }
});

test('Na telefonie lista zachowuje filtr mapy, a lokalizacja jest używana dopiero po kliknięciu', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', { value: {
      getCurrentPosition(success: PositionCallback) {
        document.documentElement.dataset.gps = 'used';
        success({ coords: { latitude: 50.06234, longitude: 19.93456 } } as GeolocationPosition);
      },
    } });
  });
  const { main, map, button, requests } = await openMap(page);
  await expect(map.getByTitle(krakow.title, { exact: true })).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-gps', 'used');
  await button('Moja lokalizacja').click();
  await expect(page.locator('html')).toHaveAttribute('data-gps', 'used');
  await expect(map.getByTitle(gdansk.title, { exact: true })).toHaveCount(0);
  await expect(map.getByTitle(krakow.title, { exact: true })).toBeVisible();
  expect(requests.every(params => !/50\.06234|19\.93456/.test(params.toString()))).toBe(true);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await button('Lista').click();
  await expect(main.getByRole('heading', { name: krakow.title })).toBeVisible();
  await expect(main.getByRole('heading', { name: gdansk.title })).toHaveCount(0);
});

test('Weekend, bezpłatny wstęp i kolejność pozostają po zmianie widoku', async ({ page }) => {
  const { main, button, requests } = await openMap(page);
  await button('W ten weekend').click();
  await button('Bezpłatne').click();
  await main.getByRole('combobox', { name: 'Sortuj' }).selectOption('new');
  await button('Lista').click();
  await expect(button('W ten weekend')).toHaveAttribute('aria-pressed', 'true');
  await expect(button('Bezpłatne')).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('combobox', { name: 'Sortuj' })).toHaveValue('new');
  await expect(main.getByRole('heading', { name: gdansk.title })).toBeVisible();
  expect(requests.some(p => p.get('scope') === 'weekend')).toBe(true);
  expect(requests.some(p => p.get('scope') === 'new')).toBe(true);
});

test('Po zmianie filtra na mapie i liście nie ma poprzednich wyników', async ({ page }) => {
  const { main, map, button, requests } = await openMap(page);
  await button('Bezpłatne').click();
  await expect.poll(() => requests.some(params => params.get('scope') === 'free')).toBe(true);
  await expect(map.getByTitle(krakow.title, { exact: true })).toHaveCount(0);
  await expect(map.getByTitle(gdansk.title, { exact: true })).toBeVisible();
  await button('Lista').click();
  await expect(main.getByRole('heading', { name: gdansk.title })).toBeVisible();
  await expect(main.getByRole('heading', { name: krakow.title })).toHaveCount(0);
});

test('Mapa na stronie głównej zachowuje okolicę i obsługuje wspólny adres', async ({ page }) => {
  const calls: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem('ik.home.guest.city', 'Kraków');
    localStorage.setItem('ik.home.radius.guest', '10');
  });
  await page.route(url => url.hostname.endsWith('tile.openstreetmap.org'), route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
  }));
  await page.route(url => url.pathname.startsWith('/api/auth/initiative/'), route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const url = new URL(req.url());
    const params = url.searchParams;
    // Oddzielamy mapę Polski w nagłówku od mapy okolicy i jej filtrów.
    if (url.pathname === '/api/auth/initiative/map/' && req.method() === 'GET' && !req.headers().authorization &&
        params.get('scope') === 'all' && params.get('page') === '1' && !params.has('city') && !params.has('radius_km')) {
      return route.fulfill({ headers, json: {
        owner_id: null, has_preferences: false, city: '', center: null, events: [gdansk], next: null,
      } });
    }
    if (params.get('city') !== 'Kraków' || params.get('radius_km') !== '10') {
      return route.fulfill({ status: 400, headers, json: {} });
    }
    const local = url.pathname.endsWith('/local-events/');
    calls.push((local ? 'list-' : 'map-') + params.get('scope'));
    return route.fulfill({ headers, json: {
      owner_id: null, has_preferences: false, city: 'Kraków', center: { lat: 50.06, lng: 19.93 },
      events: local ? [krakow] : [krakow, { ...krakow, id: 9203, title: 'Malowanie ikon' }], next: null,
    } });
  });
  await page.goto('/#okolica');
  const area = page.locator('#okolica');
  const button = (name: string) => area.getByRole('button', { name, exact: true });
  await expect(area.getByText(krakow.title)).toBeVisible();
  expect(calls.every(call => call === 'list-all')).toBe(true);
  await button('W ten weekend').click();
  await expect.poll(() => calls).toContain('list-weekend');
  await button('Mapa').click();
  const cluster = area.locator('.leaflet-marker-icon');
  await expect(cluster).toHaveText('2');
  await expect.poll(() => cluster.evaluate(node => getComputedStyle(node).display)).toBe('grid');
  expect(calls).toContain('map-weekend');
  await cluster.click();
  await expect(area.getByText('W tym miejscu 1 z 2')).toBeVisible();
  await button('Następne wydarzenie').click();
  await expect(area.getByRole('heading', { name: 'Malowanie ikon' })).toBeVisible();
  await button('Lista').click();
  await expect(button('W ten weekend')).toHaveAttribute('aria-pressed', 'true');
  await expect(area.locator('.leaflet-container')).toHaveCount(0);
});

test.describe('Mapa użytkownika', () => {
  test.use({ storageState: storageStateFor('user') });
  test('Dopasowania i obserwowane korzystają z właściwego konta i łączą się z kategorią', async ({ page, seed }) => {
    await page.route(url => url.hostname.endsWith('tile.openstreetmap.org'), route => route.abort());
    await page.route(url => /^\/api\/auth\/initiative\/(map|state)\/$/.test(url.pathname), route => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (!req.headers().authorization) return route.fulfill({ status: 401, headers, json: {} });
      const json = new URL(req.url()).pathname.endsWith('/state/')
        ? { event_ids: [gdansk.id], organizers: [], unread: 0 }
        : { owner_id: seed.users.user.id, has_preferences: true, city: '', center: null,
          events: [{ ...krakow, recommended: true }, gdansk], next: null };
      return route.fulfill({ headers, json });
    });
    await page.goto('/mapa');
    const main = page.getByRole('main');
    const button = (name: string) => main.getByRole('button', { name, exact: true });
    await button('Dla Ciebie').click();
    await expect(main.getByRole('heading', { name: krakow.title })).toBeVisible();
    await button('Obserwowane').click();
    await expect(main.getByText(/Brak wydarzeń/)).toBeVisible();
    await button('Dla Ciebie').click();
    await expect(main.getByRole('heading', { name: gdansk.title })).toBeVisible();
    await expect(main.locator('[data-watch-kind="event"]')).toHaveAttribute('aria-pressed', 'true');
    await main.getByLabel('Kategoria').selectOption({ label: krakow.category });
    await expect(main.getByText(/Brak wydarzeń/)).toBeVisible();
    await button('Wyczyść filtry').click();
    await expect(main.locator('.leaflet-marker-icon')).toHaveCount(2);
  });
});
