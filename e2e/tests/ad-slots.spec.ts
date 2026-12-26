import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Tylko lokalny panel i przykładowe reklamy.');
test.use({ storageState: storageStateFor('admin') });

const routePath = (url: URL) => url.pathname === '/api/advertisements/admin/';
const headers = {
  'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin,
  'Access-Control-Allow-Credentials': 'true',
};
const rows = Array.from({ length: 13 }, (_, index) => ({
  id: index + 1, title: 'Reklama ' + (index + 1), status: 'active', ad_slot: index === 12 ? 'ad-banner-2' : null,
}));
const first = { results: rows.slice(0, 12), count: 13, next: E2E.apiURL + '/api/advertisements/admin/?page=2' };
const last = { results: rows.slice(12), count: 13, next: null };

test('trzynasta reklama zajmuje drugie miejsce i jest widoczna w bibliotece', async ({ page }) => {
  const reads: number[] = [];
  await page.route(routePath, route => {
    if (route.request().method() !== 'GET') return route.continue();
    const number = Number(new URL(route.request().url()).searchParams.get('page') || 1);
    reads.push(number);
    return route.fulfill({ headers, json: number === 1 ? first : last });
  });
  await page.goto('/admin/reklamy');
  const main = page.getByRole('main');
  await expect(main.getByRole('combobox', { name: /Baner #2/ })).toHaveValue('13');
  await expect(main.getByText('1 / 3', { exact: true })).toBeVisible();
  await expect(main.getByText('Puste', { exact: true })).toHaveCount(2);
  await expect(main.getByText('Przypisana', { exact: true })).toBeVisible();
  await main.getByRole('button', { name: 'Biblioteka reklam' }).click();
  await expect(main.getByText('Reklama 13', { exact: true })).toBeVisible();
  await expect(main.getByText(/^Reklama \d+$/)).toHaveCount(13);
  expect(reads).toEqual([1, 2]);
});

test('po 503 kolejnej strony panel nie prezentuje wolnych miejsc i pobiera całość ponownie', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let fail = true;
  const reads: number[] = [];
  await page.route(routePath, route => {
    if (route.request().method() !== 'GET') return route.continue();
    const number = Number(new URL(route.request().url()).searchParams.get('page') || 1);
    reads.push(number);
    if (number === 2 && fail) return route.fulfill({ headers, status: 503, json: {} });
    return route.fulfill({ headers, json: number === 1 ? first : last });
  });
  await page.goto('/admin/reklamy');
  const main = page.getByRole('main');
  await expect(main.getByRole('alert')).toContainText('Nie udało się pobrać pełnej listy reklam');
  await expect(main.getByText('Puste', { exact: true })).toHaveCount(0);
  await expect(main.getByRole('combobox')).toHaveCount(0);
  await expect(main.getByText('Brak reklam w bibliotece')).toHaveCount(0);
  fail = false;
  await main.getByRole('button', { name: 'Spróbuj ponownie' }).click();
  await expect(main.getByRole('combobox', { name: /Baner #2/ })).toHaveValue('13');
  expect(reads).toEqual([1, 2, 1, 2]);
});

test('dopiero pełna pusta odpowiedź pokazuje trzy wolne miejsca i pustą bibliotekę', async ({ page }) => {
  await page.route(routePath, route => route.request().method() === 'GET'
    ? route.fulfill({ headers, json: { results: [], count: 0, next: null } })
    : route.continue());
  await page.goto('/admin/reklamy');
  const main = page.getByRole('main');
  await expect(main.getByText('0 / 3', { exact: true })).toBeVisible();
  await expect(main.getByText('Puste', { exact: true })).toHaveCount(3);
  await main.getByRole('button', { name: 'Biblioteka reklam' }).click();
  await expect(main.getByText('Brak reklam w bibliotece')).toBeVisible();
});
