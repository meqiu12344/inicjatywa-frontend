import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, expectHealthyPage, test, waitForHydration } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Personalizację strony głównej sprawdzamy tylko w lokalnym środowisku E2E.');

const base = '/api/auth/initiative/';
const local = base + 'local-events/';
const home = base + 'home/';
const headers = {
  'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin,
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type',
};

const scopes = [
  ['all', 'Dowolny termin', 'Spacer po krakowskich kościołach'],
  ['today', 'Dzisiaj', 'Wieczorna modlitwa w ciszy'],
  ['weekend', 'W ten weekend', 'Weekend rodzin w Krakowie'],
  ['free', 'Bezpłatne', 'Koncert z wolnym wstępem'],
  ['new', 'Nowo dodane', 'Nowe warsztaty ikonopisania'],
] as const;
const cityError = 'Nie udało się ustalić położenia. Sprawdź nazwę miejscowości i spróbuj ponownie.';

test.beforeEach(async ({ page }) => {
  await page.route(url => url.hostname.endsWith('tile.openstreetmap.org'), route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
  }));
});

function event(id: number, title: string) {
  return {
    id, title, slug: 'spotkanie-' + id, place: 'Kraków', start: new Date(Date.now() + 86400_000).toISOString(),
    start_time_unknown: false, end: null, image: null, past: false, recurring: false,
    event_type: 'free', ticket_price: null, distance_km: 4.5,
  };
}

function area(page: Page) {
  const section = page.locator('#okolica');
  const button = (name: string) => section.getByRole('button', { name, exact: true });
  const city = section.getByLabel('Miejscowość', { exact: true });
  const radius = section.getByLabel('Promień', { exact: true });
  return { section, city, radius, button, submit: button('Pokaż wydarzenia') };
}

async function guest(page: Page) {
  const requests: { city: string; radius: string; scope: string }[] = [];
  const privateCalls: string[] = [];
  await page.route(url => url.pathname.startsWith(base), async route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const url = new URL(req.url());
    const params = url.searchParams;
    // Mapa Polski w nagłówku ładuje publiczne dane niezależnie od wyboru okolicy.
    if (url.pathname === base + 'map/' && req.method() === 'GET' && !req.headers().authorization &&
        params.get('scope') === 'all' && params.get('page') === '1' && !params.has('city') && !params.has('radius_km')) {
      return route.fulfill({ headers, json: {
        owner_id: null, has_preferences: false, city: '', center: null, events: [], next: null,
      } });
    }
    if (url.pathname !== local || req.method() !== 'GET' || req.headers().authorization) {
      privateCalls.push(req.method() + ' ' + url.pathname);
      return route.fulfill({ status: 403, headers, json: {} });
    }
    const city = params.get('city') || '';
    const radius = params.get('radius_km') || '';
    const scope = params.get('scope') || '';
    requests.push({ city, radius, scope });
    if (city === 'Nieznanowo') return route.fulfill({ status: 400, headers, json: { city: cityError } });
    const index = scopes.findIndex(([key]) => key === scope);
    if (!['Kraków', 'Wieliczka'].includes(city) || !['10', '25', '50', '100'].includes(radius) || index < 0) {
      return route.fulfill({ status: 400, headers, json: { detail: 'Nieprawidłowe parametry zapytania' } });
    }
    const events = city === 'Wieliczka' ? [] : [event(9900 + index, scopes[index][2])];
    return route.fulfill({ headers, json: { city, radius_km: Number(radius), scope, events } });
  });
  await page.goto('/#okolica');
  await expectHealthyPage(page);
  const controls = area(page);
  await expect(controls.section.getByRole('heading', { name: 'W Twojej okolicy' })).toBeVisible();
  await expect(controls.city).toBeVisible();
  return { ...controls, requests, privateCalls };
}

test('Gość zmienia zakres wydarzeń w wybranym promieniu bez wywołań prywatnego API', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const { section, city, radius, submit, button, requests, privateCalls } = await guest(page);
  await expect(radius).toHaveValue('25');
  expect(await radius.locator('option').evaluateAll(options => options.map(o => o.getAttribute('value'))))
    .toEqual(['10', '25', '50', '100']);
  await city.fill('Kraków');
  expect(requests).toEqual([]);
  await submit.click();
  await expect(section).toContainText(scopes[0][2]);
  expect(requests[0]).toEqual({ city: 'Kraków', radius: '25', scope: 'all' });
  for (const [key, label, title] of [...scopes.slice(1), scopes[0]]) {
    if (key === 'free') await button('Dowolny termin').click();
    if (key === 'new') {
      await button('Bezpłatne').click();
      await section.getByRole('combobox', { name: 'Sortuj' }).selectOption('new');
    } else if (key === 'all') {
      await section.getByRole('combobox', { name: 'Sortuj' }).selectOption('soon');
    } else await button(label).click();
    await expect(section).toContainText(title);
    for (const [other, , previous] of scopes) {
      if (other !== key) await expect(section).not.toContainText(previous);
    }
    // Powrót do pierwszej zakładki może wykorzystać wynik zapisany w pamięci.
    expect(requests).toContainEqual({ city: 'Kraków', radius: '25', scope: key });
  }
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole('heading', { name: 'Od obserwowanych organizatorów' })).toHaveCount(0);
  expect(privateCalls).toEqual([]);
});

