import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Wyłącznie lokalne zapisy i atrapy wysyłek.');
test.use({ storageState: storageStateFor('organizer'), timezoneId: 'America/New_York' });

const subject = 'Zmiana sali';
const message = 'Spotykamy się o 16.30 przy sali numer 5.';
const headers = {
  'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin,
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type',
};

async function openRegistrations(page: Page, id: number, confirmed: number, cancelled = 0) {
  const path = `/api/events/${id}/registrations/`;
  const total = confirmed + cancelled;
  const statuses = { confirmed, pending: 0, cancelled, total };
  const rows = Array.from({ length: total }, (_, n) => ({
    id: n + 1, registration_date: '2027-01-03T23:30:00Z', attended: false,
    user: { id: n + 1, username: 'test-' + n, email: `test-${n}@example.org` },
    status: n < confirmed ? 'confirmed' : 'cancelled',
  }));
  const requests: string[] = [];
  await page.route(url => url.pathname.startsWith(path), async route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const url = new URL(req.url());
    if (url.pathname === path && req.method() === 'GET') {
      expect(url.searchParams.get('page_size')).toBe('10');
      const status = url.searchParams.get('status');
      const filtered = status ? rows.filter(row => row.status === status) : rows;
      return route.fulfill({ headers, json: {
        status_counts: statuses, active_count: confirmed, count: filtered.length,
        results: filtered.slice(0, 10), next: filtered.length > 10 ? '?page=2' : null,
      } });
    }
    if (url.pathname === path + 'export/' && req.method() === 'GET') {
      requests.push(url.search);
      const csv = ['Imię i nazwisko,Email,Data rejestracji,Status,Obecność', ...rows.map(row =>
        `"${row.user.username}","${row.user.email}","04.01.2027 00:30","${row.status}","Nie"`)];
      return route.fulfill({ headers, contentType: 'text/csv; charset=utf-8', body: '\uFEFF' + csv.join('\r\n') });
    }
    // Nigdy nie przekazuj POST do faktycznego mechanizmu wysyłki.
    return route.fulfill({ status: 403, headers, json: {} });
  });
  await page.goto(`/moje-wydarzenia/${id}/rejestracje`);
  await expect(page.getByLabel('Podsumowanie rejestracji').locator('dd')).toHaveText([
    String(total), String(confirmed), '0', String(cancelled),
  ]);
  return { path, requests };
}

test('CSV z lokalnego API zawiera zapis testowego uczestnika', async ({ page, api, seed }) => {
  const { organizer, admin, user } = seed.users;
  const event = await api.createPublicEvent(organizer, admin);
  await api.post(`/api/events/${event.id}/register/`, {}, user);
  await page.goto(`/moje-wydarzenia/${event.id}/rejestracje`);
  await expect(page.getByLabel('Podsumowanie rejestracji').locator('dd')).toHaveText(['1', '1', '0', '0']);
  const [file] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click(),
  ]);
  const rows = (await readFile(await file.path(), 'utf8')).trim().split(/\r?\n/);
  expect(rows).toHaveLength(2);
  expect(rows[1]).toContain(user.email);
  expect(rows[1]).toContain('Potwierdzona');
});

for (const size of [101, 201]) {
  test(`pełna lista CSV i liczniki dla ${size} zapisów`, async ({ page, seed }) => {
    const { requests } = await openRegistrations(page, seed.events.retreat.id, size);
    await expect(page.getByRole('table').getByText('4.01.2027', { exact: true }).first()).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click(),
    ]);
    const csv = await readFile(await download.path(), 'utf8');
    const data = csv.trim().split(/\r?\n/).slice(1);
    expect(data).toHaveLength(size);
    expect(new Set(data).size).toBe(size);
    expect(data.at(-1)).toContain(`test-${size - 1}@example.org`);
    expect(requests).toEqual(['']);
  });
}

