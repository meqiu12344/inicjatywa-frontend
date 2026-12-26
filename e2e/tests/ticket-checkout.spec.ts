import { storageStateFor, E2E } from '../support/env';
import { expect, test } from '../support/fixtures';

test.beforeEach(async ({ page }) => {
  // Późniejsze atrapy mają pierwszeństwo. Inne adresy Stripe nie wychodzą do sieci.
  await page.route(url => url.hostname === 'stripe.com' || url.hostname.endsWith('.stripe.com'), route => route.abort());
});

test.describe('Bilety ze Stripe – lokalne odpowiedzi testowe', () => {
  test.skip(!E2E.isLocal || process.env.E2E_TICKET_SALES !== 'simulation', 'Tylko lokalny frontend testowy');
  test.use({ storageState: storageStateFor('organizer') });

  const purchaseTerms = {
    version: 'IK-B2', revision: 'a'.repeat(64), title: 'Warsztaty', support: 'portal@example.org',
    starts_at: '2030-10-10T12:00:00Z', ends_at: null, participation: 'Stacjonarne',
    refund_before: '2030-10-09T12:00:00Z', refund_open: true,
    sections: [{ heading: 'Zwroty', text: 'Warunki zwrotu' }],
    seller: { kind: 'business', registration: 'Rejestr', name: 'Firma', phone: '123456789',
      email: 'bilety@example.org', address: 'Adres', complaints_address: 'Adres', withdrawal: 'Odstąpienie' },
  };

  test('wpłata po zwolnieniu miejsca nie zachęca do ponownego zakupu', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const number = 'TKT-TEST-LATE';
    const order = {
      order_number: number, status: 'expired', late_payment_review: true, late_payment_resolved: false,
      payment_review: true, can_resume: false, can_cancel: false, total: '100.00', tickets: [],
      late_payment_reported_at: '2026-12-01T13:40:00+01:00',
      event: { id: 8, title: 'Warsztaty', start_date: '2030-10-10T12:00:00Z' },
    };
    await page.route(url => url.pathname === `/api/tickets/order/${number}/` && ['', '?buyer=1'].includes(url.search),
      route => route.fulfill({ json: order }));
    await page.route('**/api/tickets/my/pending-orders/?history=1', route => route.fulfill({ json: [order] }));
    await page.route('**/api/tickets/my/?history=1', route => route.fulfill({ json: [] }));

    const check = async () => {
      await expect(page.getByRole('heading', { name: 'Wpłata do wyjaśnienia' })).toBeVisible();
      await expect(page.getByText('Nie płać ponownie.')).toBeVisible();
      await expect(page.getByText(number, { exact: false })).toBeVisible();
      await expect(page.getByRole('link', { name: 'media@inicjatywakatolicka.pl' }).first())
        .toHaveAttribute('href', new RegExp(`^mailto:.*subject=.*${number}`));
      await expect(page.getByText(/Wybierz bilety|Wznów płatność|Anuluj zamówienie|Zamówienie wygasło/)).toHaveCount(0);
    };
    for (const result of ['sukces', 'anulowano']) {
      await page.goto(`/bilety/zakup/${result}?order_number=${number}`);
      await check();
    }
    await page.goto('/moje-bilety');
    await check();
    await page.getByRole('button', { name: /^Oczekujące/ }).click();
    await check();
    await page.getByRole('link', { name: 'Szczegóły zamówienia' }).click();
    await expect(page).toHaveURL(new RegExp(`/bilety/zamowienie/${number}$`));
    await check();
    order.late_payment_review = false;
    order.late_payment_resolved = true;
    await page.getByRole('button', { name: 'Odśwież status' }).click();
    await expect(page.getByRole('heading', { name: 'Wpłata rozliczona ręcznie' })).toBeVisible();
    await expect(page.getByText(/Zamówienie wygasło|Rezerwacja wygasła|Wybierz bilety/)).toHaveCount(0);
    await page.goto('/moje-bilety');
    await page.getByRole('button', { name: /^Historia/ }).click();
    await expect(page.getByRole('heading', { name: 'Wpłata rozliczona ręcznie' })).toBeVisible();
    await expect(page.getByText(/Zgłoszono.*13:40/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Szczegóły zamówienia' })).toHaveAttribute('href', `/bilety/zamowienie/${number}`);
    await expect(page.getByRole('button', { name: /^Oczekujące/ })).toHaveText(/Oczekujące\s*0/);
  });

  test('organizator łączy konto i sprawdza jego status po powrocie ze Stripe', async ({ page, seed }) => {
    const url = 'https://accounts.stripe.com/setup/s/test';
    const id = seed.events.tickets.id;
    await page.route(`**/api/tickets/organizer/event/${id}/`, route => route.fulfill({
      json: {
        ticket_types: [], checkout_mode: 'stripe_test', stripe_connected: false, can_manage_payouts: true,
        stripe_required: true, can_configure_tickets: false, has_signups: false,
      },
    }));
    let refreshed = 0;
    await page.route('**/api/tickets/organizer/payouts/**', route => {
      if (new URL(route.request().url()).searchParams.get('refresh') === 'true') refreshed++;
      const ready = refreshed > 1;
      return route.fulfill({ json: {
        checkout_mode: 'stripe_test', connect_mode: 'stripe_test', stripe_available: true,
        payout_account: refreshed ? {
          connected: true, is_ready: ready, details_submitted: true, charges_enabled: true, payouts_enabled: ready,
        } : null,
      } });
    });
    await page.route('**/api/tickets/organizer/connect-stripe/', route =>
      route.fulfill({ json: { url } }));
    await page.route('https://accounts.stripe.com/**', route =>
      route.fulfill({ contentType: 'text/html', body: '<h1>Stripe Connect (test)</h1>' }));

    await page.goto(`/bilety/organizator/zarzadzaj/${id}`);
    await expect(page.getByRole('heading', { name: 'Najpierw skonfiguruj konto Stripe' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Dodaj typ biletu' })).toHaveCount(0);
    const payouts = page.getByRole('link', { name: 'Otwórz panel wypłat' });
    await expect(payouts).toHaveAttribute('href', `/bilety/organizator/wyplaty?event=${id}`);
    await payouts.click();
    await expect(page.getByText(/Tryb testowy\. W formularzu Stripe/)).toBeVisible();
    await page.getByRole('button', { name: 'Połącz konto Stripe' }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole('heading', { name: 'Stripe Connect (test)' })).toBeVisible();
    await page.goto('/bilety/organizator/wyplaty?success=true');
    await expect(page.getByText(/Konto czeka na aktywację/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kontynuuj w Stripe' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Wróć do sprzedaży · ' + seed.events.tickets.title }))
      .toHaveAttribute('href', `/bilety/organizator/centrum?event=${id}`);
    expect(refreshed).toBe(1);
    await page.getByRole('button', { name: 'Odśwież status' }).click();
    await expect(page.getByText(/Konto jest gotowe do przyjmowania płatności testowych/)).toBeVisible();
    expect(refreshed).toBe(2);
    await expect(page.getByRole('button', { name: 'Kontynuuj w Stripe' })).toHaveCount(0);
  });

  test('Wspólna pula ogranicza koszyk, a zmiana ceny wymaga ponownego potwierdzenia', async ({ page, seed }) => {
    const id = seed.events.tickets.id;
    const attempts: Array<{ checkout_key: string; expected_total_cents: number; items: unknown[] }> = [];
    const shared = { quantity_available: 2, max_per_order: 5, is_on_sale: true, is_sold_out: false };
    await page.route(`**/api/tickets/event/${id}/types/`, route => route.fulfill({ json: {
      event: { ...seed.events.tickets, start_date: '2030-10-10T12:00:00Z' },
      checkout_mode: 'stripe_test', checkout_enabled: true, remaining_capacity: 2, purchase_terms: purchaseTerms,
      ticket_types: [
        { ...shared, id: 1, name: 'Normalny', price: attempts.length ? '110.00' : '100.00' },
        { ...shared, id: 2, name: 'Ulgowy', price: '50.00' },
      ],
    } }));
    await page.route(`**/api/tickets/event/${id}/checkout/`, route => {
      attempts.push(route.request().postDataJSON());
      return route.fulfill({ status: 409, json: { code: 'price_changed', message: 'Cena uległa zmianie.' } });
    });
    await page.goto(`/bilety/zakup/${id}`);
    const normal = page.getByRole('spinbutton', { name: /Liczba biletów.*Normalny/ });
    const reduced = page.getByRole('spinbutton', { name: /Liczba biletów.*Ulgowy/ });
    const next = page.getByRole('button', { name: 'Przejdź do podsumowania' });
    const submit = page.getByRole('button', { name: 'Przejdź do płatności testowej Stripe' });
    for (const amount of [100, 110]) {
      // Po odmowie 409 użytkownik musi samodzielnie wybrać bilety po aktualnej cenie.
      await expect(normal).toHaveValue('0');
      await expect(reduced).toHaveValue('0');
      await expect(next).toBeDisabled();
      await normal.fill('2');
      await expect(reduced).toHaveAttribute('max', '0');
      await expect(next).toBeEnabled();
      // Pole przyjmuje ręczny wpis ponad limit. Koszyk zachowuje go do poprawy i zatrzymuje przejście.
      await reduced.fill('1');
      await expect(page.getByRole('alert').filter({ hasText: 'Wybrano więcej biletów niż jest wolnych miejsc' })).toBeVisible();
      await expect(normal).toHaveValue('2');
      await expect(reduced).toHaveValue('1');
      await expect(next).toBeDisabled();
      await reduced.fill('0');
      await normal.fill('1');
      await expect(reduced).toHaveAttribute('max', '1');
      await reduced.fill('1');
      await expect(normal).toHaveAttribute('max', '1');
      await expect(page.getByText(new RegExp(`Suma: ${amount + 50},00`))).toBeVisible();
      await expect(next).toBeEnabled();
      await next.click();
      await expect(page.getByText(new RegExp(`Razem.*${amount + 50},00`))).toBeVisible();
      expect(attempts).toHaveLength(amount === 100 ? 0 : 1);
      await page.getByLabel('Imię', { exact: true }).fill('Anna');
      await page.getByLabel('Nazwisko', { exact: true }).fill('Testowa');
      await expect(submit).toBeDisabled();
      await page.getByRole('checkbox', { name: /Akceptuję warunki zakupu biletów w wersji IK-B2/ }).check();
      await submit.click();
      await expect(page.getByText(/Cena biletu się zmieniła/)).toBeVisible();
      await expect(submit).toHaveCount(0);
      expect(attempts.at(-1)).toMatchObject({
        expected_total_cents: (amount + 50) * 100,
        accept_terms: true, terms_revision: purchaseTerms.revision,
        items: [
          { ticket_type_id: 1, quantity: 1, expected_unit_price_cents: amount * 100 },
          { ticket_type_id: 2, quantity: 1, expected_unit_price_cents: 5000 },
        ],
      });
      if (amount === 100) await page.getByRole('link', { name: 'Sprawdź aktualne ceny' }).click();
    }
    expect(attempts).toHaveLength(2);
    expect(attempts[1].checkout_key).not.toEqual(attempts[0].checkout_key);
  });

  test('Stripe Checkout wymaga łącznie 2 zł i otwiera sesję testową', async ({ page, seed }) => {
    const id = seed.events.tickets.id;
    const url = 'https://checkout.stripe.com/g/pay/cs_test_ticket123#test-fragment';
    await page.route(`**/api/tickets/event/${id}/types/`, route => route.fulfill({ json: {
      event: { ...seed.events.tickets, start_date: '2030-10-10T12:00:00Z' },
      checkout_mode: 'stripe_test', checkout_enabled: true, purchase_terms: purchaseTerms,
      ticket_types: [{ id: 1, name: 'Normalny', price: '1.00', quantity_available: 5, max_per_order: 5, is_on_sale: true, is_sold_out: false }],
    } }));
    await page.route(`**/api/tickets/event/${id}/checkout/`, route =>
      route.fulfill({ json: { checkout_url: url, order_number: 'TKT-TEST-123' } }));
    await page.route('https://checkout.stripe.com/**', route =>
      route.fulfill({ contentType: 'text/html', body: '<h1>Stripe Checkout (test)</h1>' }));

    await page.goto(`/bilety/zakup/${id}`);
    const quantity = page.getByRole('spinbutton', { name: /Liczba biletów.*Normalny/ });
    const next = page.getByRole('button', { name: 'Przejdź do podsumowania' });
    await quantity.fill('1');
    await expect(next).toBeDisabled();
    await expect(page.getByText(/Minimalna wartość zamówienia/)).toBeVisible();
    await quantity.fill('2');
    await next.click();
    await page.getByLabel('Imię', { exact: true }).fill('Anna');
    await page.getByLabel('Nazwisko', { exact: true }).fill('Testowa');
    await page.getByRole('checkbox', { name: /Akceptuję warunki zakupu biletów w wersji IK-B2/ }).check();
    await page.getByRole('button', { name: 'Przejdź do płatności testowej Stripe' }).click();
    await expect(page).toHaveURL(url);
  });
});

test.describe('Symulacja zakupu biletów', () => {
  // Wspólna pula wymaga kolejności, ale błąd jednej ścieżki nie powinien pomijać kolejnych.
  test.describe.configure({ mode: 'default' });
  test.skip(!E2E.isLocal || process.env.E2E_TICKET_SALES !== 'simulation', 'Tylko lokalna symulacja');
  test.use({ storageState: storageStateFor('organizer') });

  for (const [button, result, mobile] of [
    ['Anuluj zamówienie', 'Zakup anulowany', false],
    ['Symuluj odrzucenie płatności', 'Płatność odrzucona', false],
    ['Potwierdź płatność testową', 'Zakup udany!', false],
    ['Potwierdź płatność testową', 'Zakup udany!', true],
  ] as const) {
    test(button + (mobile ? ' na telefonie' : ''), async ({ page, seed, api }) => {
      const remaining = async () => {
        const catalog = await api.get(`/api/tickets/event/${seed.events.tickets.id}/types/`);
        expect(catalog.checkout_mode).toBe('simulation');
        return catalog.ticket_types[0].quantity_available as number;
      };
      const before = await remaining();
      if (mobile) await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/wydarzenia/${seed.events.tickets.slug}`);
      await page.getByRole('link', { name: /^Kup bilety/ }).first().click();
      await page.getByRole('spinbutton', { name: /Liczba biletów.*Normalny/ }).fill('2');
      await page.getByRole('button', { name: 'Przejdź do podsumowania' }).click();
      await page.getByLabel('Imię', { exact: true }).fill('Anna');
      await page.getByLabel('Nazwisko', { exact: true }).fill('Testowa');
      await page.getByRole('button', { name: 'Przejdź do symulacji płatności' }).click();
      await expect(page.getByRole('heading', { name: 'Symulacja płatności' })).toBeVisible();
      const number = new URL(page.url()).searchParams.get('order_number')!;
      expect(number).toMatch(/^TKT-/);
      expect(await remaining()).toBe(before - 2);
      if (mobile) {
        await page.goto('/moje-bilety');
        await page.getByRole('button', { name: /^Oczekujące/ }).click();
        await expect(page.getByText(/Termin rezerwacji/)).toBeVisible();
        await page.getByRole('button', { name: 'Wznów płatność' }).click();
        await expect(page.getByRole('heading', { name: 'Symulacja płatności' })).toBeVisible();
        expect(new URL(page.url()).searchParams.get('order_number')).toBe(number);
        expect(await remaining()).toBe(before - 2);
      }
      if (result === 'Zakup udany!') {
        await expect(page.getByText(/60,00\s*zł/).first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      }
      await page.getByRole('button', { name: button }).click();
      await expect(page.getByRole('heading', { name: result })).toBeVisible();
      if (result === 'Zakup udany!') {
        expect(await remaining()).toBe(before - 2);
        await page.goto('/moje-bilety');
        const refund = page.locator(`a[href="/bilety/zwrot/${number}"]`);
        await expect(refund.first()).toBeVisible();
        await refund.first().click();
        await page.getByRole('checkbox', { name: /Potwierdzam zwrot całego zamówienia/ }).check();
        const response = page.waitForResponse(r => r.url().includes(`/tickets/refund/${number}/`) && r.request().method() === 'POST');
        await page.getByRole('button', { name: 'Zwróć całe zamówienie' }).click();
        expect((await response).status()).toBe(200);
        await page.goto('/moje-bilety');
        await expect(page.getByRole('heading', { name: 'Brak biletów' })).toBeVisible();
        await expect(refund).toHaveCount(0);
        await page.getByRole('button', { name: /^Historia/ }).click();
        await expect(page.getByText('Zwrot potwierdzony', { exact: true }).first()).toBeVisible();
        await expect(page.getByRole('button', { name: 'Kod QR' })).toHaveCount(0);
        await page.getByRole('link', { name: 'Szczegóły biletu' }).first().click();
        await expect(page.getByRole('heading', { name: 'Podgląd biletu' })).toBeVisible();
        await expect(page.getByText('Zwrot potwierdzony', { exact: true })).toBeVisible();
        await expect(page.getByText('Bilet unieważniony', { exact: true })).toBeVisible();
        await expect(page.getByRole('img', { name: 'Kod QR biletu' })).toHaveCount(0);
      }
      // Anulowanie, odrzucenie i potwierdzony zwrot przywracają wszystkie miejsca.
      expect(await remaining()).toBe(before);
    });
  }
});
