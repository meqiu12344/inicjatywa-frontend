import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Oceny oraz edytory sprawdzamy tylko na lokalnym koncie organizatora.');
test.use({ storageState: storageStateFor('organizer') });

const dashboard = '/moje-wydarzenia/statystyki';
type Quality = { score: number; checks: { key: string; met: boolean; points: number }[] };
type Report = {
  profiles: { id: number; slug: string | null; quality: Quality }[];
  events: { id: number; quality: Quality }[];
};

async function report(page: Page, days = 30): Promise<Report> {
  const request = page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === 'GET' && url.pathname === '/api/statistics/organizer/dashboard/' &&
      url.searchParams.get('timeframe') === String(days);
  });
  if (days === 30) await page.goto(dashboard);
  else await page.getByLabel('Okres analizy').selectOption(String(days));
  const response = await request;
  expect(response.status()).toBe(200);
  await expectHealthyPage(page);
  return response.json();
}

async function fitsScreen(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test('Ocena profilu prowadzi do brakującego pola i umożliwia powrót bez zapisu', async ({ page, seed }) => {
  const data = await report(page);
  const profile = data.profiles.find(row => row.slug === seed.organizer.slug)!;
  const missing = profile.quality.checks.filter(item => !item.met);
  expect(missing.length).toBeGreaterThan(0);
  const key = (missing.find(item => item.key === 'logo') ?? missing[0]).key;
  const main = page.getByRole('main');
  await main.locator('[data-profile-quality]').first().click();
  const href = '/organizatorzy/' + profile.slug + '/edytuj?uzupelnij=' + key;
  await main.locator('#profile-quality-' + profile.id).locator('a[href="' + href + '"]').click();
  await expect(page).toHaveURL(href);
  const target = main.locator('[data-quality-field="' + key + '"][data-quality-active="true"]');
  await expect(target).toBeVisible();
  await expect(target).toBeInViewport();
  await main.getByRole('link', { name: 'Wróć do Centrum Rozwoju Organizatora' }).click();
  await expect(page).toHaveURL(dashboard);
  await expect(main.locator('[data-profile-quality]').first()).toBeVisible();
});

test('Ocena jest niezależna od okresu i prowadzi do właściwej sekcji wydarzenia na telefonie', async ({ page, seed }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { id, title } = seed.events.retreat;
  const month = await report(page);
  const week = await report(page, 7);
  const event = week.events.find(row => row.id === id)!;
  expect(event.quality).toEqual(month.events.find(row => row.id === id)?.quality);
  const profile = week.profiles.find(row => row.slug === seed.organizer.slug)!;
  expect(profile.quality).toEqual(month.profiles.find(row => row.id === profile.id)?.quality);
  const main = page.getByRole('main');
  const search = main.getByPlaceholder('Szukaj wydarzenia');
  await search.fill(title);
  const filter = main.getByLabel('Tylko do uzupełnienia');
  await filter.check();
  await expect(search).toHaveValue(title);
  await filter.uncheck();
  await expect(search).toHaveValue(title);
  await main.locator('a[href="#wyniki-wydarzen"]').click();
  await expect(search).toHaveValue('');
  await expect(filter).toBeChecked({ checked: week.events.some(row => row.quality.score < 100) });
  await filter.uncheck();
  await search.fill(title);
  const toggle = main.locator('[data-event-quality="' + id + '"]');
  await expect(toggle).toBeVisible();
  await fitsScreen(page);
  await toggle.click();
  const missing = event.quality.checks.find(item => !item.met);
  const key = missing?.key ?? 'meta';
  const href = '/moje-wydarzenia/' + id + '/edytuj?uzupelnij=' + key;
  if (missing) {
    const improve = main.locator('#event-quality-' + id).locator('a[href="' + href + '"]');
    await expect(improve).toBeVisible();
    await fitsScreen(page);
    await improve.click();
  } else {
    await page.goto(href);
  }
  await expect(page).toHaveURL(href);
  const target = main.locator('#quality-' + key);
  await expect(target).toBeVisible();
  await expect(target).toHaveClass(/ring-2/);
  await expect(target).toBeInViewport();
  await expectHealthyPage(page);
});
