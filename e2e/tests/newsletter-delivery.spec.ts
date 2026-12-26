import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Tylko dane lokalne i atrapy odpowiedzi poczty.');
test.use({ storageState: storageStateFor('admin') });

const failed = { id: 21, status: 'failed', total: 101, sent_count: 0, fail_count: 101, skipped_count: 0, retryable: true };
const partial = { ...failed, status: 'partial', sent_count: 100, fail_count: 1 };
const sent = { ...failed, status: 'sent', sent_count: 101, fail_count: 0, retryable: false };
const retryText = 'Ponów tylko nieudane wysyłki';
const title = 'Próba wyników newslettera';
const sendRoute = '**/api/newsletter/admin/send/';

test.beforeEach(async ({ page }) => {
  page.on('dialog', dialog => dialog.accept());
  // Test nigdy nie wywołuje wysyłki, również przy nieoczekiwanym kolejnym żądaniu.
  await page.route(sendRoute, route => route.abort());
});

test('częściowy błąd HTTP 200 i ponowienie z historii dotyczą tylko tego wydania', async ({ page }) => {
  const attempts: Record<string, unknown>[] = [];
  await page.route(sendRoute, async route => {
    attempts.push(route.request().postDataJSON());
    await route.fulfill({ json: attempts.length === 1 ? partial : sent });
  });
  await page.route('**/api/newsletter/admin/drafts/', route => route.fulfill({
    json: { drafts: [], history: [{ title, created_at: '2026-12-26T14:00:00+01:00', ...(attempts.length === 1 ? partial : sent) }] },
  }));
  await page.goto('/admin/newsletter/nowy');
  await page.getByLabel('Tytuł newslettera').fill(title);
  await page.locator('.ck-editor__editable').fill('Przykładowa treść newslettera.');
  await page.getByRole('button', { name: 'Wyślij newsletter' }).click();
  await expect(page.getByText('Częściowa wysyłka')).toBeVisible();
  await expect(page.getByText(/Przyjęte do wysyłki: 100 z 101 · Błędy: 1/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Wyślij newsletter' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Historia wysyłek' }).click();
  const history = page.getByRole('region', { name: 'Historia wysyłek' });
  await expect(history.getByText('Częściowa wysyłka')).toBeVisible();
  await history.getByRole('button', { name: retryText }).click();
  await expect(history.getByText('Przekazano wszystkie wiadomości do wysyłki')).toBeVisible();
  await expect(history.getByRole('button', { name: retryText })).toHaveCount(0);
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toMatchObject({ title, send_key: expect.any(String) });
  expect(attempts[1]).toEqual({ retry_id: partial.id, send_key: expect.any(String) });
  expect(attempts[1].send_key).not.toBe(attempts[0].send_key);
});

test('brak odpowiedzi zachowuje klucz próby, 101 błędów nie wyświetla sukcesu', async ({ page }) => {
  const attempts: Record<string, unknown>[] = [];
  await page.route(sendRoute, async route => {
    attempts.push(route.request().postDataJSON());
    if (attempts.length === 1) return route.abort();
    await route.fulfill({ json: attempts.length === 2 ? failed : sent });
  });
  await page.goto('/admin/newsletter/nowy');
  await page.getByLabel('Tytuł newslettera').fill(title);
  await page.locator('.ck-editor__editable').fill('Przykładowa treść newslettera.');
  await page.getByRole('button', { name: 'Wyślij newsletter' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Nie udało się potwierdzić');
  await page.getByRole('button', { name: 'Ponów tę samą próbę' }).click();
  await expect(page.getByText('Nie przekazano żadnej wiadomości')).toBeVisible();
  await expect(page.getByText(/Przyjęte do wysyłki: 0 z 101 · Błędy: 101/)).toBeVisible();
  await page.getByRole('button', { name: retryText }).click();
  await expect(page.getByText('Przekazano wszystkie wiadomości do wysyłki')).toBeVisible();
  expect(attempts).toHaveLength(3);
  expect(attempts[1]).toEqual(attempts[0]);
  expect(attempts[2]).toEqual({ retry_id: failed.id, send_key: expect.any(String) });
  expect(attempts[2].send_key).not.toBe(attempts[0].send_key);
});

for (const fromHistory of [false, true]) {
  test(`timeout i późniejsze 429 zachowują klucz aż do potwierdzenia – ${fromHistory ? 'historia' : 'formularz'}`, async ({ page }) => {
    const attempts: Record<string, unknown>[] = [];
    await page.route(sendRoute, async route => {
      attempts.push(route.request().postDataJSON());
      if (attempts.length === 1) return route.abort('timedout');
      if (attempts.length === 2) return route.fulfill({ status: 429, json: { detail: 'Spróbuj później.' } });
      await route.fulfill({ json: sent });
    });
    if (fromHistory) {
      await page.route('**/api/newsletter/admin/drafts/', route => route.fulfill({
        json: { drafts: [], history: [{ title, created_at: '2026-12-26T14:00:00+01:00', ...(attempts.length < 3 ? partial : sent) }] },
      }));
      await page.goto('/admin/newsletter');
      await page.getByRole('button', { name: retryText }).click();
    } else {
      await page.goto('/admin/newsletter/nowy');
      await page.getByLabel('Tytuł newslettera').fill(title);
      await page.locator('.ck-editor__editable').fill('Przykładowa treść newslettera.');
      await page.getByRole('button', { name: 'Wyślij newsletter' }).click();
    }

    const replay = page.getByRole('button', { name: 'Ponów tę samą próbę' });
    await expect(replay).toBeVisible();
    await Promise.all([page.waitForResponse(r => r.url().endsWith('/admin/send/') && r.status() === 429), replay.click()]);
    await expect(page.getByRole('button', { name: 'Wyślij newsletter' })).toHaveCount(0);
    await replay.click();
    await expect(page.getByText('Przekazano wszystkie wiadomości do wysyłki')).toBeVisible();
    await expect(replay).toHaveCount(0);
    expect(attempts).toHaveLength(3);
    expect(attempts[0]).toMatchObject(fromHistory
      ? { retry_id: partial.id, send_key: expect.any(String) }
      : { title, send_key: expect.any(String) });
    expect(attempts[1]).toEqual(attempts[0]);
    expect(attempts[2]).toEqual(attempts[0]);
  });
}
