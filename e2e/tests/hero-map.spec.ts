import { E2E } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Mapę z przykładowymi danymi sprawdzamy tylko w lokalnym środowisku E2E.');

const headers = {
  'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin,
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type',
};
const workshop = {
  id: 9301, slug: 'warsztaty-ikon', title: 'Warsztaty pisania ikon', city: 'Warszawa', place: 'Warszawa, Stare Miasto',
  lat: 52.25, lng: 21.013, start: new Date(Date.now() + 86400_000).toISOString(),
  start_time_unknown: false, end: null, image: null, past: false, recurring: false,
  category: 'Warsztaty', event_type: 'free', ticket_price: null, promoted: false, recommended: false,
};
const concert = {
  ...workshop, id: 9302, slug: 'koncert', title: 'Koncert organowy', category: 'Koncert', promoted: true,
};
const nearby = {
  ...workshop, id: 9303, slug: 'spotkanie', title: 'Spotkanie rodzin', place: 'Warszawa, Centrum', lat: 52.23,
};

test('Mapa w nagłówku łączy strony wyników, rozdziela pinezki i pokazuje wszystkie wydarzenia pod wspólnym adresem', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const requests: URLSearchParams[] = [];
  await page.route(url => url.hostname.endsWith('tile.openstreetmap.org'), route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
  }));
  await page.route(url => url.pathname === '/api/auth/initiative/map/', route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const params = new URL(req.url()).searchParams;
    requests.push(params);
    const first = params.get('page') === '1';
    return route.fulfill({ headers, json: {
      owner_id: null, has_preferences: false, city: '', center: null,
      events: first ? [workshop, nearby] : [nearby, concert], next: first ? 2 : null,
    } });
  });
  await page.goto('/');
  await expectHealthyPage(page);
  const map = page.getByRole('region', { name: 'Mapa wydarzeń w Polsce' });
  const group = map.getByTitle('Liczba wydarzeń: 3', { exact: true });
  await expect(group).toBeVisible();
  expect(requests.map(params => params.get('page'))).toEqual(expect.arrayContaining(['1', '2']));
  expect(requests.every(params => params.get('scope') === 'all' && !params.has('city') && !params.has('radius_km'))).toBe(true);
  await expect(group).toHaveAttribute('aria-label', /promowane/i);
  await group.click();
  await expect(map.getByTitle(nearby.title, { exact: true })).toBeVisible();
  const shared = map.getByTitle('Liczba wydarzeń: 2', { exact: true });
  await expect(shared).toHaveAttribute('aria-label', /promowane/i);
  await shared.click();
  await expect(map.getByText('★ Promowane')).toBeVisible();
  for (const event of [workshop, concert]) {
    await expect(map.locator(`a[href="/wydarzenia/${event.slug}-${event.id}"]`)).toBeVisible();
  }

  const fullMap = page.getByRole('link', { name: 'Otwórz pełną mapę' });
  await expect(fullMap).toHaveAttribute('href', '/mapa');
  await fullMap.click({ trial: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await fullMap.scrollIntoViewIfNeeded();
  await expect(fullMap).toBeInViewport({ ratio: 1 });
  await group.click();
  await shared.click();
  await expect(map.getByText('★ Promowane')).toBeInViewport();
  await fullMap.click();
  await expect(page).toHaveURL(/\/mapa$/);
  await expect(page.getByRole('region', { name: 'Interaktywna mapa wydarzeń' })
    .getByTitle('Liczba wydarzeń: 2', { exact: true })).toBeVisible();
});
