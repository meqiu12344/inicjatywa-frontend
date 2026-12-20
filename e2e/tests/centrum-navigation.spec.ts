import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Nawigację kont sprawdzamy tylko na lokalnych danych E2E.');

const title = 'Centrum Rozwoju Organizatora';
const link = { name: title, exact: true };
const path = '/moje-wydarzenia/statystyki';

test.describe('Skróty do centrum organizatora', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('z menu konta można otworzyć pulpit', async ({ page, seed }) => {
    await page.goto('/regulamin');
    const header = page.getByRole('banner');
    await header.getByRole('button', { name: seed.users.organizer.firstName }).hover();
    const dashboard = header.getByRole('link', link);
    await expect(dashboard).toHaveAttribute('href', path);
    await dashboard.click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  });

  test('na telefonie link otwiera pulpit i zamyka menu', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/regulamin');
    const header = page.getByRole('banner');
    const menu = header.getByRole('button', { name: 'Menu', exact: true });
    await menu.click();
    await header.getByRole('link', link).click();
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(page).toHaveURL(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  });

  test('profil i moje wydarzenia prowadzą do tego samego pulpitu', async ({ page }) => {
    for (const url of ['/profil', '/moje-wydarzenia']) {
      await page.goto(url);
      const dashboard = page.getByRole('main').getByRole('link', link);
      await expect(dashboard).toBeVisible();
      await expect(dashboard).toHaveAttribute('href', path);
    }
  });
});

test.describe('Zwykły użytkownik', () => {
  test.use({ storageState: storageStateFor('user') });

  test('brak skrótów do statystyk organizatora', async ({ page, seed }) => {
    await page.goto('/moje-wydarzenia');
    const header = page.getByRole('banner');
    await header.getByRole('button', { name: seed.users.user.firstName }).hover();
    await expect(header.getByRole('link', { name: 'Zostań organizatorem' })).toBeVisible();
    await expect(page.getByRole('link', link)).toHaveCount(0);
  });
});
