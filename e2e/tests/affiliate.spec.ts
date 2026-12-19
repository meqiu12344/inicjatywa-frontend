import { devices, type Locator } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

// Liczniki IK ignorują roboty. Używamy profilu zwykłej przeglądarki wyłącznie na lokalnej bazie.
test.use({ userAgent: devices['Desktop Chrome'].userAgent });
test.skip(!E2E.isLocal, 'Symulacja afiliacji działa wyłącznie na lokalnych danych E2E');

test('panel sieci oddziela symulacje i nie aktywuje prawdziwego ruchu na localhost', async ({ browser }) => {
  const admin = await browser.newPage({
    baseURL: E2E.baseURL, storageState: storageStateFor('admin'), viewport: { width: 390, height: 844 },
  });
  try {
    await admin.route(url => ![E2E.apiURL, E2E.baseURL].includes(url.origin), route => route.abort());
    await admin.goto('/admin/afiliacja');
    await admin.getByRole('button', { name: 'Ustawienia sieci' }).click();
    await expect(admin.getByText('Brak połączenia', { exact: true })).toHaveCount(2);
    for (const [name, id, label] of [['Tradedoubler', 'Website ID', 'Token CONVERSIONS'],
      ['Awin', 'Publisher ID', 'Personal Access Token']]) {
      const card = admin.getByRole('region', { name });
      await card.getByLabel(id).fill('12345');
      const field = card.getByLabel(label);
      await field.fill('a'.repeat(40));
      const confirm = card.getByRole('checkbox');
      await expect(confirm).not.toBeChecked();
      await confirm.check();
      await card.getByRole('button', { name: /Sprawdź i włącz linki/ }).click();
      await expect(card.getByRole('alert')).toContainText('IK Test');
      await expect(field).toHaveValue('');
      await expect(confirm).not.toBeChecked();
    }
    await expect(admin.getByText('Brak połączenia', { exact: true })).toHaveCount(2);
    await admin.getByRole('button', { name: 'Wyniki sieci' }).click();
    await expect(admin.getByText(/Brak kliknięć w linki sieci/)).toBeVisible();
    await expect(admin.getByText('Otwórz symulację')).toHaveCount(0);
    expect(await admin.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally {
    await admin.close();
  }
});

async function checkReport(row: Locator, refunded: boolean) {
  const expected = {
    'Kliknięcia': '1',
    'Sprzedaże': refunded ? '0' : '1',
    'Zwroty': refunded ? '1' : '0',
    'Sprzedaż netto': refunded ? '0,00 zł' : '200,00 zł',
    'Prowizja': refunded ? '0,00 zł' : '1,60 zł',
    'Konwersja': refunded ? '0%' : '100%',
  };
  for (const [label, value] of Object.entries(expected)) {
    await expect(row.locator(`td[data-label="${label}"]`)).toHaveText(value, { useInnerText: true });
  }
}

test('eBilet — link na karcie, kliknięcie, testowa sprzedaż i zwrot w raporcie', async ({
  api, seed, page, browser, pageErrors,
}) => {
  const seller = 'https://www.ebilet.pl/muzyka/test';
  const event = await api.createPublicEvent(seed.users.organizer, seed.users.admin, {
    event_type: 'paid', is_free: false, ticket_url: seller, ticket_price: '150.00',
  });
  const outsideIK = (url: URL) => ![E2E.apiURL, E2E.baseURL].includes(url.origin);
  await page.context().route(outsideIK, route => route.abort());
  await page.goto(`/wydarzenia/${event.id}`);
  const ticket = page.getByRole('link', { name: /Kup bilet zewnętrzny/ });
  await expect(ticket).toHaveAttribute('href', `${E2E.apiURL}/api/statistics/affiliate/go/${event.id}/`);

  const [simulator, tracking] = await Promise.all([
    page.context().waitForEvent('page'),
    page.waitForResponse(response => response.url().endsWith('/api/statistics/track/interaction/')
      && response.request().method() === 'POST' && response.request().postDataJSON().type === 'cta_click'),
    ticket.click(),
  ]);
  expect(await tracking.json()).toMatchObject({ recorded: true });
  simulator.on('pageerror', error => pageErrors.push(error.message));
  await expect(simulator).toHaveURL(url => url.origin === E2E.baseURL && /^\/bilety\/afiliacja\/[\da-f-]{36}\/?$/.test(url.pathname));
  await expect(simulator.getByText('Zapisano kliknięcie')).toBeVisible();
  await expect(simulator.getByRole('link', { name: /bez afiliacji/ })).toHaveAttribute('href', seller);
  await simulator.getByLabel('Wartość sprzedaży netto (zł)').fill('200,00');
  await simulator.getByRole('button', { name: 'Symuluj zakup' }).click();
  await expect(simulator.getByText('Zapisano zakup testowy')).toBeVisible();
  await expect(simulator.getByTestId('affiliate-commission')).toHaveText('1,60 zł');

  // Oddzielny kontekst administratora nie zmienia sesji kupującego.
  const admin = await browser.newPage({ baseURL: E2E.baseURL, storageState: storageStateFor('admin') });
  try {
    admin.on('pageerror', error => pageErrors.push(error.message));
    await admin.route(outsideIK, route => route.abort());
    await admin.goto('/admin/afiliacja');
    await admin.getByRole('searchbox', { name: 'Szukaj wydarzenia' }).fill(`#${event.id}`);
    const row = admin.locator(`tr[data-event-id="${event.id}"]`);
    await expect(row).toContainText(event.title);
    await expect(row).toContainText('eBilet');
    await checkReport(row, false);

    await simulator.getByRole('button', { name: 'Symuluj zwrot' }).click();
    await expect(simulator.getByText('Zapisano zwrot testowy')).toBeVisible();
    await expect(simulator.getByTestId('affiliate-commission')).toHaveText('0,00 zł');
    await admin.getByRole('button', { name: 'Odśwież' }).click();
    await checkReport(row, true);
  } finally {
    await admin.close();
  }
});
