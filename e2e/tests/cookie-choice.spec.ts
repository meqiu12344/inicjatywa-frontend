import type { Page } from '@playwright/test';
import { E2E } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Ustawienia sprawdzamy tylko w lokalnych, pustych profilach z atrapami pomiarów.');
test.use({ storageState: { cookies: [], origins: [] } });

const key = 'ik-consent-v1';
const banner = (page: Page) => page.getByRole('region', { name: 'Pliki cookies' });
const panel = (page: Page) => page.getByRole('dialog', { name: 'Ustawienia cookies' });
const analytics = (page: Page) => panel(page).getByRole('checkbox', { name: 'Analityka' });
const marketing = (page: Page) => panel(page).getByRole('checkbox', { name: 'Marketing' });
const settings = (page: Page) => page.getByRole('contentinfo').getByRole('button', { name: 'Ustawienia cookies' });
const choice = (page: Page) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

test.beforeEach(async ({ context }) => {
  // Dotyczy też dodatkowych kart. Nie wysyłaj nic do dostawców ani do rzeczywistych liczników.
  await context.route(url => ![new URL(E2E.baseURL).origin, new URL(E2E.apiURL).origin].includes(url.origin)
    || /\/api\/statistics\/track\/|\/record_(impression|click)\//.test(url.pathname), route => route.abort());
});

test('na telefonie wybór jest dobrowolny, a Escape nie zapisuje zmian', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/regulamin');
  const prompt = banner(page);
  await expect(prompt).toBeInViewport();
  const accept = prompt.getByRole('button', { name: 'Akceptuj wszystkie' });
  const reject = prompt.getByRole('button', { name: 'Odrzuć opcjonalne' });
  await expect(accept).toBeInViewport();
  await expect(reject).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const customize = prompt.getByRole('button', { name: 'Dostosuj' });
  await customize.press('Enter');
  await expect(analytics(page)).not.toBeChecked();
  await expect(marketing(page)).not.toBeChecked();
  await analytics(page).press('Space');
  await expect(analytics(page)).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(customize).toBeFocused();
  await expect.poll(() => choice(page)).toBeNull();
  await customize.click();
  await expect(analytics(page)).not.toBeChecked();
  await panel(page).getByRole('button', { name: 'Zamknij bez zmian' }).click();
  await prompt.getByRole('button', { name: 'Zamknij bez wyboru' }).click();
  await expect(prompt).toBeHidden();
  expect(await choice(page)).toBeNull();
  await page.reload();
  await expect(prompt).toBeVisible();
});

test('odmowa jest zapamiętana na 180 dni i działa po przejściu na inną stronę', async ({ page }) => {
  await page.goto('/regulamin');
  const before = await page.evaluate(() => Date.now());
  await banner(page).getByRole('button', { name: 'Odrzuć opcjonalne' }).click();
  await expect(banner(page)).toBeHidden();
  const saved = await choice(page);
  const lifetime = 180 * 24 * 60 * 60 * 1000;
  expect(saved).toMatchObject({ analytics: false, marketing: false });
  expect(saved.expiresAt).toBeGreaterThanOrEqual(before + lifetime);
  expect(saved.expiresAt).toBeLessThanOrEqual((await page.evaluate(() => Date.now())) + lifetime);
  await page.getByRole('contentinfo').getByRole('link', { name: 'Polityka prywatności' }).click();
  await expect(page).toHaveURL(/\/polityka-prywatnosci$/);
  await page.reload();
  await page.getByRole('button', { name: 'Zmień ustawienia cookies' }).click();
  await expect(analytics(page)).not.toBeChecked();
  await expect(marketing(page)).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(banner(page)).toBeHidden();
  expect(await choice(page)).toEqual(saved);
});

