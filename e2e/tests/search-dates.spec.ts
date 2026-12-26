import { E2E } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Daty w zapisanych linkach sprawdzamy na lokalnych danych.');

for (const [timezoneId, width] of [['Europe/Warsaw', 1366], ['America/New_York', 390]] as const) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId, viewport: { width, height: 900 } });

    test('stary link zachowuje datę, a Dziś wskazuje nowy dzień w Warszawie', async ({ page }) => {
      // W Warszawie jest już 25 grudnia, w Nowym Jorku wciąż 24 grudnia.
      await page.clock.setFixedTime(new Date('2026-12-24T23:30:00Z'));
      await page.goto('/szukaj?date_from=2026-12-24&date_to=2026-12-24&preset=today');
      const today = page.getByRole('button', { name: 'Dziś', exact: true });
      await expect(today).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByText('24 gru 2026', { exact: true })).toBeVisible();
      await expect.poll(() => new URL(page.url()).searchParams.get('date_from')).toBe('2026-12-24');
      await today.click();
      await expect(today).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => new URL(page.url()).searchParams.get('date_from')).toBe('2026-12-25');
      await expect.poll(() => new URL(page.url()).searchParams.get('date_to')).toBe('2026-12-25');
      await expectHealthyPage(page);
    });

    test('błędny lub odwrócony zakres nie wyłącza listy', async ({ page }) => {
      for (const range of ['date_from=2027-02-29', 'date_from=2027-01-03&date_to=2027-01-02']) {
        await page.goto('/szukaj?' + range);
        await expect(page.getByText(/Pominięto nieprawidłowy zakres dat/)).toBeVisible();
        await expect(page.getByRole('heading', { name: /Znaleziono/ })).toBeVisible();
        await expectHealthyPage(page);
      }
    });
  });
}
