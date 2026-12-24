import { storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.describe('Nagłówek', () => {
  test('gość widzi menu główne i przyciski logowania', async ({ page }) => {
    await page.goto('/regulamin');
    const header = page.getByRole('banner');

    await header.getByRole('link', { name: 'Kalendarz' }).click();
    await expect(page).toHaveURL(/\/kalendarz/);
    await header.getByRole('link', { name: 'Newsletter' }).click();
    await expect(page).toHaveURL(/\/newsletter$/);
    await header.getByRole('link', { name: 'Wydarzenia' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Odkryj wydarzenia katolickie w Polsce' })).toBeVisible();

    await header.getByRole('link', { name: 'Zaloguj' }).click();
    await expect(page).toHaveURL(/\/logowanie/);

    // „Dodaj wydarzenie” dla gościa prowadzi do rejestracji z powrotem do formularza.
    await header.getByRole('link', { name: 'Dodaj wydarzenie' }).click();
    await expect(page).toHaveURL(/\/rejestracja\?redirect=%2Fwydarzenia%2Fdodaj|\/rejestracja\?redirect=\/wydarzenia\/dodaj/);
  });

  test('logo prowadzi na stronę główną', async ({ page }) => {
    await page.goto('/regulamin');
    await page.getByRole('banner').getByRole('link', { name: 'Logo Inicjatywa' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Odkryj wydarzenia katolickie w Polsce' })).toBeVisible();
  });

  test('linki do mediów społecznościowych otwierają się w nowej karcie', async ({ page }) => {
    await page.goto('/');
    for (const name of ['Facebook', 'Instagram', 'YouTube']) {
      const link = page.getByRole('banner').getByRole('link', { name });
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /noopener/);
    }
  });

  test.describe('zalogowany użytkownik', () => {
    test.use({ storageState: storageStateFor('user') });

    test('menu konta zawiera profil, bilety i wylogowanie, bez panelu admina', async ({ page, seed }) => {
      await page.goto('/');
      const header = page.getByRole('banner');
      const accountButton = header.getByRole('button', { name: seed.users.user.firstName });
      await accountButton.hover();
      await expect(header.getByRole('link', { name: 'Mój profil' })).toBeVisible();
      await expect(header.getByRole('link', { name: 'Moje bilety' })).toBeVisible();
      await expect(header.getByRole('link', { name: 'Zostań organizatorem' })).toBeVisible();
      await expect(header.getByRole('link', { name: 'Panel admina' })).toHaveCount(0);
      await header.getByRole('link', { name: 'Mój profil' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Profil użytkownika' })).toBeVisible();
    });
  });

  test.describe('organizator', () => {
    test.use({ storageState: storageStateFor('organizer') });

    test('widzi „Dodaj wydarzenie” i społeczność organizatorów', async ({ page, seed }) => {
      await page.goto('/');
      const header = page.getByRole('banner');
      await header.getByRole('button', { name: seed.users.organizer.firstName }).hover();
      await expect(header.getByRole('link', { name: 'Społeczność organizatorów' })).toBeVisible();
      await expect(header.getByRole('link', { name: 'Zostań organizatorem' })).toHaveCount(0);
      await header.getByRole('link', { name: 'Dodaj wydarzenie' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Dodaj wydarzenie' })).toBeVisible();
    });
  });

  test.describe('administrator', () => {
    test.use({ storageState: storageStateFor('admin') });

    test('ma link do panelu admina', async ({ page, seed }) => {
      await page.goto('/');
      const header = page.getByRole('banner');
      await header.getByRole('button', { name: seed.users.admin.firstName }).hover();
      await header.getByRole('link', { name: 'Panel admina' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Panel administracyjny' })).toBeVisible();
    });
  });
});

test.describe('Stopka', () => {
  const FOOTER_LINKS: Array<[name: string, url: RegExp]> = [
    ['Kalendarz', /\/kalendarz/],
    ['Szukaj wydarzeń', /\/szukaj/],
    ['Dla mediów', /\/dla-mediow$/],
    ['Archiwum newsletterów', /\/newsletter\/archiwum/],
    ['Regulamin', /\/regulamin/],
    ['Polityka prywatności', /\/polityka-prywatnosci/],
    ['Społeczność organizatorów', /\/spolecznosc-organizatorow/],
    ['Pomoc', /\/pomoc$/],
    ['Kontakt', /\/pomoc#kontakt$/],
    ['Zgłoś błąd', /\/zglos-blad$/],
    ['Płatna promocja', /\/promocja/],
  ];

  for (const [name, url] of FOOTER_LINKS) {
    test(`link „${name}” działa`, async ({ page }) => {
      await page.goto('/regulamin');
      await page.getByRole('contentinfo').getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    });
  }
});
