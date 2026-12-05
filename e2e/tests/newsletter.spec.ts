import { Page } from '@playwright/test';
import { uniqueSuffix } from '../support/api';
import { expect, test } from '../support/fixtures';
import { Mailbox } from '../support/mailbox';

async function subscribe(page: Page, mailbox: Mailbox): Promise<{ email: string; token: string }> {
  const email = `subskrybent.${uniqueSuffix()}@e2e.test`;
  await page.goto('/newsletter');
  await page.getByRole('main').getByRole('textbox', { name: 'twoj@email.pl' }).fill(email);
  await page.getByRole('main').getByRole('button', { name: 'Zapisz się' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Prawie gotowe!' })).toBeVisible();
  await expect(page.getByRole('main').getByText(email)).toBeVisible();

  const mail = await mailbox.waitFor(email);
  const link = Mailbox.link(mail, /\/newsletter\/potwierdz\/[0-9a-f]+/);
  return { email, token: link.split('/').pop()! };
}

test.describe('Newsletter', () => {
  test('zapis → mail z linkiem → potwierdzenie', async ({ page, mailbox }) => {
    const { email, token } = await subscribe(page, mailbox);
    await page.goto(`/newsletter/potwierdz/${token}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Subskrypcja potwierdzona!' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
  });

  test('zarządzanie preferencjami zapisuje wybory (gość z linku w mailu)', async ({ page, mailbox }) => {
    // Regresja: PUT idzie jako POST + X-HTTP-Method-Override, a middleware zamienia metodę tylko
    // z nagłówkiem Bearer — niezalogowany subskrybent dostawał 405 i nic się nie zapisywało.
    const { token } = await subscribe(page, mailbox);
    await page.goto(`/newsletter/potwierdz/${token}`);
    await page.goto(`/newsletter/zarzadzaj/${token}`);
    await expect(page.getByRole('heading', { level: 1, name: /Zarz.dzaj subskrypcj/ })).toBeVisible();

    await page.getByRole('group', { name: 'Dla kogo?' }).getByRole('button', { name: 'Młodzież' }).click();
    await page.getByRole('group', { name: 'Rodzaj wydarzenia' }).getByRole('button', { name: 'Koncert' }).click();
    await page.getByRole('button', { name: 'Zapisz preferencje' }).click();
    await expect(page.getByText('Zmiany zostały zapisane')).toBeVisible();

    await page.reload();
    await expect(page.getByRole('group', { name: 'Dla kogo?' }).getByRole('button', { name: 'Młodzież' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('group', { name: 'Rodzaj wydarzenia' }).getByRole('button', { name: 'Koncert' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('wypisanie przyciskiem na stronie zarządzania', async ({ page, mailbox }) => {
    const { token } = await subscribe(page, mailbox);
    await page.goto(`/newsletter/potwierdz/${token}`);
    await page.goto(`/newsletter/zarzadzaj/${token}`);
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Wypisz mnie z newslettera' }).click();
    await expect(page.getByText(/Wypisano z newslettera/).first()).toBeVisible();
  });

  test('link wypisania z maila wymaga potwierdzenia', async ({ page, mailbox, api }) => {
    const { email, token } = await subscribe(page, mailbox);
    await page.goto(`/newsletter/potwierdz/${token}`);

    // Samo otwarcie linku (jak robią skanery linków w poczcie) nie może wypisać.
    await page.goto(`/newsletter/wypisz/${token}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Wypisać Cię z newslettera?' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect((await api.get<{ is_active: boolean }>(`/api/newsletter/manage/${token}/`)).is_active).toBe(true);
    await expect(page.getByRole('link', { name: 'Zmień preferencje zamiast wypisywać się' }))
      .toHaveAttribute('href', `/newsletter/zarzadzaj/${token}`);

    await page.getByRole('button', { name: 'Tak, wypisz mnie' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Wypisano Cię z newslettera' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
    expect((await api.get<{ is_active: boolean }>(`/api/newsletter/manage/${token}/`)).is_active).toBe(false);
    await expect(page.getByRole('link', { name: 'Zapisz się ponownie' })).toBeVisible();
  });

  test('nieprawidłowy link potwierdzający', async ({ page }) => {
    await page.goto('/newsletter/potwierdz/niepoprawny-token-e2e');
    await expect(page.getByRole('heading', { level: 1, name: 'Potwierdzenie nie powiodło się' })).toBeVisible();
    await page.getByRole('link', { name: 'Zapisz się ponownie' }).click();
    await expect(page).toHaveURL(/\/newsletter$/);
  });

  test('archiwum: lista i treść wydania', async ({ page, seed }) => {
    await page.goto('/newsletter/archiwum');
    await page.getByRole('heading', { level: 3, name: seed.newsletter.archiveTitle }).click();
    await expect(page.getByRole('heading', { level: 1, name: seed.newsletter.archiveTitle })).toBeVisible();
    await expect(page.getByText('Treść archiwalnego newslettera testowego.')).toBeVisible();
    await page.getByRole('link', { name: 'Wróć do archiwum' }).click();
    await expect(page).toHaveURL(/\/newsletter\/archiwum$/);
  });

  test('stary adres /newsletter/archive przekierowuje do archiwum', async ({ page }) => {
    await page.goto('/newsletter/archive');
    await expect(page).toHaveURL(/\/newsletter\/archiwum/);
  });

  test('formularz w stopce zapisuje do newslettera', async ({ page, mailbox }) => {
    const email = `stopka.${uniqueSuffix()}@e2e.test`;
    await page.goto('/regulamin');
    const footer = page.getByRole('contentinfo');
    await footer.getByRole('textbox').fill(email);
    await footer.getByRole('button', { name: 'Zapisz się' }).click();
    await mailbox.waitFor(email);
  });
});
