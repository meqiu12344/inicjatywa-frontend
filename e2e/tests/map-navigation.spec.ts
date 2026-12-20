import { storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

const mapLink = { name: 'Mapa', exact: true };

test.describe('Nawigacja do mapy @smoke', () => {
  for (const section of ['banner', 'contentinfo'] as const) {
    test(`„Mapa” w ${section === 'banner' ? 'nagłówku' : 'stopce'} otwiera mapę wydarzeń`, async ({ page }) => {
      await page.setViewportSize({ width: 900, height: 800 });
      await page.goto('/regulamin');
      const link = page.getByRole(section).getByRole('link', mapLink);
      await expect(link).toHaveAttribute('href', '/mapa');
      await link.click();
      await expect(page).toHaveURL(/\/mapa(?:[?#].*)?$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Mapa wydarzeń' })).toBeVisible();
      const header = page.getByRole('banner');
      await expect(header.getByRole('link', mapLink)).toHaveAttribute('aria-current', 'page');
      await expect(header.getByRole('link', { name: 'Dodaj wydarzenie' })).toBeInViewport({ ratio: 1 });
    });
  }

  test('na telefonie wybór mapy zamyka menu i wyróżnia bieżącą stronę', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/regulamin');
    const header = page.getByRole('banner');
    const toggle = header.getByRole('button', { name: 'Menu', exact: true });
    await expect(toggle).toBeInViewport({ ratio: 1 });
    await toggle.click();
    const link = header.getByRole('link', mapLink);
    await expect(link).toHaveAttribute('href', '/mapa');
    await link.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Mapa wydarzeń' })).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(link).toBeHidden();
    await toggle.click();
    await expect(link).toHaveAttribute('aria-current', 'page');
  });
});

test.describe('Mapa w menu administratora', () => {
  test.use({ storageState: storageStateFor('admin') });

  test('oba liczniki, mapa i konto mieszczą się w nagłówku', async ({ page, seed }) => {
    await page.route(/\/(organizer-requests|pending-events)\/stats\//, route => route.fulfill({ json: { pending: 123 } }));
    await page.goto('/regulamin');
    const header = page.getByRole('banner');
    const account = header.getByRole('button', { name: seed.users.admin.firstName });
    const badges = header.getByRole('link', { name: /123/ });
    for (const width of [1024, 1280, 1536]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(badges).toHaveCount(2);
      await expect(badges.first()).toBeInViewport({ ratio: 1 });
      await expect(badges.last()).toBeInViewport({ ratio: 1 });
      await expect(account).toBeInViewport({ ratio: 1 });
      await expect(header.getByRole('link', mapLink)).toBeInViewport({ ratio: 1 });
    }
  });
});
