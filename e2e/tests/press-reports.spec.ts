import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, test, waitForHydration } from '../support/fixtures';
import { Mailbox } from '../support/mailbox';

test.skip(!E2E.isLocal, 'Raporty sprawdzamy tylko w lokalnej bazie, z lokalną skrzynką pocztową.');

const article = 'https://redakcja.example.org/artykul';
const newsroom = 'Redakcja Przystań';
const privateNote = 'Prywatny termin rozmowy z dyrygentem';

async function checkPublication(page: Page) {
  const heading = page.getByRole('heading', { level: 3, name: 'Zgłoszone publikacje i emisje' });
  await expect(heading.locator('..').locator(`a[href="${article}"]`)).toBeVisible();
}

async function checkTotals(page: Page) {
  for (const [metric, count] of Object.entries({
    views: 1, publications: 1, broadcasts: 1, downloads: 1, received: 1, files: 2, packages: 1, events: 1, materials: 1,
  })) {
    await expect(page.locator(`[data-metric="${metric}"] > dd`)).toHaveText(String(count));
  }
  const declarations = page.getByRole('table', { name: 'Deklaracje wykorzystania' });
  await expect(declarations).toBeVisible();
  const totals = declarations.getByRole('row').filter({ hasText: 'Łącznie' });
  await expect(totals.locator('td')).toHaveText(['Deklaracje2', 'Różne materiały1', 'Zgłaszające redakcje1']);
  await checkPublication(page);
}