test('Dopiero zatwierdzona okolica przetrwa przeładowanie, a usunięcie czyści wybór gościa', async ({ page }) => {
  const { section, city, radius, button, submit, requests, privateCalls } = await guest(page);
  await city.fill('Kraków');
  await radius.selectOption('50');
  await page.reload();
  await waitForHydration(city);
  await expect(city).toHaveValue('');
  expect(requests).toEqual([]);

  await city.fill('Kraków');
  await radius.selectOption('50');
  await submit.click();
  await expect(section).toContainText(scopes[0][2]);
  expect(requests[0]).toEqual({ city: 'Kraków', radius: '50', scope: 'all' });
  const before = requests.length;
  await page.reload();
  await expect(section).toContainText(scopes[0][2]);
  expect(requests.slice(before)).toContainEqual({ city: 'Kraków', radius: '50', scope: 'all' });
  await button('Usuń miejscowość').click();
  await expect(city).toHaveValue('');
  await expect(section).not.toContainText(scopes[0][2]);
  const after = requests.length;
  await page.reload();
  await waitForHydration(city);
  await expect(city).toHaveValue('');
  await expect(submit).toBeVisible();
  expect(requests).toHaveLength(after);
  expect(privateCalls).toEqual([]);
});

test('Nieznana miejscowość pokazuje błąd, a pusty wynik nie przywraca poprzednich wydarzeń', async ({ page }) => {
  const { section, city, submit, button, requests, privateCalls } = await guest(page);
  await city.fill('Kraków');
  await submit.click();
  await expect(section).toContainText(scopes[0][2]);
  await button('Zmień miejscowość').click();
  await city.fill('Nieznanowo');
  await submit.click();
  await expect(section).toContainText(cityError);
  await expect(section).not.toContainText(scopes[0][2]);
  expect(requests[requests.length - 1].city).toBe('Nieznanowo');
  if (!await city.isVisible()) await button('Zmień miejscowość').click();
  await city.fill('Wieliczka');
  await submit.click();
  await expect(section).toContainText(/Nie znaleźliśmy|Brak wydarzeń|Nie ma wydarzeń|Nie znaleziono|Na razie nie ma/i);
  await expect(section).not.toContainText(cityError);
  await expect(section).not.toContainText(scopes[0][2]);
  expect(requests[requests.length - 1].city).toBe('Wieliczka');
  expect(privateCalls).toEqual([]);
});

test.describe('Strona główna po zalogowaniu', () => {
  test.use({ storageState: storageStateFor('user') });

  test('Polecane wydarzenia i obserwowani organizatorzy pochodzą z konta użytkownika', async ({ page, seed }) => {
    const legacy = '/media/event_images/event_images/ik-e2e-9912_optimized.webp';
    const cloud = 'https://res.cloudinary.com/example/image/upload/ik-e2e-9911';
    const followed = { ...event(9911, 'Spotkanie obserwowanej wspólnoty'), organizer: seed.organizer.name, image: cloud };
    const recommended = { ...event(9912, 'Rekolekcje według zainteresowań'), image: legacy };
    // Serve fixtures only for the correct origins, including the blurred background.
    await page.route(url => url.href.includes('ik-e2e-99'), route => {
      const url = new URL(route.request().url());
      const src = url.searchParams.get('url') ?? url.href;
      if (src !== E2E.apiURL + legacy && src !== cloud) return route.fulfill({ status: 404 });
      return route.fulfill({ path: 'public/leaflet/marker-icon.png', contentType: 'image/png' });
    });
    await page.route(url => url.pathname === home, route => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (req.method() !== 'GET' || !req.headers().authorization) {
        return route.fulfill({ status: 401, headers, json: {} });
      }
      return route.fulfill({ headers, json: {
        owner_id: seed.users.user.id, city: '', organizer_count: 1, has_preferences: true,
        following: [followed], recommended: [recommended],
      } });
    });
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    const html = await response!.text();
    expect(html).not.toContain(followed.title);
    expect(html).not.toContain(recommended.title);
    await expect(page.getByRole('heading', { name: 'Polecane dla Ciebie', level: 2 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Od obserwowanych organizatorów', level: 2 })).toBeVisible();
    await expect(page.getByText(followed.title, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(recommended.title, { exact: true }).first()).toBeVisible();
    for (const card of [recommended, followed]) {
      const article = page.locator('#okolica article').filter({ hasText: card.title });
      await article.scrollIntoViewIfNeeded();
      const images = article.locator('img');
      await expect(images).toHaveCount(2);
      await expect.poll(() => images.evaluateAll(nodes => nodes.every(
        node => node instanceof HTMLImageElement && node.complete && node.naturalWidth > 0,
      ))).toBe(true);
    }
    await expectHealthyPage(page);
  });
});