test('akceptacja i wycofanie ze stopki pozostają skuteczne po otwarciu nowej karty', async ({ page, context }) => {
  const vendors: string[] = [];
  context.on('request', request => {
    const host = new URL(request.url()).hostname;
    if (/googletagmanager|google-analytics|doubleclick|facebook\./.test(host)) vendors.push(host);
  });
  await page.goto('/pomoc');
  await banner(page).getByRole('button', { name: 'Akceptuj wszystkie' }).click();
  await expect.poll(() => choice(page)).toMatchObject({ analytics: true, marketing: true });
  const other = await context.newPage();
  await other.goto('/regulamin');
  await settings(other).click();
  await expect(analytics(other)).toBeChecked();
  await expect(marketing(other)).toBeChecked();
  await settings(page).click();
  await marketing(page).uncheck();
  await expect(panel(page).getByRole('status')).toContainText('odświeżyć');
  await panel(page).getByRole('button', { name: 'Zapisz wybór' }).click();
  await expect(analytics(other)).toBeChecked();
  await expect(marketing(other)).not.toBeChecked();
  await panel(other).getByRole('button', { name: 'Odrzuć opcjonalne' }).click();
  await expect.poll(() => choice(page)).toMatchObject({ analytics: false, marketing: false });
  await other.close();
  await page.reload();
  await settings(page).click();
  await expect(analytics(page)).not.toBeChecked();
  await expect(marketing(page)).not.toBeChecked();
  await expect(page.locator('#gtag-src, #meta-pixel')).toHaveCount(0);
  expect(vendors).toEqual([]);
});

test('zablokowana pamięć wyboru pozwala działać w karcie bez przywracania zgody po przeładowaniu', async ({ page }) => {
  await page.addInitScript(k => {
    const read = Storage.prototype.getItem;
    const write = Storage.prototype.setItem;
    Storage.prototype.getItem = function (name) {
      if (name === k) throw new DOMException('Blocked', 'SecurityError');
      return read.call(this, name);
    };
    Storage.prototype.setItem = function (name, value) {
      if (name === k) throw new DOMException('Blocked', 'SecurityError');
      write.call(this, name, value);
    };
  }, key);
  await page.goto('/pomoc');
  await banner(page).getByRole('button', { name: 'Dostosuj' }).click();
  await marketing(page).check();
  await panel(page).getByRole('button', { name: 'Zapisz wybór' }).click();
  await settings(page).click();
  await expect(marketing(page)).toBeChecked();
  await expect(analytics(page)).not.toBeChecked();
  await page.reload();
  await expect(banner(page)).toBeVisible();
  await expectHealthyPage(page);
});

test('wygasłe lub błędne zgody nie włączają żadnej opcji', async ({ page }) => {
  await page.goto('/regulamin');
  for (const raw of [
    JSON.stringify({ analytics: true, marketing: true, expiresAt: Date.now() - 1 }),
    JSON.stringify({ analytics: 'false', marketing: true, expiresAt: Date.now() + 60_000 }),
    '{',
  ]) {
    await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key, raw });
    await page.reload();
    await banner(page).getByRole('button', { name: 'Dostosuj' }).click();
    await expect(analytics(page)).not.toBeChecked();
    await expect(marketing(page)).not.toBeChecked();
    await page.keyboard.press('Escape');
  }
});

test('sam marketing nie uruchamia statystyk IK, a po cofnięciu analityki nie ma następnej odsłony', async ({ page, seed }) => {
  const calls: string[] = [];
  await page.route('**/api/statistics/track/**', async route => {
    const request = route.request();
    if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/view/')) {
      calls.push(request.headers()['x-ik-analytics'] ?? '');
    }
    await route.fulfill({ status: 204, headers: {
      'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type, x-ik-analytics',
    } });
  });
  await page.goto('/wydarzenia/' + seed.events.retreat.slug);
  await banner(page).getByRole('button', { name: 'Dostosuj' }).click();
  await marketing(page).check();
  await panel(page).getByRole('button', { name: 'Zapisz wybór' }).click();
  await expect.poll(() => choice(page)).toMatchObject({ analytics: false, marketing: true });
  await settings(page).click();
  expect(calls).toEqual([]);
  await analytics(page).check();
  await panel(page).getByRole('button', { name: 'Zapisz wybór' }).click();
  await expect.poll(() => calls).toEqual(['1']);
  await settings(page).click();
  await panel(page).getByRole('button', { name: 'Odrzuć opcjonalne' }).click();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('ik-event-session'))).toBeNull();
  await page.goto('/wydarzenia/' + seed.events.concert.slug);
  await expect(page.getByRole('heading', { level: 1, name: seed.events.concert.title })).toBeVisible();
  await settings(page).click();
  await expect(analytics(page)).not.toBeChecked();
  expect(calls).toEqual(['1']);
});
