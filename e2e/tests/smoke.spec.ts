import { E2E } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';

/**
 * Smoke: każda publiczna strona się renderuje — bez błędów JS, bez error boundary, z właściwym H1.
 * Bez logowania i bez założeń o danych, więc biegnie też na produkcji (E2E_BASE_URL=…).
 * W projekcie „mobile” te same testy sprawdzają widok telefonu.
 */
const PUBLIC_PAGES: Array<[path: string, heading: string]> = [
  ['/', 'Odkryj wydarzenia katolickie w Polsce'],
  ['/szukaj', 'Znajdź wydarzenia katolickie'],
  ['/kalendarz', 'Kalendarz wydarzeń'],
  ['/organizatorzy', 'Organizatorzy wydarzeń'],
  ['/newsletter', 'Newsletter Wydarzenia Katolickie'],
  ['/newsletter/archiwum', 'Archiwum newsletterów'],
  ['/regulamin', 'Warunki korzystania z serwisu'],
  ['/polityka-prywatnosci', 'Polityka prywatności'],
  ['/dotacje', 'Wesprzyj Inicjatywę Katolicką'],
  ['/promocja', 'Płatna promocja wydarzenia'],
  ['/zglos-blad', 'Zgłoś błąd'],
  ['/spolecznosc-organizatorow', 'Społeczność organizatorów'],
  ['/dla-mediow', 'IK Media Hub'],
  ['/dla-mediow/logowanie', 'Zaloguj się'],
  ['/dla-mediow/rejestracja', 'Utwórz konto'],
  ['/logowanie', 'Zaloguj się'],
  ['/rejestracja', 'Stwórz konto'],
  ['/reset-hasla', 'Reset hasła'],
];

test.describe('Strony publiczne @smoke', () => {
  for (const [path, heading] of PUBLIC_PAGES) {
    test(`${path} się renderuje`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status(), `status HTTP ${path}`).toBeLessThan(400);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expectHealthyPage(page);
      await expect(page.getByRole('banner').getByRole('link', { name: 'Logo Inicjatywa' })).toBeVisible();
    });
  }

  test('/wydarzenia przekierowuje do wyszukiwarki', async ({ page }) => {
    await page.goto('/wydarzenia');
    await expect(page).toHaveURL(/\/szukaj/);
    await expect(page.getByRole('heading', { level: 1, name: 'Znajdź wydarzenia katolickie' })).toBeVisible();
  });

  test('nieistniejący adres zwraca stronę 404', async ({ page }) => {
    const response = await page.goto('/ta-strona-nie-istnieje-e2e');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Nie znaleziono strony' })).toBeVisible();
    await page.getByRole('link', { name: 'Strona główna' }).click();
    await expect(page).toHaveURL(`${E2E.baseURL}/`);
  });

  test('nieistniejące wydarzenie zwraca 404', async ({ page }) => {
    const response = await page.goto('/wydarzenia/to-wydarzenie-nie-istnieje-e2e');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Nie znaleziono strony' })).toBeVisible();
  });

  test('pierwsze wydarzenie z wyszukiwarki otwiera stronę szczegółów', async ({ page }) => {
    await page.goto('/szukaj');
    const firstEvent = page.getByRole('main').locator('a[href^="/wydarzenia/"]').filter({ has: page.locator('article') }).first();
    await expect(firstEvent).toBeVisible();
    const title = (await firstEvent.getByRole('heading').first().innerText()).trim();
    await firstEvent.click();
    await expect(page).toHaveURL(/\/wydarzenia\/[^/]+$/);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    // Każde wydarzenie ma własny tytuł karty (SEO, udostępnianie), nie ogólne „Inicjatywa Katolicka”.
    await expect(page).toHaveTitle(`${title} | Inicjatywa Katolicka`);
    await expectHealthyPage(page);
    // Strona pamięta, skąd przyszedł użytkownik (src/lib/returnContext.ts).
    await page.getByRole('link', { name: 'Powrót do wyników' }).click();
    await expect(page).toHaveURL(/\/szukaj/);
  });

  test('manifest aplikacji jest dostępny', async ({ request }) => {
    const response = await request.get('/manifest.webmanifest');
    expect(response.ok()).toBeTruthy();
    expect((await response.json()).name).toBeTruthy();
  });

  test('robots.txt pasuje do środowiska', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text();
    if (E2E.isLocal) {
      // Build E2E ma NEXT_PUBLIC_APP_ENV=test — zakaz indeksowania jak na środowisku testowym.
      expect(robots).toMatch(/Disallow: \/\s*$/m);
    } else {
      // Produkcja nie może przypadkiem zablokować indeksowania całej strony.
      expect(robots).toMatch(/Allow: \//);
      expect(robots).not.toMatch(/Disallow: \/\s*$/m);
    }
  });
});
