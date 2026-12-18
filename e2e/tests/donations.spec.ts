import { expect, test } from '../support/fixtures';

const FAKE_CHECKOUT = 'https://checkout.stripe.com/c/pay/cs_test_e2e_darowizna';

test.describe('Darowizny (/dotacje)', () => {
  test('strona nie pokazuje zmyślonych darczyńców ani wpłat miesięcznych', async ({ page }) => {
    await page.goto('/dotacje');
    await expect(page.getByRole('heading', { level: 1, name: 'Wesprzyj Inicjatywę Katolicką' })).toBeVisible();
    await expect(page.getByText('Ostatni darczyńcy')).toHaveCount(0);
    await expect(page.getByText(/darczyńców w tym roku/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Miesięcznie/ })).toHaveCount(0);
  });

  test('wybrana kwota i e-mail trafiają do płatności Stripe', async ({ page }) => {
    // Backend E2E ma atrapę klucza Stripe — podmieniamy odpowiedź API i sprawdzamy wysłane dane.
    let sent: Record<string, unknown> | undefined;
    await page.route('**/api/payments/donations/', async (route) => {
      sent = route.request().postDataJSON();
      await route.fulfill({ status: 201, json: { checkout_url: FAKE_CHECKOUT, donation_id: 1 } });
    });
    await page.route('https://checkout.stripe.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>Stripe Checkout (atrapa E2E)</h1>' }));

    await page.goto('/dotacje');
    await page.getByRole('button', { name: '20 zł', exact: true }).click();
    await expect(page.getByRole('button', { name: '20 zł', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByLabel('E-mail (opcjonalnie)').fill('darczynca@e2e.test');
    await page.getByRole('button', { name: 'Przejdź do płatności' }).click();

    await expect(page).toHaveURL(FAKE_CHECKOUT);
    expect(sent).toEqual({ amount: '20.00', email: 'darczynca@e2e.test' });
  });

  test('własna kwota poniżej minimum jest odrzucana przed płatnością', async ({ page }) => {
    let called = false;
    await page.route('**/api/payments/donations/', (route) => { called = true; return route.abort(); });
    await page.goto('/dotacje');
    await page.getByLabel('Inna kwota w złotych').fill('3');
    await page.getByRole('button', { name: 'Przejdź do płatności' }).click();
    await expect(page.getByText('Minimalna kwota darowizny to 5 zł')).toBeVisible();
    expect(called).toBe(false);
  });

  test('awaria operatora płatności pokazuje komunikat (prawdziwe API)', async ({ page }) => {
    await page.goto('/dotacje');
    await page.getByRole('button', { name: 'Przejdź do płatności' }).click();
    await expect(page.getByText('Nie udało się połączyć z operatorem płatności')).toBeVisible();
    await expect(page).toHaveURL(/\/dotacje$/);
  });

  test('powrót z przerwanej płatności', async ({ page }) => {
    await page.goto('/dotacje?anulowano=1');
    await expect(page.getByRole('status').filter({ hasText: 'Płatność została przerwana' })).toBeVisible();
  });

  test('strona podziękowania potwierdza opłaconą darowiznę', async ({ page, seed }) => {
    await page.goto(`/dotacje/dziekujemy?donation_id=${seed.donation.id}&session_id=${seed.donation.sessionId}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Dziękujemy za wsparcie!' })).toBeVisible();
    await expect(page.getByText(/50,00\s*zł/)).toBeVisible();
  });

  test('podrobiony identyfikator sesji nie potwierdza darowizny', async ({ page, seed }) => {
    await page.goto(`/dotacje/dziekujemy?donation_id=${seed.donation.id}&session_id=cs_test_podrobiony`);
    await expect(page.getByRole('heading', { level: 1, name: 'Nie udało się potwierdzić darowizny' })).toBeVisible();
    await expect(page.getByText('Nie znaleziono tej darowizny.')).toBeVisible();
  });
});
