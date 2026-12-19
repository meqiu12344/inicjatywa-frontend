import { E2E, storageStateFor } from '../support/env';
import { expect, loginViaUi, test } from '../support/fixtures';
import { Mailbox } from '../support/mailbox';

test.skip(!E2E.isLocal, 'Konta i wnioski wyłącznie w lokalnej bazie testowej.');

test('Nowa redakcja poznaje zasady, kontakt i drogę do rejestracji', async ({ page }) => {
  await page.goto('/dla-mediow');
  const hub = page.locator('.press-hub');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(hub.getByRole('heading', { name: 'Jak uzyskać dostęp?' })).toBeVisible();
  await expect(hub.getByRole('link', { name: 'media@inicjatywakatolicka.pl' }))
    .toHaveAttribute('href', 'mailto:media@inicjatywakatolicka.pl');
  await hub.getByText('Co zawiera przykładowy pakiet radiowy?').click();
  await expect(hub.getByText(/Do zapowiedzi koncertu/)).toBeVisible();
  await expect(hub.getByRole('searchbox')).toHaveCount(0);
  await hub.getByRole('link', { name: 'Utwórz konto' }).click();
  await expect(page).toHaveURL(/\/dla-mediow\/rejestracja/);
});

test('Partner otwiera bibliotekę z menu konta i z menu mobilnego', async ({ api, page, mailbox, seed }) => {
  const reader = await api.register('pressmenu');
  const mail = await mailbox.waitFor(reader.email, { subject: /Potwierdź adres e-mail/ });
  await page.goto(Mailbox.link(mail, /\/verify-email\//));
  const { access } = await api.post('/api/press/access/', {
    full_name: 'Ewa Testowa', newsroom: 'Redakcja testowa', portfolio: 'https://example.com/ewa',
    motivation: 'Zapowiedzi wydarzeń',
  }, reader);
  await api.post(`/api/press/admin/access/${access.id}/decision/`, { status: 'approved' }, seed.users.admin);

  await loginViaUi(page, reader, '/regulamin');
  const header = page.getByRole('banner');
  const entry = header.getByRole('link', { name: 'Strefa prasowa', exact: true });
  const library = page.getByRole('searchbox', { name: 'Szukaj materiałów' });
  await header.getByRole('button', { name: 'Test', exact: true }).focus();
  await entry.click();
  await expect(page).toHaveURL('/dla-mediow');
  await expect(library).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/regulamin');
  const menu = header.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  await entry.click();
  await expect(page).toHaveURL('/dla-mediow');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(library).toBeVisible();
});

test.describe('Skrót z panelu organizatora', () => {
  test.use({ storageState: storageStateFor('organizer') });
  test('Moje wydarzenia prowadzą do własnych zgłoszeń prasowych', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/moje-wydarzenia');
    const shortcut = page.getByRole('link', { name: 'Moje materiały prasowe' });
    await expect(shortcut).toBeInViewport();
    await shortcut.click();
    await expect(page).toHaveURL('/dla-mediow?pressTab=mine');
    await expect(page.getByRole('heading', { name: 'Moje zgłoszenia', exact: true })).toBeVisible();
  });
});