test('Partner zgłasza publikację, IK widzi redakcję, a organizator eksportuje raport wydarzenia', async ({
  api, seed, page, browser, mailbox,
}) => {
  test.slow();
  const { admin, organizer } = seed.users;
  const reader = await api.register('press_report');
  const verification = await mailbox.waitFor(reader.email, { subject: /Potwierdź adres e-mail/ });
  await page.goto(Mailbox.link(verification, /\/verify-email\//));
  const { access } = await api.post('/api/press/access/', {
    full_name: 'Barbara Testowa', newsroom, medium: 'portal', portfolio: 'https://redakcja.example.org/autor',
    motivation: 'Prowadzę dział wydarzeń kulturalnych.',
  }, reader);
  await api.post(`/api/press/admin/access/${access.id}/decision/`, { status: 'approved' }, admin);
  const event = await api.createPublicEvent(organizer, admin, { title: 'Festiwal Muzyki Sakralnej w Gdańsku' });
  const item = await api.post('/api/press/materials/', {
    title: 'Inauguracja festiwalu w archikatedrze', description: 'Program koncertu i sylwetki wykonawców.',
    kind: 'release', event: event.id, topic: 'Muzyka sakralna', author: 'Biuro festiwalu',
    license: 'Do publikacji', credit: 'Festiwal Muzyki Sakralnej', contact_email: 'festiwal@example.org',
  }, organizer);
  const base = `/api/press/materials/${item.id}/`;
  const headers = { Authorization: `Bearer ${await api.token(organizer)}` };
  for (const name of ['program.txt', 'wykonawcy.txt']) {
    const upload = await api.request.post(base + 'attachments/', {
      headers, multipart: { rights: '{}', file: { name, mimeType: 'text/plain', buffer: Buffer.from(name) } },
    });
    expect(upload.status()).toBe(201);
  }
  await api.post(base + 'workflow/', { status: 'review' }, organizer);
  const choice = await api.request.patch(base, {
    headers: { Authorization: `Bearer ${await api.token(admin)}` },
    data: { edit_version: (await api.get(base, admin)).edit_version, audience: 'selected', selected_partners: [access.user_id] },
  });
  expect(choice.status()).toBe(200);
  await api.post(base + 'workflow/', { status: 'approved' }, admin);
  await api.post(base + 'workflow/', { status: 'published' }, admin);

  await page.goto('/dla-mediow');
  const hub = page.locator('.press-hub');
  await hub.getByRole('link', { name: 'Zaloguj się' }).click();
  const submit = page.getByRole('button', { name: 'Zaloguj się' });
  await waitForHydration(submit);
  await page.getByRole('textbox', { name: 'Adres e-mail' }).fill(reader.email);
  await page.getByRole('textbox', { name: /^Hasło/ }).fill(reader.password);
  await submit.click();
  const [view] = await Promise.all([
    page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith(base + 'activity/')),
    hub.locator('.press-item').filter({ hasText: item.title }).click(),
  ]);
  expect(view.ok()).toBe(true);
  expect(view.request().postDataJSON()).toMatchObject({ kind: 'view' });
  const detail = hub.locator('.press-detail');
  const download = page.waitForEvent('download');
  await detail.getByRole('button', { name: 'Pobierz pakiet ZIP' }).click();
  expect(await (await download).failure()).toBeNull();
  await detail.getByText('Prywatna notatka', { exact: true }).click();
  await detail.locator('[name=note]').fill(privateNote);
  await detail.getByRole('button', { name: 'Zapisz notatkę' }).click();
  await expect(detail.getByText('Zapisano prywatną notatkę.')).toBeVisible();
  await detail.getByText('Zgłoś wykorzystanie materiału', { exact: true }).click();
  await detail.getByRole('textbox', { name: /Publiczny link do publikacji/ }).fill(article);
  await detail.getByRole('button', { name: 'Zgłoś publikację' }).click();
  await expect(detail.getByText('Publikacja zgłoszona', { exact: true })).toBeVisible();
  await detail.getByRole('button', { name: 'Zgłoś emisję' }).click();
  await expect(detail.getByText('Emisja zgłoszona', { exact: true })).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Zgłoś emisję' })).toHaveCount(0);

  await page.goto('/dla-mediow?pressTab=stats');
  await expect(hub.getByRole('heading', { level: 2, name: 'Moje statystyki' })).toBeVisible();
  await checkTotals(page);
  await expect(hub.getByRole('table', { name: 'Redakcje' })).toHaveCount(0);

  const staff = await browser.newPage({ storageState: storageStateFor('admin'), baseURL: E2E.baseURL });
  try {
    await staff.goto('/admin/prasa?pressTab=reports');
    await expect(staff.getByRole('heading', { level: 2, name: 'Raporty prasowe' })).toBeVisible();
    await checkPublication(staff);
    await expect(staff.getByRole('table', { name: 'Redakcje' })).toContainText(newsroom);
    await expect(staff.locator('.press-hub')).not.toContainText(privateNote);
  } finally {
    await staff.close();
  }

  const owner = await browser.newPage({
    storageState: storageStateFor('organizer'), baseURL: E2E.baseURL, viewport: { width: 1440, height: 1150 }, locale: 'pl-PL',
  });
  try {
    await owner.goto('/dla-mediow?pressTab=reports');
    await expect(owner.getByRole('heading', { level: 2, name: 'Raporty prasowe' })).toBeVisible();
    await owner.getByRole('button', { name: 'Wybierz wydarzenie' }).click();
    const dialog = owner.getByRole('dialog', { name: 'Wybierz wydarzenie' });
    await dialog.getByRole('searchbox').fill(event.title);
    const option = dialog.getByRole('button').filter({ hasText: event.title });
    await expect(option).toContainText(`#${event.id}`);
    await option.click();
    await expect(owner.locator('.press-event-title')).toHaveText(event.title);
    await checkTotals(owner);
    await expect(owner.locator('[data-metric="newsrooms"] > dd')).toHaveText('1');
    await expect(owner.getByRole('table', { name: 'Typy mediów' })).toContainText('Portal');
    await expect(owner.locator('.press-hub')).not.toContainText(newsroom);
    await expect(owner.getByRole('button', { name: 'Drukuj / PDF' })).toBeVisible();
    const eventTable = owner.getByRole('table', { name: 'Wydarzenia', exact: true });
    const materialTable = owner.getByRole('table', { name: 'Materiały', exact: true });
    await expect(eventTable).toContainText(`Wydarzenie #${event.id}`);
    await expect(materialTable).toContainText(`Materiał #${item.id}`);
    await owner.emulateMedia({ media: 'print' });
    await expect(eventTable.getByText(`Wydarzenie #${event.id}`, { exact: false })).toBeVisible();
    await expect(materialTable.getByText(`Materiał #${item.id}`, { exact: false })).toBeVisible();
    await owner.emulateMedia({ media: 'screen' });
    const exportReady = owner.waitForEvent('download');
    await owner.getByRole('button', { name: 'Pobierz CSV' }).click();
    const file = await exportReady;
    expect(file.suggestedFilename()).toMatch(/\.csv$/);
    const csv = await readFile(await file.path(), 'utf8');
    for (const visible of [article, item.title, event.title, 'ID wydarzenia', 'ID materiału']) {
      expect(csv).toContain(visible);
    }
    for (const hidden of [reader.email, reader.username, 'Barbara Testowa', newsroom, privateNote]) {
      expect(csv).not.toContain(hidden);
    }
    await owner.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await owner.screenshot({ path: test.info().outputPath('report.png'), animations: 'disabled' });
    await owner.emulateMedia({ media: 'print' });
    await expect(owner.locator('[data-metric="publications"] > dd')).toBeVisible();
    await expect(owner.getByRole('button', { name: 'Drukuj / PDF' })).toBeHidden();
    await owner.pdf({ path: test.info().outputPath('report.pdf'), format: 'A4', printBackground: true });
    await owner.emulateMedia({ media: 'screen' });
    await owner.setViewportSize({ width: 390, height: 844 });
    await checkTotals(owner);
    expect(await owner.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await owner.locator('.press-hub [aria-label="Podsumowanie"]').evaluate(el => window.scrollBy({
      top: el.getBoundingClientRect().top - 232, behavior: 'instant',
    }));
    await owner.screenshot({ path: test.info().outputPath('report-mobile.png'), animations: 'disabled' });
    await owner.locator('input[name=to]').fill('2000-01-01');
    await expect(owner.locator('[data-metric="downloads"] > dd')).toHaveText('0');
    await expect(owner.locator(`a[href="${article}"]`)).toHaveCount(0);
    await owner.locator('input[name=from]').fill('2001-01-01');
    await expect(owner.getByRole('button', { name: 'Pobierz CSV' })).toHaveCount(0);
  } finally {
    await owner.close();
  }
});
