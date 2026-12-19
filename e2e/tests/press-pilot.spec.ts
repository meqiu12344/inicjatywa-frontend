import { readFile } from 'node:fs/promises';
import type { Page, Response } from '@playwright/test';
import { uniqueSuffix } from '../support/api';
import { E2E, storageStateFor } from '../support/env';
import { expect, loginViaUi, test } from '../support/fixtures';
import { Mailbox } from '../support/mailbox';

test.skip(!E2E.isLocal, 'Pilotaż sprawdzamy tylko w lokalnej bazie i skrzynce testowej.');

const pilotPath = '/api/press/admin/pilot/';

function filteredReport(response: Response, csv = false) {
  const { pathname, searchParams } = new URL(response.url());
  return response.request().method() === 'GET' && pathname === pilotPath
    && searchParams.get('source') === 'registration' && searchParams.get('medium') === 'radio'
    && (searchParams.get('export') === 'csv') === csv;
}

async function snapshot(page: Page, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  const bounds = await page.locator('[data-press-pilot]').boundingBox();
  if (!bounds) throw new Error('Nie znaleziono panelu pilotażu');
  await page.screenshot({
    path: test.info().outputPath(name), fullPage: true, animations: 'disabled',
    clip: bounds,
  });
}

test('IK widzi drogę od rejestracji do emisji w pilotażu radia i pobiera anonimowy CSV', async ({
  api, seed, mailbox, page, browser,
}) => {
  test.slow();
  const { admin } = seed.users;
  const suffix = uniqueSuffix();
  const reader = { email: `pilot.${suffix}@e2e.test`, username: `pilot_${suffix}`, password: 'E2e-Haslo-2026!' };
  await api.post('/api/auth/register/', {
    ...reader, password_confirm: reader.password, first_name: 'Ewa', last_name: 'Testowa',
    press_return: '/dla-mediow',
  });
  const verification = await mailbox.waitFor(reader.email, { subject: /Potwierdź adres e-mail/ });
  await page.goto(Mailbox.link(verification, /\/verify-email\//));
  await expect(page).toHaveURL(/\/dla-mediow\/logowanie\?verified=success/);

  const application = {
    full_name: 'Ewa Testowa', newsroom: `Radio Doświadczalne ${suffix}`, medium: 'radio',
    portfolio: `https://example.org/audycje/${suffix}`, motivation: 'Zapowiedzi do pasma porannego.',
  };
  const { access } = await api.post('/api/press/access/', application, reader);
  await api.post(`/api/press/admin/access/${access.id}/decision/`, { status: 'approved' }, admin);
  const partnerReport = await api.request.get(pilotPath, {
    headers: { Authorization: `Bearer ${await api.token(reader)}` },
  });
  expect(partnerReport.status()).toBe(403);

  const item = await api.post('/api/press/materials/', {
    kind: 'package', published: true, audience: 'selected', selected_partners: [access.user_id],
    title: `Zapowiedź audycji ${suffix}`, description: 'Program audycji dla partnera radiowego.',
    author: 'IK', contact_email: 'redakcja@example.org', credit: 'Serwis IK', license: 'Do emisji w radiu',
  }, admin);
  const upload = await api.request.post(`/api/press/materials/${item.id}/attachments/`, {
    headers: { Authorization: `Bearer ${await api.token(admin)}` },
    multipart: { rights: '{}', file: { name: 'tekst.txt', mimeType: 'text/plain', buffer: Buffer.from('Zapowiedź audycji') } },
  });
  expect(upload.status()).toBe(201);

  await loginViaUi(page, reader, '/regulamin');
  await page.goto(`/dla-mediow?material=${item.id}`);
  const detail = page.locator('.press-detail');
  await expect(detail.getByRole('heading', { name: item.title, exact: true })).toBeVisible();
  const [file, receipt] = await Promise.all([
    page.waitForEvent('download'),
    page.waitForResponse(r => r.request().method() === 'POST' && /\/press\/transfers\/[^/]+\/receipt\/$/.test(r.url())),
    detail.getByRole('button', { name: 'Pobierz pakiet ZIP' }).click(),
  ]);
  expect(await file.failure()).toBeNull();
  expect(receipt.status()).toBe(204);
  const privateNote = `Notatka prowadzącej ${suffix}`;
  await detail.getByText('Prywatna notatka', { exact: true }).click();
  await detail.locator('[name=note]').fill(privateNote);
  await detail.getByRole('button', { name: 'Zapisz notatkę' }).click();
  await expect(detail.getByText('Zapisano prywatną notatkę.')).toBeVisible();
  await detail.getByText('Zgłoś wykorzystanie materiału', { exact: true }).click();
  await detail.getByRole('button', { name: 'Zgłoś emisję', exact: true }).click();
  await expect(detail.getByText('Emisja zgłoszona', { exact: true })).toBeVisible();

  const staff = await browser.newPage({
    storageState: storageStateFor('admin'), baseURL: E2E.baseURL, locale: 'pl-PL', viewport: { width: 1440, height: 1100 },
  });
  try {
    await staff.goto('/admin/prasa?pressTab=pilot');
    await expect(staff.getByRole('button', { name: 'Pilotaż', exact: true })).toBeVisible();
    const panel = staff.locator('[data-press-pilot]');
    await expect(panel.getByRole('heading', { name: 'Pilotaż redakcji', level: 2 })).toBeVisible();
    await panel.getByRole('combobox', { name: 'Źródło' }).selectOption('registration');
    const [report] = await Promise.all([
      staff.waitForResponse(response => filteredReport(response)),
      panel.getByRole('combobox', { name: 'Rodzaj medium' }).selectOption('radio'),
    ]);
    expect(report.status()).toBe(200);
    const json = JSON.stringify(await report.json());
    for (const stage of ['registered', 'applied', 'approved', 'received', 'declared']) {
      await expect(panel.locator(`[data-stage="${stage}"] strong`)).toHaveText(/^[1-9]\d*$/);
    }
    await snapshot(staff, 'pilot-redakcja.png');
    const [exported, csvResponse] = await Promise.all([
      staff.waitForEvent('download'),
      staff.waitForResponse(response => filteredReport(response, true)),
      panel.getByRole('button', { name: 'Pobierz CSV' }).click(),
    ]);
    expect(csvResponse.status()).toBe(200);
    expect(exported.suggestedFilename()).toMatch(/\.csv$/i);
    const csv = await readFile(await exported.path(), 'utf8');
    expect(csv).toMatch(/rejestracja/i);
    expect(csv).toMatch(/wniosek/i);
    for (const output of [json, csv]) {
      expect(output).not.toMatch(/@|token|Bearer\s|eyJ[\w-]+\.[\w-]+\.|user_id|full_name|portfolio|motivation/i);
      for (const secret of [reader.username, application.full_name, application.newsroom,
        application.portfolio, application.motivation, privateNote, suffix]) {
        expect(output).not.toContain(secret);
      }
    }
    for (const width of [320, 390]) {
      await staff.setViewportSize({ width, height: 844 });
      await expect.poll(() => staff.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await snapshot(staff, 'pilot-telefon.png');
    await panel.getByLabel('Wejście od').fill('2026-10-12');
    await panel.getByLabel('Wejście do').fill('2026-10-01');
    await expect(panel.getByRole('alert')).toContainText('Data początkowa');
    await expect(panel.getByRole('button', { name: 'Pobierz CSV' })).toBeDisabled();
    await panel.getByRole('button', { name: 'Wyczyść filtry' }).click();
    await expect(panel.getByRole('button', { name: 'Pobierz CSV' })).toBeEnabled();
    await expect(panel.getByRole('combobox', { name: 'Źródło' })).toHaveValue('');
    await expect(panel.getByRole('combobox', { name: 'Rodzaj medium' })).toHaveValue('');
  } finally {
    await staff.close();
  }
});
