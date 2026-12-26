import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

const simulation = process.env.E2E_TICKET_SALES === 'simulation';
test.skip(!E2E.isLocal, 'Wyłącznie lokalne konta i przykładowe zamówienia.');

const upcoming = (page: Page) => page.getByRole('navigation', { name: 'Widok biletów' })
  .getByRole('button', { name: /^Nadchodzące i trwające\s+1$/ });

async function checkPaidTicket(page: Page, code: string) {
  await expect(page.getByRole('heading', { level: 1, name: 'Podgląd biletu' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Kod QR biletu' })).toBeVisible();
  // Do komunikatów asercji nie przekazujemy wartości kodu.
  await expect.poll(async () => (await page.getByRole('main').innerText()).includes(code)).toBe(true);
}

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
    test.skip(simulation, 'Lokalna konfiguracja z wyłączoną sprzedażą');
    const buyer = seed.users.user;
    const url = `/api/tickets/event/${seed.events.tickets.id}/`;
    const catalog = await api.get(url + 'types/');
    expect(catalog.checkout_enabled).toBe(false);
    expect(catalog.checkout_mode).toBe('disabled');
    const type = catalog.ticket_types[0];
    const cents = Math.round(Number(type.price) * 100);
    expect(cents).toBe(3000);
    expect(type.quantity_available).toBeGreaterThan(0);
    const response = await api.request.post(url + 'checkout/', {
      headers: { Authorization: `Bearer ${await api.token(buyer)}` },
      data: {
        email: buyer.email, first_name: buyer.firstName, last_name: buyer.lastName,
        checkout_key: randomUUID(), expected_total_cents: cents,
        items: [{ ticket_type_id: type.id, quantity: 1, expected_unit_price_cents: cents }],
      },
    });
    expect(response.status()).toBe(503);
    expect((await response.json()).message).toBe('Zakup biletów jest tymczasowo wyłączony.');
    expect((await api.get(url + 'types/')).ticket_types[0].quantity_available)
      .toBe(catalog.ticket_types[0].quantity_available);
  });

  test('strona sukcesu czeka na potwierdzenie zamówienia z serwera', async ({ page, seed }) => {
    const success = page.getByRole('heading', { name: 'Zakup udany!' });
    await page.goto('/bilety/zakup/sukces');
    await expect(page.getByRole('heading', { name: /Brakuje poprawnego numeru zamówienia/ })).toBeVisible();
    await expect(success).toHaveCount(0);

    const number = 'TKT-E2E-PENDING';
    await page.route(`**/api/tickets/order/${number}/?buyer=1`, route => route.fulfill({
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
    await expect(upcoming(page)).toBeVisible();
    await expect(upcoming(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { level: 3, name: seed.events.tickets.title })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pobierz bilet' })).toBeVisible();

    await page.getByRole('button', { name: /^Historia 0/ }).click();
    await expect(page.getByRole('heading', { level: 3, name: seed.events.tickets.title })).toHaveCount(0);
  });

  test('strona wydarzenia prowadzi do posiadanego biletu', async ({ page, seed }) => {
    await page.goto(`/wydarzenia/${seed.events.tickets.slug}`);
    await expect(page.getByText(/Ważne bilety ·/)).toContainText(/Ważne bilety ·\s*1$/);
    await page.getByRole('link', { name: 'Otwórz moje bilety' }).click();
    await expect(page).toHaveURL('/moje-bilety');
    await expect(upcoming(page)).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: seed.events.tickets.title })).toBeVisible();
    await page.getByRole('link', { name: 'Szczegóły biletu' }).click();
    await checkPaidTicket(page, seed.tickets.ticketCode);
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

  test('błąd pobierania biletów nie udaje pustej historii', async ({ page, seed }) => {
    await page.route('**/api/tickets/my/?history=1', route => route.fulfill({ status: 500, json: {} }));
    await page.goto('/moje-bilety');
    await expect(page.getByText('Nie udało się pobrać biletów.')).toBeVisible();
    await expect(page.getByText('Brak biletów', { exact: true })).toHaveCount(0);
    await page.unroute('**/api/tickets/my/?history=1');
    await page.getByRole('button', { name: 'Spróbuj ponownie' }).click();
    await expect(upcoming(page)).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: seed.events.tickets.title })).toBeVisible();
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
    await checkPaidTicket(page, seed.tickets.ticketCode);

    await page.goto(`/bilety/zamowienie/${seed.tickets.orderNumber}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Szczegóły zamówienia' })).toBeVisible();
    await expect(page.getByText(seed.tickets.orderNumber).first()).toBeVisible();
    // Starszy bilet z seed_e2e nie ma identyfikatora płatności. Sam status paid nie wystarcza do zwrotu.
    await expect(page.getByText('Płatność potwierdzona')).toBeVisible();
    await expect(page.getByRole('link', { name: /Zgłoś zwrot|Zwróć zamówienie/ })).toHaveCount(0);
  });

  test.describe('Poza Polską', () => {
    test.use({ timezoneId: 'America/New_York' });

    test('decyzja serwera i godzina warszawska obowiązują za granicą', async ({ page, seed }) => {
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
    });
  });
});

test.describe('Bilety — dostęp', () => {
  test.describe('inny zalogowany użytkownik', () => {
    test.use({ storageState: storageStateFor('organizer') });

    test('nie widzi cudzego biletu ani zamówienia', async ({ page, seed, api }) => {
      const headers = { Authorization: `Bearer ${await api.token(seed.users.organizer)}` };
      const ticket = `/api/tickets/ticket/${seed.tickets.ticketCode}/`;
      const order = `/api/tickets/order/${seed.tickets.orderNumber}/`;
      const privateValues = [seed.tickets.ticketCode, seed.tickets.orderNumber, seed.users.user.email, seed.users.user.lastName];
      const containsPrivateData = (text: string) => privateValues.some(value => text.includes(value));
      for (const [url, status] of [[ticket, 403], [order, 403], [order + '?buyer=1', 404]] as const) {
        const denied = await api.request.get(url, { headers });
        expect(denied.status()).toBe(status);
        expect(containsPrivateData(await denied.text())).toBe(false);
      }
      const main = page.getByRole('main');
      await page.goto(`/bilety/${seed.tickets.ticketCode}`);
      await expect(main.getByText('Nie znaleziono biletu.')).toBeVisible();
      expect(containsPrivateData(await main.innerText())).toBe(false);
      await expect(main.getByRole('img', { name: 'Kod QR biletu' })).toHaveCount(0);

      await page.goto(`/bilety/zamowienie/${seed.tickets.orderNumber}`);
      await expect(page.getByRole('heading', { level: 1, name: 'Szczegóły zamówienia' })).toBeVisible();
      await expect(main.getByRole('alert')).toContainText('Nie udało się pobrać zamówienia.');
      await expect(page.getByRole('link', { name: /Zgłoś zwrot|Zwróć zamówienie/ })).toHaveCount(0);
      expect(containsPrivateData(await main.innerText())).toBe(false);
      await expect(main.getByRole('link', { name: 'Szczegóły biletu' })).toHaveCount(0);
    });
  });

  test('gość nie pobiera biletu ani zamówienia i wraca do logowania', async ({ page, api, seed }) => {
    const ticket = `/api/tickets/ticket/${seed.tickets.ticketCode}/`;
    const order = `/api/tickets/order/${seed.tickets.orderNumber}/`;
    for (const url of [ticket, order, order + '?buyer=1']) {
      const response = await api.request.get(url);
      expect(response.status()).toBe(401);
    }
    const main = page.getByRole('main');
    for (const target of [`/bilety/${seed.tickets.ticketCode}`, `/bilety/zamowienie/${seed.tickets.orderNumber}`]) {
      await page.goto(target);
      await page.waitForURL(url => url.pathname === '/logowanie');
      await expect(main.getByLabel('E-mail lub nazwa użytkownika')).toBeVisible();
      expect(new URL(page.url()).searchParams.get('redirect') === target).toBe(true);
      await expect(main.getByRole('img', { name: 'Kod QR biletu' })).toHaveCount(0);
      const content = await main.innerText();
      expect([seed.tickets.ticketCode, seed.tickets.orderNumber, seed.users.user.email]
        .some(value => content.includes(value))).toBe(false);
    }
  });
});

test.describe('Bilety — organizator', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('podział kwot odróżnia saldo brutto, prowizję IK i niepotwierdzoną wypłatę', async ({ page, seed }) => {
    const id = seed.events.tickets.id;
    const amounts = {
      gross_cents: 20_000, refunded_cents: 0, after_refunds_cents: 20_000,
      lost_dispute_cents: 0, after_disputes_cents: 20_000, fee_cents: 2_000,
      charged_fee_cents: null, fee_returned_cents: null, stripe_cost_cents: null, stripe_refunded_cents: null,
    };
    await page.route(`**/api/tickets/organizer/event/${id}/orders/?page=1`, route => route.fulfill({ json: {
      total: 1, page: 1, pages: 1, page_size: 25, event_title: seed.events.tickets.title,
      settlement: { ...amounts, orders: 1, unchecked: 1, disputed: 0, in_progress: 0, review: 0 },
      orders: [{ order_number: 'TKT-PLN', status: 'paid', subtotal: '200', total: '200',
        created_at: '2026-12-01T10:00:00+01:00', service_fee: '0',
        settlement: { ...amounts, review: false, disputed: false, in_progress: false, checked_at: null },
        tickets: [{ id: 1, status: 'valid', ticket_type: { name: 'Normalny', price: '200.00' } }] }],
    } }));
    await page.goto(`/bilety/organizator/zarzadzaj/${id}/zamowienia`);
    const summary = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Rozliczenie sprzedaży' }) });
    const amount = (name: string) => summary.getByText(name, { exact: true }).locator('..').locator('dd');
    await expect(amount('Sprzedaż brutto')).toHaveText('200,00 zł');
    await expect(amount('Saldo po zwrotach i sporach')).toHaveText('200,00 zł');
    await expect(amount('Prowizja IK naliczona')).toHaveText('20,00 zł');
    await expect(amount('Prowizja IK pobrana przez Stripe')).toHaveText('Do uzgodnienia');
    await expect(amount('Opłaty Stripe za płatności')).toHaveText('Brak pełnych danych');
    await expect(summary).toContainText('Saldo pokazujemy przed potrąceniem prowizji i kosztów płatności.');
    await expect(page.getByText('Oczekuje na uzgodnienie ze Stripe.')).toBeVisible();
    await expect(page.getByText(/180,00\s*zł/)).toHaveCount(0);
  });

  test('zarządzanie biletami pokazuje typ biletu i sprzedaż', async ({ page, seed }) => {
    await page.goto(`/bilety/organizator/zarzadzaj/${seed.events.tickets.id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Zarządzanie biletami' })).toBeVisible();
    await expect(page.getByText(seed.tickets.typeName, { exact: true })).toBeVisible();
    // Równoległy scenariusz symulacji na tym samym wydarzeniu może właśnie opłacać dwa bilety.
    const inventory = page.getByRole('region', { name: 'Dostępność biletów' });
    const sold = inventory.getByText('Sprzedane', { exact: true }).locator('..').locator('dd');
    await expect(sold).toHaveText(simulation ? /^[1-9]\d*$/ : '1');

    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'GET' &&
        r.url().endsWith(`/api/tickets/organizer/event/${seed.events.tickets.id}/orders/?page=1`)),
      page.getByRole('link', { name: 'Zobacz zamówienia' }).click(),
    ]);
    expect(response.status()).toBe(200);
    const data = await response.json();
    const order = data.orders.find((row: { order_number: string }) => row.order_number === seed.tickets.orderNumber);
    expect(Boolean(order)).toBe(true);
    expect(order.status).toBe('paid');
    expect(order.tickets.length).toBe(1);
    expect(order.tickets[0].ticket_type.name).toBe(seed.tickets.typeName);
    expect(order.tickets[0].status).toBe('valid');
    // Nawet właściciel wydarzenia nie powinien otrzymać kodu wejścia klienta z API.
    const payload = JSON.stringify(data);
    expect(/"(ticket_code|qr_code|attendee_email|attendee_name|email)"\s*:/.test(payload)).toBe(false);
    expect(payload.includes(seed.tickets.ticketCode)).toBe(false);
    expect(payload.includes(seed.users.user.email)).toBe(false);
    await expect(page.getByRole('heading', { level: 1, name: 'Zamówienia i bilety' })).toBeVisible();
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: `Wszystkie zamówienia (${data.total})` })).toBeVisible();
    await expect.poll(async () => (await main.innerText()).includes(seed.tickets.orderNumber)).toBe(true);
    await expect(main.getByText(seed.tickets.typeName, { exact: true }).first()).toBeVisible();
    await expect(main.getByText('Ważny', { exact: true }).first()).toBeVisible();
    await expect(main.getByRole('img', { name: 'Kod QR biletu' })).toHaveCount(0);
    expect((await main.innerHTML()).includes(seed.tickets.ticketCode)).toBe(false);
    expect((await main.innerText()).includes(seed.users.user.email)).toBe(false);
  });
});
