import { storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

// Biegnie tylko w projekcie „mobile” (Pixel 7) — menu hamburgera zamiast nawigacji poziomej.
test.describe('Menu mobilne', () => {
  test('gość otwiera menu, przechodzi do kalendarza i menu się zamyka', async ({ page }) => {
    await page.goto('/');
    const toggle = page.getByRole('button', { name: 'Menu', exact: true });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('link', { name: 'Zarejestruj się' })).toBeVisible();

    await page.getByRole('banner').getByRole('link', { name: 'Kalendarz' }).last().click();
    await expect(page).toHaveURL(/\/kalendarz/);
    await expect(page.getByRole('heading', { level: 1, name: 'Kalendarz wydarzeń' })).toBeVisible();
  });

  test('Tab pozostaje w otwartym menu, a Escape oddaje fokus', async ({ page }) => {
    await page.goto('/szukaj');
    const toggle = page.getByRole('button', { name: 'Menu', exact: true });
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const links = page.locator('#mobile-navigation a:visible');
    await expect(links.first()).toBeFocused();
    await links.last().focus();
    await page.keyboard.press('Tab');
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(links.last()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
  });

  test('tło zamyka menu', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('button', { name: 'Zamknij menu' }).click({ position: { x: 10, y: 200 } });
    await expect(page.getByRole('button', { name: 'Menu', exact: true })).toHaveAttribute('aria-expanded', 'false');
  });

  test.describe('zalogowany użytkownik', () => {
    test.use({ storageState: storageStateFor('user') });

    test('ma w menu profil i wylogowanie', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      await expect(page.getByRole('banner').getByRole('button', { name: 'Wyloguj się' }).last()).toBeVisible();
      await page.getByRole('banner').getByRole('link', { name: 'Mój profil' }).last().click();
      await expect(page.getByRole('heading', { level: 1, name: 'Profil użytkownika' })).toBeVisible();
    });
  });
});
