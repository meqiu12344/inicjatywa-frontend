import type { Page } from '@playwright/test';
import { E2E } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Tylko lokalne atrapy potwierdzenia darowizny.');

type Result = 'failed' | 'pending' | 'paid' | 'offline' | 'outage';

async function openReceipt(page: Page, ...sequence: Result[]) {
  const calls: unknown[] = [];
  const headers = {
    'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin,
    'Access-Control-Allow-Credentials': 'true',
  };
  await page.route('https://checkout.stripe.com/**', route => route.abort());
  await page.route('**/api/payments/donations/**', async route => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.continue();
    if (request.method() !== 'POST' || !request.url().endsWith('/donations/confirm/')) {
      calls.push('unexpected');
      return route.abort();
    }
    const result = sequence[calls.length];
    calls.push(request.postDataJSON());
    if (!result || result === 'offline') return route.abort('internetdisconnected');
    if (result === 'outage') return route.fulfill({ status: 503, headers, json: {} });
    return route.fulfill({ headers, json: { donation_id: 42, amount: '50.00', status: result } });
  });

  await page.goto('/dotacje/dziekujemy?donation_id=42&session_id=cs_test_example');
  const reject = page.getByRole('button', { name: 'Odrzuć opcjonalne' });
  if (await reject.isVisible()) await reject.click();
  const main = page.getByRole('main');
  return {
    main,
    retry: main.getByRole('button', { name: 'Sprawdź ponownie' }),
    form: main.getByRole('link', { name: 'Wróć do formularza darowizny' }),
    verify: () => expect(calls).toEqual(sequence.map(() => ({ donation_id: '42', session_id: 'cs_test_example' }))),
  };
}

test('końcowa odmowa prowadzi do formularza, bez ponownego potwierdzania wpłaty', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { main, retry, form, verify } = await openReceipt(page, 'failed');
  await expect(main.getByRole('heading', { name: 'Wpłata nie powiodła się' })).toBeVisible();
  await expect(main.getByRole('alert')).toContainText(/50,00\s*zł/);
  await expect(retry).toHaveCount(0);
  await expect(form).toHaveAttribute('href', '/dotacje');
  await form.click();
  await expect(page).toHaveURL('/dotacje');
  verify();
});

test('brak połączenia, HTTP 503 i oczekiwanie pozwalają sprawdzać tylko tę samą wpłatę', async ({ page }) => {
  const { main, retry, form, verify } = await openReceipt(page, 'offline', 'outage', 'pending', 'paid');
  for (const heading of ['Nie udało się sprawdzić statusu wpłaty', 'Nie udało się sprawdzić statusu wpłaty',
    'Płatność jeszcze się przetwarza']) {
    await expect(main.getByRole('heading', { name: heading })).toBeVisible();
    await expect(main.getByText(/Nie ponawiaj płatności/)).toBeVisible();
    await expect(form).toHaveCount(0);
    await retry.click();
  }
  await expect(main.getByRole('heading', { name: 'Dziękujemy za wsparcie!' })).toBeVisible();
  await expect(main.getByText(/50,00\s*zł/)).toBeVisible();
  await expect(main.getByRole('link', { name: 'Wróć na stronę główną' })).toHaveAttribute('href', '/');
  await expect(form).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  verify();
});
