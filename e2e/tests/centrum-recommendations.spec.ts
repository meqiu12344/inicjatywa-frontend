import { E2E, storageStateFor } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Rekomendacje sprawdzamy tylko w lokalnym środowisku testowym.');

const dashboard = '/moje-wydarzenia/statystyki';
const endpoint = '/api/statistics/organizer/dashboard/';
const region = { name: 'Rekomendacje dla Ciebie' };

test('Rekomendacje są niedostępne dla gościa', async ({ page }) => {
  await page.goto(dashboard);
  await expect(page.getByRole('main').getByRole('link', { name: 'Zaloguj się', exact: true })).toBeVisible();
  await expect(page.getByRole('region', region)).toHaveCount(0);
});

test.describe('Rekomendacje organizatora', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('Na telefonie można rozwinąć wskazówki i przejść do właściwego pola wydarzenia', async ({ page, seed }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(dashboard);
    const panel = page.getByRole('region', region);
    await expect(panel.getByRole('listitem')).toHaveCount(1);
    const week = page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === 'GET' && url.pathname === endpoint && url.searchParams.get('timeframe') === '7';
    });
    await page.getByLabel('Okres analizy').selectOption('7');
    const report = await (await week).json();
    expect(report.owner_id).toBe(seed.users.organizer.id);
    const items: { kind: string; id: number; field: string }[] = report.recommendations.items;
    expect(items).toHaveLength(3);
    await panel.getByRole('button', { name: /Pokaż pozostałe/ }).click();
    await expect(panel.getByRole('listitem')).toHaveCount(items.length);
    await panel.getByText('Jak dobieramy wskazówki?').click();
    await expect(panel.locator('details[open]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const index = items.findIndex(item => item.kind === 'event');
    expect(index).toBeGreaterThanOrEqual(0);
    const { id, field } = items[index];
    const item = panel.getByRole('listitem').nth(index);
    await expect(item.locator('a[href*="/akademia?lekcja="]')).toBeVisible();
    const link = item.locator('a[href*="uzupelnij="]');
    const href = '/moje-wydarzenia/' + id + '/edytuj?uzupelnij=' + field;
    await expect(link).toHaveAttribute('href', href);
    await link.click();
    await expect(page).toHaveURL(href);
    await expect(page.locator('#quality-' + field)).toBeInViewport();
    await expectHealthyPage(page);
  });

  test('Wskazówki o ruchu znikają, gdy kolejny raport nie obsługuje rekomendacji', async ({ page, seed }) => {
    const { retreat, concert } = seed.events;
    await page.route(url => url.pathname === endpoint, async route => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      const json = await response.json();
      if (json.timeframe_days === 30) {
        for (const row of json.events) {
          if (row.id === retreat.id) Object.assign(row, { card_impressions: 250, card_clicks: 1 });
          if (row.id === concert.id) Object.assign(row, { views: 75, ticket_clicks: 0 });
        }
        json.recommendations.traffic_ready = true;
        json.recommendations.items = [
          { kind: 'event', reason: 'no_ticket_clicks', id: concert.id, field: 'tickets', sales_views: 31 },
          { kind: 'event', reason: 'low_card_rate', id: retreat.id, field: 'graphic' },
        ];
      } else {
        delete json.recommendations;
      }
      await route.fulfill({ response, json });
    });
    await page.goto(dashboard);
    const panel = page.getByRole('region', region);
    const items = panel.getByRole('listitem');
    await expect(items).toHaveCount(1);
    await panel.getByRole('button', { name: /Pokaż pozostałe/ }).click();
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText('Sprawdź link do biletów');
    await expect(items.nth(0)).toContainText('31 razy');
    await expect(items.nth(1)).toContainText('Sprawdź tytuł i plakat');
    await expect(items.nth(1)).toContainText('250');
    const older = page.waitForResponse(response => response.request().method() === 'GET' &&
      response.url().includes(endpoint + '?timeframe=14'));
    await page.getByLabel('Okres analizy').selectOption('14');
    expect((await older).status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Wyniki wydarzeń' })).toBeVisible();
    await expect(panel).toHaveCount(0);
    await expectHealthyPage(page);
  });
});
