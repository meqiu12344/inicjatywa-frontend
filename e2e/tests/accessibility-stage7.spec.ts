import type { Locator, Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Lokalna strona i przykładowy profil organizatora.');

async function dismissBanner(page: Page) {
  const button = page.getByRole('button', { name: 'Odrzuć opcjonalne' });
  if (await button.isVisible()) await button.click();
}

async function checkStructure(page: Page) {
  const main = page.getByRole('main');
  await expect(main).toHaveCount(1);
  await expect(main.getByRole('heading', { level: 1 })).toHaveCount(1);
  const levels = await page.getByRole('heading').evaluateAll(elements => elements.map(el => Number(el.tagName.slice(1))));
  expect(levels[0]).toBe(1);
  for (let i = 1; i < levels.length; i++) expect(levels[i]).toBeLessThanOrEqual(levels[i - 1] + 1);
  // Zrzut drzewa dostępności w pamięci, bez zapisu danych strony.
  const snapshot = await page.locator('body').ariaSnapshot();
  expect(snapshot.match(/^\s*- main(?:\s|:|$)/gm)).toHaveLength(1);
  return main;
}

async function skipNavigation(page: Page) {
  const link = page.getByRole('link', { name: 'Przejdź do treści', exact: true });
  await link.focus();
  await expect(link).toBeInViewport();
  await link.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
}

async function contrast(control: Locator) {
  await expect(control).toBeVisible();
  await expect.poll(() => control.evaluate(el => {
    const luminance = (color: string) => {
      const [r, g, b] = Array.from(color.matchAll(/[\d.]+/g), m => {
        const c = Number(m[0]) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const style = getComputedStyle(el);
    const fore = luminance(style.color);
    const back = luminance(style.backgroundColor);
    return (Math.max(fore, back) + 0.05) / (Math.min(fore, back) + 0.05);
  })).toBeGreaterThanOrEqual(4.5);
}

test('Przyciski nagłówka i stopki są czytelne także przy mniejszej szerokości układu', async ({ page }) => {
  await page.goto('/');
  await dismissBanner(page);
  for (const width of [1366, 683, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const add = page.getByRole('banner').getByRole('link', { name: 'Dodaj wydarzenie', exact: true });
    await contrast(add);
    await add.focus();
    await expect(add).toBeFocused();
    await contrast(page.getByRole('contentinfo').getByRole('button', { name: 'Zapisz się', exact: true }));
    expect(await page.getByRole('banner').evaluate(header => header.scrollWidth - header.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test('Skaner ma jeden obszar główny i pozwala przejść z klawiatury do pola tokenu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/bilety/skaner');
  await dismissBanner(page);
  const main = await checkStructure(page);
  await skipNavigation(page);
  await page.keyboard.press('Tab');
  const input = main.getByLabel('Numer wydarzenia');
  await expect(input).toBeFocused();
  await input.fill('42');
  await page.keyboard.press('Tab');
  await expect(main.getByRole('button', { name: 'Przejdź do skanera' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Połącz skaner z bramką' })).toBeVisible();
  await checkStructure(page);
  await skipNavigation(page);
  await page.keyboard.press('Tab');
  await expect(main.getByLabel('Token bramki')).toBeFocused();
});

test.describe('Profil organizatora', () => {
  test.use({ storageState: storageStateFor('user') });
  test('Sekcje i wybór oceny są dostępne z klawiatury, bez publikacji opinii', async ({ page, seed }) => {
    const profile = '/organizatorzy/' + seed.organizer.slug;
    await page.route(url => url.pathname === '/api/organizers/' + seed.organizer.slug + '/reviews/', async route => {
      if (route.request().method() === 'OPTIONS') return route.continue();
      if (route.request().method() !== 'GET') return route.abort();
      await route.fulfill({ json: { count: 0, current_page: 1, total_pages: 1, results: [], user_review: null, can_add_review: true },
        headers: { 'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin, 'Access-Control-Allow-Credentials': 'true' } });
    });
    await page.goto(profile);
    await dismissBanner(page);
    const group = page.getByRole('group', { name: 'Twoja ocena' });
    await expect(group.getByRole('radio')).toHaveCount(5);
    const main = await checkStructure(page);
    await expect(main.getByRole('region', { name: 'Nadchodzące wydarzenia' })).toBeVisible();
    await expect(main.getByRole('region', { name: 'Opinie o organizatorze' })).toBeVisible();
    await skipNavigation(page);
    const first = group.getByRole('radio', { name: 'Ocena 1 z 5' });
    await first.focus();
    await page.keyboard.press('Space');
    await expect(first).toBeChecked();
    await page.keyboard.press('ArrowRight');
    await expect(group.getByRole('radio', { name: 'Ocena 2 z 5' })).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(main.getByLabel('Twoja opinia:')).toBeFocused();
  });
});
