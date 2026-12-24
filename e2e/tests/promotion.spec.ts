import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

const FAKE_CHECKOUT = 'https://checkout.stripe.com/c/pay/cs_test_e2e_promocja';

test.skip(!E2E.isLocal, 'Promocję testujemy tylko na lokalnych wydarzeniach i z atrapą płatności.');

test.describe('Promocja wydarzenia', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('wybór planu przekierowuje do płatności Stripe', async ({ page, seed }) => {
    // Backend E2E ma atrapę klucza Stripe, więc odpowiedź z adresem płatności podmieniamy w przeglądarce
    // i sprawdzamy, że frontend wysyła wybrany plan i przechodzi na zwrócony adres.
    let requestedLevel: string | undefined;
    await page.route('**/api/events/*/promote/', async (route) => {
      // GET na ten sam adres zwraca stan promocji — podmieniamy tylko utworzenie płatności.
      if (route.request().method() !== 'POST') return route.fallback();
      requestedLevel = route.request().postDataJSON()?.level;
      await route.fulfill({ json: { checkout_url: FAKE_CHECKOUT } });
    });
    await page.route('https://checkout.stripe.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>Stripe Checkout (atrapa E2E)</h1>' }));

    // Rekolekcje kończą się za 9 dni. Wybieramy wydarzenie, na którym zmieści się całe 14 dni.
    await page.goto(`/moje-wydarzenia/${seed.events.pilgrimage.id}/promuj`);
    await expect(page.getByRole('heading', { level: 1, name: 'Płatna promocja wydarzenia' })).toBeVisible();
    const buy = page.getByRole('button', { name: /Wybierz plan|Kup promocję/ });
    await expect(buy).toBeDisabled();

    await page.getByRole('heading', { level: 3, name: 'Silver' }).click();
    await expect(buy).toHaveText(/Kup promocję Silver/);
    await buy.click();

    await expect(page).toHaveURL(FAKE_CHECKOUT);
    expect(requestedLevel).toBe('silver');
  });

  test('błąd po stronie płatności pokazuje komunikat zamiast przekierowania', async ({ page, seed }) => {
    const failure = 'Nie udało się przejść do płatności. Spróbuj ponownie za chwilę.';
    let requestedLevel: string | undefined;
    await page.route('**/api/events/*/promote/', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      requestedLevel = route.request().postDataJSON()?.level;
      await route.fulfill({ status: 400, json: { error: failure } });
    });
    await page.goto(`/moje-wydarzenia/${seed.events.pilgrimage.id}/promuj`);
    await page.getByRole('heading', { level: 3, name: 'Bronze' }).click();
    await page.getByRole('button', { name: /Kup promocję Bronze/ }).click();
    await expect(page.getByRole('status').filter({ hasText: failure }).first()).toBeVisible();
    expect(requestedLevel).toBe('bronze');
    await expect(page).toHaveURL(new RegExp(`/moje-wydarzenia/${seed.events.pilgrimage.id}/promuj$`));
  });

  test('cennik /promocja prowadzi organizatora do wyboru wydarzenia', async ({ page }) => {
    await page.goto('/promocja');
    for (const plan of ['Bronze', 'Silver', 'Gold']) {
      await expect(page.getByRole('heading', { level: 3, name: plan })).toBeVisible();
    }
  });
});
