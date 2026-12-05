import { storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

// Seed: wydarzenie „tickets” (bilety przez platformę, typ „Normalny” 30 zł) i opłacone zamówienie e2e_user.

test.describe('Bilety — kupujący', () => {
  test.use({ storageState: storageStateFor('user') });

  test('zakup przez platformę jest obecnie wyłączony', async ({ page, seed }) => {
    // Stan na 2026-12: sprzedaż biletów przez platformę wyłączona do czasu weryfikacji funkcji.
    // Gdy zostanie włączona, ten test trzeba zastąpić testem zakupu (do przekierowania na Stripe).
    await page.goto(`/wydarzenia/${seed.events.tickets.slug}`);
    await expect(page.getByText(/Zakup chwilowo wyłączony.*30,00\s*zł/)).toBeVisible();
    await expect(page.getByText('Zakup biletów przez platformę jest chwilowo wyłączony.')).toBeVisible();

    await page.goto(`/bilety/zakup/${seed.events.tickets.id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Bilety na wydarzenie' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: seed.events.tickets.title })).toBeVisible();
    await expect(page.getByText('Zakup biletów jest tymczasowo wyłączony do czasu weryfikacji tej funkcji.')).toBeVisible();
    await expect(page.getByText(/30,00\s*zł/).first()).toBeVisible();
    await expect(page.getByRole('spinbutton')).toBeDisabled();
  });

  test('„Moje bilety” pokazuje opłacony bilet', async ({ page, seed }) => {
    await page.goto('/moje-bilety');
    await expect(page.getByRole('button', { name: /^Nadchodzące 1/ })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: seed.events.tickets.title })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pobierz bilet' })).toBeVisible();

    await page.getByRole('button', { name: /^Przeszłe 0/ }).click();
    await expect(page.getByRole('heading', { level: 3, name: seed.events.tickets.title })).toHaveCount(0);
  });

  test('strona wydarzenia prowadzi do posiadanego biletu', async ({ page, seed }) => {
    await page.goto(`/wydarzenia/${seed.events.tickets.slug}`);
    await page.getByRole('link', { name: 'Zobacz bilet' }).click();
    await expect(page).toHaveURL(/\/(bilety|moje-bilety)/);
    await expect(page.getByText(seed.tickets.ticketCode).first()).toBeVisible();
  });

  test('podgląd biletu i szczegóły zamówienia', async ({ page, seed }) => {
    await page.goto(`/bilety/${seed.tickets.ticketCode}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Podgląd biletu' })).toBeVisible();
    await expect(page.getByText(seed.tickets.ticketCode).first()).toBeVisible();

    await page.goto(`/bilety/zamowienie/${seed.tickets.orderNumber}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Szczegóły zamówienia' })).toBeVisible();
    await expect(page.getByText(seed.tickets.orderNumber).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Zgłoś zwrot' })).toBeVisible();
  });
});

test.describe('Bilety — dostęp', () => {
  test.describe('inny zalogowany użytkownik', () => {
    test.use({ storageState: storageStateFor('organizer') });

    test('nie widzi cudzego biletu ani zamówienia', async ({ page, seed }) => {
      await page.goto(`/bilety/${seed.tickets.ticketCode}`);
      await expect(page.getByRole('main').getByText('Nie znaleziono biletu.')).toBeVisible();
      await expect(page.getByRole('main').getByText(seed.users.user.lastName)).toHaveCount(0);

      await page.goto(`/bilety/zamowienie/${seed.tickets.orderNumber}`);
      await expect(page.getByRole('heading', { level: 1, name: 'Szczegóły zamówienia' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Zgłoś zwrot' })).toHaveCount(0);
      await expect(page.getByRole('main').getByText(seed.tickets.orderNumber)).toHaveCount(0);
    });
  });

  test('API biletu wymaga zalogowania', async ({ api, seed }) => {
    const response = await api.request.get(`/api/tickets/ticket/${seed.tickets.ticketCode}/`);
    expect(response.status()).toBe(401);
  });
});

test.describe('Bilety — organizator', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('zarządzanie biletami pokazuje typ biletu i sprzedaż', async ({ page, seed }) => {
    await page.goto(`/bilety/organizator/zarzadzaj/${seed.events.tickets.id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Zarządzanie biletami' })).toBeVisible();
    await expect(page.getByText(seed.tickets.typeName, { exact: true })).toBeVisible();
    await expect(page.getByText(/Sprzedane\s*1/).first()).toBeVisible();

    await page.getByRole('link', { name: 'Zobacz zamówienia' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Zamówienia biletów' })).toBeVisible();
    await expect(page.getByText(seed.tickets.orderNumber)).toBeVisible();
    await expect(page.getByText(seed.tickets.ticketCode)).toBeVisible();
  });
});
