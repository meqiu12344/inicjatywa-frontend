import { E2E } from '../support/env';
import { expect, loginViaUi, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Wyłącznie lokalna baza i konta testowe.');
const headers = {
  'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin,
  'Access-Control-Allow-Credentials': 'true',
};

test('Wyszukiwarka zachowuje filtry po 503, rozróżnia problem z miastem i poprawną pustą listę', async ({ page }) => {
  await page.goto('/szukaj?q=Próba');
  const main = page.getByRole('main');
  const reject = page.getByRole('button', { name: 'Odrzuć opcjonalne' });
  if (await reject.isVisible()) await reject.click();
  const requests: string[] = [];
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  await page.route(url => url.pathname === '/api/events/', async route => {
    if (route.request().method() !== 'GET') return route.continue();
    const url = new URL(route.request().url());
    if (url.searchParams.get('ordering') !== '-views_count') return route.continue();
    requests.push(url.search);
    if (requests.length === 1) {
      await wait;
      return route.fulfill({ headers, status: 503, json: {} });
    }
    if (requests.length === 2) {
      return route.fulfill({ headers, status: 400, json: { code: 'radius_center_unavailable' } });
    }
    return route.fulfill({ headers, json: { count: 0, results: [], previous: null, next: null } });
  });

  await main.getByLabel('Sortowanie').selectOption('-views_count');
  const empty = main.getByText(/Nie znaleziono wydarzeń spełniających/);
  const retry = main.getByRole('button', { name: 'Spróbuj ponownie', exact: true });
  await expect(main.getByText('Szukam...')).toBeVisible();
  await expect(empty).toHaveCount(0);
  release();
  await expect(main.getByText('Nie udało się pobrać wyników wyszukiwania.')).toBeVisible();
  await expect(main.getByText(/Znaleziono 0/)).toHaveCount(0);
  await expect(empty).toHaveCount(0);
  await retry.click();
  await expect(main.getByText(/Nie udało się ustalić środka wyszukiwania/)).toBeVisible();
  await expect(main.locator('[data-results-view]')).toHaveCount(0);
  await retry.click();
  await expect(empty).toBeVisible();
  expect(requests).toHaveLength(3);
  expect(new Set(requests).size).toBe(1);
  expect(new URLSearchParams(requests[0]).get('search')).toBe('Próba');
  await expect(main.getByLabel('Sortowanie')).toHaveValue('-views_count');
});

test('Historia profilu pokazuje stan ładowania, błąd 503 i pustą odpowiedź dopiero po ponowieniu', async ({ page, seed }) => {
  await loginViaUi(page, seed.users.user, '/profil');
  const reject = page.getByRole('button', { name: 'Odrzuć opcjonalne' });
  if (await reject.isVisible()) await reject.click();
  const main = page.getByRole('main');
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  let calls = 0;
  await page.route(url => url.pathname === '/api/auth/event-history/', async route => {
    if (route.request().method() !== 'GET') return route.continue();
    if (++calls === 1) {
      await wait;
      return route.fulfill({ headers, status: 503, json: {} });
    }
    return route.fulfill({ headers, json: [] });
  });
  await main.getByRole('button', { name: 'Historia wydarzeń' }).click();
  const empty = main.getByText(/Nie masz jeszcze żadnych wydarzeń w historii/);
  await expect(main.getByText(/Wczytuję historię wydarzeń/)).toBeVisible();
  await expect(empty).toHaveCount(0);
  release();
  await expect(main.getByText('Nie udało się pobrać historii wydarzeń.')).toBeVisible();
  await expect(empty).toHaveCount(0);
  await main.getByRole('button', { name: 'Spróbuj ponownie', exact: true }).click();
  await expect(empty).toBeVisible();
  expect(calls).toBe(2);
});
