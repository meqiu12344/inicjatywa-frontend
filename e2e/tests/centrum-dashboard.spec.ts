import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Prywatny pulpit organizatora sprawdzamy tylko na lokalnych kontach E2E.');

const route = '/moje-wydarzenia/statystyki';
const endpoint = '/api/statistics/organizer/dashboard/';

function dashboardResponse(page: Page, days: number) {
  return page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === 'GET' && url.pathname === endpoint &&
      url.searchParams.get('timeframe') === String(days);
  });
}

test('Gość widzi logowanie bez pobierania prywatnych statystyk', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', request => {
    if (request.method() === 'GET' && new URL(request.url()).pathname === endpoint) calls.push(request.url());
  });
  await page.goto(route);
  await expectHealthyPage(page);
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'Zaloguj się', exact: true })).toHaveAttribute('href', /^\/logowanie(\?|$)/);
  await expect(main.getByLabel('Okres analizy')).toHaveCount(0);
  expect(calls).toEqual([]);
});

test.describe('Konto organizatora', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('Pulpit zwraca własne dane, zmienia okres, wyszukuje wydarzenie i pobiera CSV', async ({ page, seed }) => {
    const initial = dashboardResponse(page, 30);
    await page.goto(route);
    const response = await initial;
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toContain('no-store');
    const report = await response.json();
    expect(report.owner_id).toBe(seed.users.organizer.id);
    expect(report.timeframe_days).toBe(30);
    expect(report.daily).toHaveLength(30);
    const { id, title } = seed.events.retreat;
    expect(report.events).toContainEqual(expect.objectContaining({ id, title }));
    await expectHealthyPage(page);
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1, name: 'Centrum Rozwoju Organizatora' })).toBeVisible();

    const period = main.getByLabel('Okres analizy');
    const week = dashboardResponse(page, 7);
    await period.selectOption('7');
    const refreshed = await week;
    expect(refreshed.status()).toBe(200);
    const updated = await refreshed.json();
    expect(updated.owner_id).toBe(seed.users.organizer.id);
    expect(updated.timeframe_days).toBe(7);
    expect(updated.daily).toHaveLength(7);
    await expect(period).toHaveValue('7');
    await main.getByPlaceholder('Szukaj wydarzenia').fill(title);
    await expect(main.locator('#wyniki-wydarzen').getByRole('heading', { name: title, exact: true })).toBeVisible();

    const toggle = main.getByRole('button', { name: 'Szczegóły wyników „' + title + '”', exact: true });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const details = main.locator('#event-summary-' + id);
    await expect(details.getByText('Kliknięcia w kontakt')).toBeVisible();
    await expect(details.getByRole('link')).toHaveAttribute('href', '/moje-wydarzenia/' + id + '/statystyki?days=7&from=centrum');
    await expect(period).toHaveValue('7');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      main.getByRole('button', { name: 'Pobierz CSV' }).click(),
    ]);
    expect(await download.failure()).toBeNull();
    expect(download.suggestedFilename()).toMatch(/\.csv$/i);
    const csv = await readFile(await download.path(), 'utf8');
    expect(csv).toContain(title);
    const entry = updated.events.find((event: { id: number }) => event.id === id);
    expect(entry.organizer_status.label).toBe('Opublikowane');
    expect(csv).toContain('"' + entry.organizer_status.label + '"');
    await expect(main.locator('#wyniki-wydarzen')).toContainText(entry.organizer_status.label);
    expect(updated.previous_as_of.slice(11)).toEqual(updated.as_of.slice(11));

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(period).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const stats = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === '/api/statistics/events/' + id + '/' && response.request().method() === 'GET';
    });
    await main.getByLabel('Sortuj wydarzenia').selectOption('registrations');
    await details.getByRole('link').click();
    const detail = await (await stats).json();
    const row = updated.events.find((event: { id: number }) => event.id === id);
    expect(detail.period_days).toBe(7);
    expect(detail.period_start).toBe(updated.daily[0].date);
    expect(detail.total_views).toBe(row.views);
    expect(detail.total_registrations).toBe(row.registrations);
    await expect(period).toHaveValue('7');
    await expect(main.getByText('Anulowane osobno · ' + detail.cancelled_registrations)).toBeVisible();
    await main.getByRole('link', { name: 'Wróć do Centrum Rozwoju Organizatora' }).click();
    await expect(period).toHaveValue('7');
    await expect(main.getByPlaceholder('Szukaj wydarzenia')).toHaveValue(title);
    await expect(main.getByLabel('Sortuj wydarzenia')).toHaveValue('registrations');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toBeInViewport();
  });
});

test.describe('Konto bez uprawnień organizatora', () => {
  test.use({ storageState: storageStateFor('user') });

  test('Użytkownik nie może pobrać danych organizatora ani zobaczyć wykresu', async ({ page, api, seed }) => {
    const response = await api.request.get(endpoint, {
      params: { timeframe: 30, owner_id: seed.users.organizer.id },
      headers: { Authorization: 'Bearer ' + await api.token(seed.users.user) },
    });
    expect(response.status()).toBe(403);
    await page.goto(route);
    await expectHealthyPage(page);
    const main = page.getByRole('main');
    await expect(main.getByText(/Brak dostępu|tylko dla organizatorów|musisz być organizatorem|zatwierdzonego organizatora/i).first()).toBeVisible();
    await expect(main.getByLabel('Okres analizy')).toHaveCount(0);
    await expect(main.locator('.recharts-wrapper, canvas, svg[role="img"]')).toHaveCount(0);
    await expect(main.getByRole('button', { name: 'Pobierz CSV' })).toHaveCount(0);
  });
});
