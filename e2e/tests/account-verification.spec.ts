import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { E2E } from '../support/env';
import { expect, loginViaUi, test } from '../support/fixtures';
import { Mailbox } from '../support/mailbox';

test.skip(!E2E.isLocal, 'Wyłącznie lokalna baza i skrzynka plikowa E2E.');
const simulation = process.env.E2E_TICKET_SALES === 'simulation';
const resend = 'Wyślij nowy link';

async function activationLink(mailbox: Mailbox, email: string) {
  const mail = await mailbox.waitFor(email, { subject: /Potwierdź adres e-mail/ });
  const link = Mailbox.link(mail, /\/verify-email\//);
  expect(new URL(link).origin === E2E.apiURL).toBe(true);
  return link;
}

async function verified(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('auth-storage') || '{}').state?.profile?.email_verified);
}

test('wygasły link pozwala zalogować się i ponowić potwierdzenie istniejącego konta', async ({ api, page, mailbox }) => {
  const user = await api.register('expiry');
  const expired = await activationLink(mailbox, user.email);
  // Tylko nowo utworzony profil w lokalnej bazie, bez przesuwania zegara innych testów.
  execFileSync(process.env.E2E_PYTHON || 'python', ['-c', `
import sqlite3, sys
with sqlite3.connect(sys.argv[1]) as db:
    changed = db.execute("""UPDATE UserService_profile SET token_created_at = datetime('now', '-25 hours')
        WHERE user_id = (SELECT id FROM auth_user WHERE email = ?) AND email_verified = 0""", [sys.argv[2]])
    assert changed.rowcount == 1
`, path.join(E2E.runDir, 'db.sqlite3'), user.email]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(expired);
  await expect(page).toHaveURL(/\/logowanie\?verified=expired/);
  const main = page.getByRole('main');
  await expect(main.getByText('Link weryfikacyjny wygasł.', { exact: false })).toBeVisible();
  await expect(main.getByRole('link', { name: /Zarejestruj|Stwórz je/ })).toHaveCount(0);
  await expect(main.getByRole('link', { name: 'Zapomniałeś hasła?' })).toBeVisible();
  await expect(main.getByRole('button', { name: resend })).toHaveCount(0);
  await main.getByLabel('E-mail lub nazwa użytkownika').fill(user.email);
  await main.getByLabel('Hasło', { exact: true }).fill(user.password);
  await main.getByRole('button', { name: 'Zaloguj się' }).click();
  const button = main.getByRole('button', { name: resend });
  await expect(button).toBeEnabled();
  await page.reload();
  await expect(button).toBeEnabled();
  const sent = () => mailbox.all().filter(mail => mail.to.includes(user.email) && /Potwierdź adres e-mail/.test(mail.subject)).length;
  expect(sent()).toBe(1);
  const endpoint = '**/api/auth/resend-verification/';
  const headers = {
    'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin,
    'Access-Control-Allow-Credentials': 'true',
  };
  await page.route(endpoint, route => route.fulfill({ headers, status: 429, json: {} }), { times: 1 });
  await button.click();
  await expect(main.getByRole('alert')).toContainText('limit wysyłek');
  await expect(button).toBeDisabled();
  await page.reload();
  await page.route(endpoint, route => route.fulfill({ headers, status: 502, json: {} }), { times: 1 });
  await button.click();
  await expect(main.getByRole('alert')).toContainText('Nie udało się wysłać linku');
  expect(sent()).toBe(1);
  await button.click();
  await expect(main.getByRole('status')).toContainText('Sprawdź pocztę');
  await expect(button).toHaveCount(0);
  expect(sent()).toBe(2);
  const fresh = await activationLink(mailbox, user.email);
  expect(fresh !== expired).toBe(true);
  await page.goto(fresh);
  await expect.poll(() => verified(page)).toBe(true);
  await page.goto('/logowanie?verified=expired');
  await expect(main.getByText(/Adres e-mail jest już potwierdzony/)).toBeVisible();
  await expect(button).toHaveCount(0);
  expect(sent()).toBe(2);
});

test('potwierdzenie w drugiej karcie zmienia status w otwartym wyborze biletów', async ({ page, api, seed, mailbox }) => {
  const user = await api.register('tabbuyer');
  const link = await activationLink(mailbox, user.email);
  await loginViaUi(page, user, `/bilety/zakup/${seed.events.tickets.id}`);
  const count = page.getByRole('spinbutton');
  await expect(count).toBeDisabled();
  if (simulation) await expect(page.getByText('Potwierdź adres e-mail na swoim koncie przed zakupem biletów.')).toBeVisible();
  const tab = await page.context().newPage();
  await tab.goto(link);
  await tab.waitForURL(url => url.origin === E2E.baseURL);
  await page.bringToFront();
  await expect.poll(() => verified(page)).toBe(true);
  if (simulation) {
    await expect(count).toBeEnabled();
    await count.fill('1');
    await expect(page.getByRole('button', { name: 'Przejdź do podsumowania' })).toBeEnabled();
  } else {
    await expect(count).toBeDisabled();
    await expect(page.getByText('Zakup biletów jest tymczasowo wyłączony do czasu weryfikacji tej funkcji.')).toBeVisible();
  }
});

test('link innego konta nie potwierdza kupującego, wylogowanie w drugiej karcie kończy sesję', async ({ page, api, seed, mailbox }) => {
  const user = await api.register('tabother');
  const link = await activationLink(mailbox, user.email);
  await loginViaUi(page, seed.users.unverified, `/bilety/zakup/${seed.events.tickets.id}`);
  const count = page.getByRole('spinbutton');
  await expect(count).toBeDisabled();
  const tab = await page.context().newPage();
  await tab.goto(link);
  await tab.waitForURL(url => url.origin === E2E.baseURL && url.pathname !== '/logowanie');
  await page.bringToFront();
  await expect(count).toBeDisabled();
  expect(await verified(page)).toBe(false);
  await tab.goto('/profil');
  await tab.getByRole('main').getByRole('button', { name: 'Wyloguj się' }).click();
  await expect(tab.getByRole('banner').getByRole('link', { name: 'Zaloguj' })).toBeVisible();
  await expect(page.getByRole('banner').getByRole('link', { name: 'Zaloguj' })).toBeVisible();
  await expect(count).toHaveCount(0);
});
