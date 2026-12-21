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

    await page.getByRole('button', { name: /^Historia 0/ }).click();
    await expect(page.getByRole('heading', { level: 3, name: seed.events.tickets.title })).toHaveCount(0);
  });

  test('strona wydarzenia prowadzi do posiadanego biletu', async ({ page, seed }) => {
    await page.goto(`/wydarzenia/${seed.events.tickets.slug}`);
    await page.getByRole('link', { name: 'Zobacz bilet' }).click();
    await expect(page).toHaveURL(/\/(bilety|moje-bilety)/);
    await expect(page.getByText(seed.tickets.ticketCode).first()).toBeVisible();
  });

  test('historia pokazuje wykorzystanie biletu bez kodu QR', async ({ page, seed }) => {
    const ticket = {
      id: 8, ticket_code: 'USED-123', order_number: 'TKT-USED', order_status: 'paid', status: 'used',
      event: { ...seed.events.tickets, start_date: '2025-02-20T14:00:00+01:00' },
      ticket_type: { name: 'Normalny' }, used_at: '2025-02-20T13:48:00+01:00',
      purchase_date: '2025-01-01T10:00:00+01:00', can_refund: false, qr_code: 'stale',
    };
    await page.route('**/api/tickets/my/?history=1', route => route.fulfill({ json: [ticket] }));
    await page.route('**/api/tickets/ticket/USED-123/', route => route.fulfill({ json: ticket }));
    await page.goto('/moje-bilety');
    await page.getByRole('button', { name: /^Historia 1/ }).click();
    await expect(page.getByText('Wykorzystany', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Kod QR|Pobierz bilet/ })).toHaveCount(0);
    await page.getByRole('link', { name: 'Szczegóły biletu' }).click();
    await expect(page.getByText('Bilet wykorzystany')).toBeVisible();
    await expect(page.getByText(/Wejście.*13:48/)).toBeVisible();
    await expect(page.getByRole('img', { name: 'Kod QR biletu' })).toHaveCount(0);
  });

  test('błąd pobierania biletów nie udaje pustej historii', async ({ page }) => {
    await page.route('**/api/tickets/my/?history=1', route => route.fulfill({ status: 500, json: {} }));
    await page.goto('/moje-bilety');
    await expect(page.getByText('Nie udało się pobrać biletów.')).toBeVisible();
    await expect(page.getByText('Brak biletów', { exact: true })).toHaveCount(0);
    await page.unroute('**/api/tickets/my/?history=1');
    await page.getByRole('button', { name: 'Spróbuj ponownie' }).click();
    await expect(page.getByRole('button', { name: /^Nadchodzące 1/ })).toBeVisible();
  });

  test('anulowanie rezerwacji i kontrola oczekującej płatności', async ({ page, seed }) => {
    let order = {
      order_number: 'TKT-TEST-ORDER', status: 'pending', total: '199.00', tickets: [], event: seed.events.tickets,
      expires_at: new Date(Date.now() + 180000).toISOString(), can_cancel: true, payment_review: false,
    };
    await page.route('**/api/tickets/order/TKT-TEST-ORDER/', route => route.fulfill({ json: order }));
    await page.route('**/api/tickets/order/TKT-TEST-ORDER/cancel/', route => {
      expect(route.request().method()).toBe('POST');
      order = { ...order, status: 'cancelled', can_cancel: false };
      return route.fulfill({ json: { status: order.status } });
    });
    await page.goto('/bilety/zamowienie/TKT-TEST-ORDER');
    await page.getByRole('button', { name: 'Anuluj zamówienie' }).click();
    await page.getByRole('button', { name: 'Potwierdź anulowanie' }).click();
    await expect(page.getByText('Zamówienie anulowane', { exact: true })).toBeVisible();
    order = { ...order, status: 'pending', payment_review: true };
    await page.reload();
    await expect(page.getByText(/Płatność wymaga wyjaśnienia/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Wznów płatność|Anuluj zamówienie/ })).toHaveCount(0);
  });

  test('podgląd biletu i szczegóły zamówienia', async ({ page, seed }) => {
    await page.goto(`/bilety/${seed.tickets.ticketCode}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Podgląd biletu' })).toBeVisible();
    await expect(page.getByText(seed.tickets.ticketCode).first()).toBeVisible();

    await page.goto(`/bilety/zamowienie/${seed.tickets.orderNumber}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Szczegóły zamówienia' })).toBeVisible();
    await expect(page.getByText(seed.tickets.orderNumber).first()).toBeVisible();
    // Starszy bilet z seed_e2e nie ma identyfikatora płatności. Sam status paid nie wystarcza do zwrotu.
    await expect(page.getByText('Płatność potwierdzona')).toBeVisible();
    await expect(page.getByRole('link', { name: /Zgłoś zwrot|Zwróć zamówienie/ })).toHaveCount(0);
  });

  test('decyzja serwera i godzina warszawska obowiązują za granicą', async ({ browser, seed }) => {
    const context = await browser.newContext({ baseURL: E2E.baseURL, storageState: storageStateFor('user'), timezoneId: 'America/New_York' });
    try {
      const page = await context.newPage();
      const order_number = 'TKT-E2E-DATE';
      let can_refund = false;
      await page.route(`**/api/tickets/order/${order_number}/`, route => route.fulfill({ json: {
        order_number, status: 'paid', total: '60.00', tickets: [{ status: 'valid', ticket_code: 'abc', ticket_type: { name: 'Ulgowy' } }],
        event: { ...seed.events.tickets, start_date: '2099-01-02T18:00:00+01:00' },
        can_refund, refund_deadline: '2099-01-01T18:00:00+01:00',
      } }));
      await page.goto(`/bilety/zamowienie/${order_number}`);
      await expect(page.getByText('Płatność potwierdzona')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Zgłoś zwrot' })).toHaveCount(0);
      can_refund = true;
      await page.reload();
      await expect(page.getByRole('link', { name: 'Zgłoś zwrot' })).toBeVisible();
      await expect(page.getByText(/Zgłoś zwrot przed.*18:00.*czas polski/)).toBeVisible();
    } finally {
      await context.close();
    }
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

  test('podział kwot rozróżnia prowizję IK i szacunek przed wypłatą', async ({ page, seed }) => {
    const id = seed.events.tickets.id;
    await page.route(`**/api/tickets/organizer/event/${id}/orders/`, route => route.fulfill({ json: {
      total: 1, orders: [{ order_number: 'TKT-PLN', status: 'paid', subtotal: '200', total: '200',
        service_fee: '0', platform_fee: '20', organizer_payout: '180', tickets: [] }],
    } }));
    await page.goto(`/bilety/organizator/zarzadzaj/${id}/zamowienia`);
    await expect(page.getByText('Prowizja IK').locator('..')).toContainText('20,00');
    await expect(page.getByText('Szacowana kwota dla organizatora').locator('..')).toContainText('180,00');
  });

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