test('filtr listy nie zmienia podsumowania i nie ogranicza eksportu', async ({ page, seed }) => {
  const { requests } = await openRegistrations(page, seed.events.retreat.id, 101, 3);
  await page.getByLabel('Status rejestracji').selectOption('cancelled');
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(3);
  await expect(page.getByLabel('Podsumowanie rejestracji').locator('dd')).toHaveText(['104', '101', '0', '3']);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]);
  expect((await readFile(await file.path(), 'utf8')).trim().split(/\r?\n/)).toHaveLength(105);
  expect(requests).toEqual(['']);
});

test('odmowa eksportu nie pobiera pliku z treścią błędu', async ({ page, seed }) => {
  const { path } = await openRegistrations(page, seed.events.retreat.id, 101);
  const files: string[] = [];
  page.on('download', file => files.push(file.suggestedFilename()));
  await page.route(url => url.pathname === path + 'export/', route =>
    route.fulfill({ headers, status: 403, json: { error: 'Brak uprawnień' } }));
  await page.getByRole('button', { name: 'CSV' }).click();
  await expect(page.getByText('Nie masz uprawnień do tej operacji.')).toBeVisible();
  expect(files).toEqual([]);
});

test('po błędzie, braku odpowiedzi i częściowej wysyłce ponawia tylko brakujące wiadomości', async ({ page, seed }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { path } = await openRegistrations(page, seed.events.retreat.id, 101, 3);
  const attempts: { message_id: string; attempt: number; subject: string; message: string }[] = [];
  await page.route(url => url.pathname === path + 'send-message/', async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    const data = route.request().postDataJSON();
    attempts.push(data);
    if (attempts.length === 2) return route.abort();
    if (attempts.length === 3) return route.fulfill({ headers, status: 409, json: { code: 'in_progress' } });
    const success = attempts.length === 1 ? 0 : attempts.length === 4 ? 99 : 101;
    return route.fulfill({ headers, json: {
      message_id: data.message_id, attempt: data.attempt,
      status: success === 0 ? 'failed' : success === 101 ? 'sent' : 'partial',
      success_count: success, fail_count: 101 - success, skipped_count: 0, total: 101,
    } });
  });

  await page.getByRole('button', { name: 'Wyślij wiadomość' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Aktywne zapisy (101)');
  await dialog.getByLabel('Temat wiadomości').fill(subject);
  await dialog.getByLabel('Treść wiadomości').fill(message);
  await dialog.getByRole('button', { name: 'Wyślij wiadomość' }).click();
  await expect(dialog.getByRole('alert')).toContainText('0 z 101');
  await expect(dialog.getByLabel('Treść wiadomości')).toHaveValue(message);
  await expect(dialog.getByLabel('Temat wiadomości')).toHaveAttribute('readonly', '');
  await dialog.getByRole('button', { name: 'Zamknij' }).click();
  await page.getByRole('button', { name: 'Wróć do wysyłki' }).click();
  await dialog.getByRole('button', { name: 'Ponów tylko nieudane' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Brak potwierdzenia');
  await dialog.getByRole('button', { name: 'Ponów tę samą próbę' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Wysyłka jeszcze trwa');
  await dialog.getByRole('button', { name: 'Ponów tę samą próbę' }).click();
  await expect(dialog.getByRole('alert')).toContainText('99 z 101');
  await expect(dialog.getByLabel('Treść wiadomości')).toHaveValue(message);
  await dialog.getByRole('button', { name: 'Ponów tylko nieudane' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText('Przekazano do wysyłki 101 z 101 wiadomości.')).toBeVisible();
  const message_id = attempts[0].message_id;
  expect(message_id).toBeTruthy();
  expect(attempts).toEqual([1, 2, 2, 2, 3].map(attempt => ({ subject, message, attempt, message_id })));
  await page.getByRole('button', { name: 'Wyślij wiadomość' }).click();
  await expect(dialog.getByLabel('Treść wiadomości')).toHaveValue('');
});
