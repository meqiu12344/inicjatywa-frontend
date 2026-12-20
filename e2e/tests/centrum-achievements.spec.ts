import type { Page } from '@playwright/test';
import type { Report } from '../../src/app/moje-wydarzenia/statystyki/report';
import { E2E, storageStateFor } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Prywatne odznaki sprawdzamy tylko na lokalnych kontach E2E.');

const dashboard = '/moje-wydarzenia/statystyki';
const endpoint = '/api/statistics/organizer/dashboard/';
const region = { name: 'Odznaki i rozwój', exact: true };

function reportFor(page: Page, days: number) {
  return page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === 'GET' && url.pathname === endpoint &&
      url.searchParams.get('timeframe') === String(days);
  });
}

function earnedCount(report: Report) {
  const published = report.events.filter(event => event.visible && event.status === 'public');
  const polished = published.filter(event => (event.quality?.score ?? 0) >= 90 &&
    !event.quality?.checks.some(check => check.essential && !check.met));
  return [
    published.length >= 1, published.length >= 5, published.length >= 10,
    polished.length >= 1, polished.length >= 3, report.profiles.some(profile => profile.quality?.score === 100),
    report.saved_events >= 1, report.saved_events >= 10, report.followers >= 5,
  ].filter(Boolean).length;
}

test('Bez logowania odnośnik do odznak nie pobiera ani nie wyświetla prywatnego raportu', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === endpoint) requests.push(request.method());
  });
  await page.goto(dashboard + '#odznaki');
  await expect(page.getByRole('main').getByRole('link', { name: 'Zaloguj się', exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'Zaloguj się', exact: true }))
    .toHaveAttribute('href', '/logowanie?redirect=' + encodeURIComponent(dashboard + '#odznaki'));
  await expect(page.locator('#odznaki, [data-badge]')).toHaveCount(0);
  expect(requests).toEqual([]);
});

test.describe('Odznaki organizatora', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('Odznaki wynikają z danych konta i nie zmieniają się po zmianie okresu analizy', async ({ page, seed }) => {
    const month = reportFor(page, 30);
    await page.goto(dashboard);
    const report: Report = await (await month).json();
    expect(report.owner_id).toBe(seed.users.organizer.id);
    const panel = page.getByRole('region', region);
    const show = panel.getByRole('button', { name: 'Zobacz odznaki' });
    const hide = panel.getByRole('button', { name: 'Zwiń odznaki' });
    const badges = panel.locator('li[data-badge]:visible');
    const earned = panel.locator('li[data-badge][data-earned="true"]');
    const earnedIds = () => earned.evaluateAll(rows => rows.map(row => row.dataset.badge).sort());
    await expect(show).toHaveAttribute('aria-expanded', 'false');
    await expect(badges).toHaveCount(0);
    await show.click();
    await expect(hide).toHaveAttribute('aria-expanded', 'true');
    await expect(badges).toHaveCount(9);
    await expect(earned).toHaveCount(earnedCount(report));
    const before = await earnedIds();
    const week = reportFor(page, 7);
    await page.getByLabel('Okres analizy').selectOption('7');
    const updated: Report = await (await week).json();
    expect(updated.owner_id).toBe(report.owner_id);
    expect(earnedCount(updated)).toBe(before.length);
    await expect(badges).toHaveCount(9);
    expect(await earnedIds()).toEqual(before);
    await hide.click();
    await expect(badges).toHaveCount(0);
    await expectHealthyPage(page);
  });

  test('Skrót z listy wydarzeń otwiera odznaki i pozwala je zwinąć', async ({ page }) => {
    await page.goto('/moje-wydarzenia');
    await page.getByRole('link', { name: 'Moje odznaki', exact: true }).click();
    await expect(page).toHaveURL(dashboard + '#odznaki');
    const panel = page.getByRole('region', region);
    await panel.getByRole('button', { name: 'Zwiń odznaki' }).click();
    await expect(page).toHaveURL(dashboard);
    await expect(panel.getByRole('button', { name: 'Zobacz odznaki' })).toHaveAttribute('aria-expanded', 'false');
  });

  for (const complete of [false, true]) {
    test('Na telefonie link otwiera odznaki bez przewijania w poziomie · ' +
      (complete ? 'wszystkie cele spełnione' : 'brak publicznych wydarzeń'), async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.route(url => url.pathname === endpoint, async route => {
        if (route.request().method() !== 'GET') return route.continue();
        const response = await route.fetch();
        const report: Report = await response.json();
        const template = report.events[0];
        // Dla zera odznak przeplatamy szkice i ukryte wydarzenia z wysoką oceną.
        report.events = Array.from({ length: 10 }, (_, index) => ({
          ...template, id: index + 1, status: complete || index % 2 === 1 ? 'public' : 'draft',
          visible: complete || index % 2 === 0, quality: { score: 90, checks: [] },
        }));
        report.event_count = report.events.length;
        report.public_count = complete ? 10 : 0;
        report.upcoming_count = report.public_count;
        report.saved_events = complete ? 10 : 0;
        report.followers = complete ? 5 : 0;
        report.profiles = [{ ...report.profiles[0], followers: report.followers,
          quality: { score: complete ? 100 : 75, checks: [] } }];
        delete report.recommendations;
        await route.fulfill({ response, json: report });
      });
      await page.goto(dashboard + '#odznaki');
      const panel = page.getByRole('region', region);
      await expect(panel.getByRole('button', { name: 'Zwiń odznaki' })).toHaveAttribute('aria-expanded', 'true');
      await expect(panel.locator('li[data-badge]:visible')).toHaveCount(9);
      await expect(panel.locator('li[data-badge][data-earned="' + complete + '"]')).toHaveCount(9);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await expectHealthyPage(page);
    });
  }
});
