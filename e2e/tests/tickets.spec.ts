import { randomUUID } from 'node:crypto';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

const simulation = process.env.E2E_TICKET_SALES === 'simulation';

// Seed: wydarzenie „tickets” (bilety przez platformę, typ „Normalny” 30 zł) i opłacone zamówienie e2e_user.

test.describe('Bilety — kupujący', () => {
  test.use({ storageState: storageStateFor('user') });

  test('zakup przez platformę jest obecnie wyłączony', async ({ page, seed }) => {
    test.skip(simulation, 'Osobny przebieg z aktywną symulacją');
    await page.goto(`/wydarzenia/${seed.events.tickets.slug}`);
    await expect(page.getByText(/Zakup chwilowo wyłączony.*30,00\s*zł/)).toBeVisible();
    await expect(page.getByText('Zakup biletów przez platformę jest chwilowo wyłączony.')).toBeVisible();

    await page.goto(`/bilety/zakup/${seed.events.tickets.id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Bilety na wydarzenie' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: seed.events.tickets.title })).toBeVisible();
    await expect(page.getByText('Zakup biletów jest tymczasowo wyłączony do czasu weryfikacji tej funkcji.')).toBeVisible();
    await expect(page.getByText(/30,00\s*zł/).first()).toBeVisible();
    await expect(page.getByRole('spinbutton')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Przejdź do podsumowania' })).toHaveCount(0);

    // Także stary link do finalizacji nie powinien otworzyć płatności.
    await page.goto(`/bilety/zakup/${seed.events.tickets.id}/finalizuj`);
    await expect(page.getByText(/Zakup biletów jest tymczasowo wyłączony/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Przejdź do (symulacji )?płatności/ })).toHaveCount(0);
  });

  test('serwer blokuje zakup przy wyłączonej sprzedaży nawet z poprawnym koszykiem', async ({ api, seed }) => {
    test.skip(!E2E.isLocal || simulation, 'Lokalna konfiguracja z wyłączoną sprzedażą');
    const buyer = seed.users.user;
    const url = `/api/tickets/event/${seed.events.tickets.id}/`;
    const catalog = await api.get(url + 'types/');
    expect(catalog.checkout_enabled).toBe(false);
    expect(catalog.checkout_mode).toBe('disabled');
    const response = await api.request.post(url + 'checkout/', {
      headers: { Authorization: `Bearer ${await api.token(buyer)}` },
      data: {
        email: buyer.email, first_name: buyer.firstName, last_name: buyer.lastName,
        checkout_key: randomUUID(), items: [{ ticket_type_id: catalog.ticket_types[0].id, quantity: 1 }],
      },
    });
    expect(response.status()).toBe(503);
    expect((await api.get(url + 'types/')).ticket_types[0].quantity_available)
      .toBe(catalog.ticket_types[0].quantity_available);
  });

  test('strona sukcesu czeka na potwierdzenie zamówienia z serwera', async ({ page, seed }) => {
    const success = page.getByRole('heading', { name: 'Zakup udany!' });
    await page.goto('/bilety/zakup/sukces');
    await expect(page.getByRole('heading', { name: /Brakuje poprawnego numeru zamówienia/ })).toBeVisible();
    await expect(success).toHaveCount(0);

    const number = 'TKT-E2E-PENDING';
    await page.route(`**/api/tickets/order/${number}/`, route => route.fulfill({
      json: { order_number: number, event: seed.events.tickets, status: 'pending' },
    }));
    await page.goto(`/bilety/zakup/sukces?order_number=${number}`);
    await expect(page.getByRole('heading', { name: /Czekamy na potwierdzenie płatności/ })).toBeVisible();
    await expect(success).toHaveCount(0);

    // Odwrotny przypadek – wejście na stronę anulowania nie cofa zapłaconego wcześniej zamówienia.
    await page.goto(`/bilety/zakup/anulowano?order_number=${seed.tickets.orderNumber}`);
    await expect(success).toBeVisible();
    await expect(page.getByRole('button', { name: 'Anuluj zamówienie' })).toHaveCount(0);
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
    await expect(page.getByRole('link', { name: /Zgłoś zwrot|Zwróć zamówienie/ })).toBeVisible();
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
      await expect(page.getByRole('link', { name: /Zgłoś zwrot|Zwróć zamówienie/ })).toHaveCount(0);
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
    // Równoległy scenariusz symulacji na tym samym wydarzeniu może właśnie opłacać dwa bilety.
    await expect(page.getByText(simulation ? /Sprzedane\s*[1-9]/ : /Sprzedane\s*1\b/).first()).toBeVisible();

    await page.getByRole('link', { name: 'Zobacz zamówienia' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Zamówienia biletów' })).toBeVisible();
    await expect(page.getByText(seed.tickets.orderNumber)).toBeVisible();
    await expect(page.getByText(seed.tickets.ticketCode)).toBeVisible();
  });
});
