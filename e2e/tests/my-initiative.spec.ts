import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Obserwacje i zmiany terminu sprawdzamy tylko w lokalnej bazie E2E.');
test.use({ storageState: storageStateFor('user') });

type Dashboard = {
  watches: { event_id: number; reminder_hours: number; changes: string[] }[];
};

const base = '/api/auth/initiative/';

async function snapshot(page: Page, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  const bounds = await page.locator('[data-initiative]').boundingBox();
  if (!bounds) throw new Error('Nie znaleziono pulpitu Moja Inicjatywa');
  await page.screenshot({
    path: test.info().outputPath(name), fullPage: true, animations: 'disabled', clip: bounds,
  });
}

test('Moja Inicjatywa zapisuje obserwacje, przypomnienie i zmianę terminu tylko dla właściciela', async ({
  api, seed, page,
}) => {
  test.setTimeout(75_000);
  const { user, organizer, admin } = seed.users;
  const event = await api.createPublicEvent(organizer, admin, { title: 'Wieczór modlitwy i uwielbienia' });
  const endpoint = base + 'events/' + event.id + '/';
  const eventButton = page.locator(`[data-watch-kind="event"][data-watch-key="${event.id}"]:visible`).first();
  const profileButton = page.locator(`[data-watch-kind="organizer"][data-watch-key="${seed.organizer.slug}"]:visible`).first();
  const row = page.locator(`[data-watch-row="${event.id}"]`);
  const reminder = row.getByRole('combobox', { name: /Przypomnienie/ });
  const alert = page.locator(`[data-initiative-alert="${event.id}"]`);
  const watched = async () => (await api.get<Dashboard>(base, user)).watches.find(w => w.event_id === event.id);
  const update = (method: string) => page.waitForResponse(response => (
    (response.request().headers()['x-http-method-override'] || response.request().method()) === method
    && new URL(response.url()).pathname === endpoint
  ));

  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto(`/wydarzenia/${event.slug}-${event.id}`);
  await expect(eventButton).toHaveAttribute('aria-pressed', 'false');
  const [saved] = await Promise.all([update('PUT'), eventButton.click()]);
  expect(saved.ok()).toBe(true);
  await expect(eventButton).toHaveAttribute('aria-pressed', 'true');

  await page.goto(`/organizatorzy/${seed.organizer.slug}`);
  await expect(profileButton).toHaveAttribute('aria-pressed', 'false');
  await profileButton.click();
  await expect(profileButton).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/moja-inicjatywa');
  await expect(page.getByRole('heading', { name: 'Moja Inicjatywa', level: 1 })).toBeVisible();
  await expect(row).toContainText(event.title);
  const [updated] = await Promise.all([update('PATCH'), reminder.selectOption('168')]);
  expect(updated.ok()).toBe(true);
  await expect.poll(async () => (await watched())?.reminder_hours).toBe(168);
  const other = await api.get<Dashboard>(base, organizer);
  expect(other.watches.some(w => w.event_id === event.id)).toBe(false);

  const changedDay = new Date(Date.now() + 32 * 86400_000).toISOString().slice(0, 10);
  const changed = await api.request.patch(`/api/events/${event.id}/`, {
    headers: { Authorization: `Bearer ${await api.token(organizer)}` },
    data: { start_date: changedDay + 'T19:00', end_date: changedDay + 'T21:00' },
  });
  expect(changed.ok()).toBe(true);
  if (await api.eventStatus(event.id, organizer) === 'pending') await api.approveEvent(event.id, admin);
  await expect.poll(async () => (await watched())?.changes).toContain('schedule');
  await page.reload();
  await expect(reminder).toHaveValue('168');
  await expect(alert).toBeVisible();
  const day = page.locator('[data-calendar-day="' + changedDay + '"]');
  for (let month = 0; month < 2 && !await day.count(); month++) {
    await page.getByRole('button', { name: 'Następny miesiąc', exact: true }).click();
  }
  await expect(day).toHaveAttribute('aria-label', /liczba wydarzeń/);
  await day.click();
  await expect(page.locator('[data-personal-calendar]').getByRole('link', { name: new RegExp(event.title) })).toBeVisible();
  await snapshot(page, 'pulpit-desktop.png');
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await snapshot(page, 'pulpit-mobile.png');

  await alert.getByRole('button', { name: 'Oznacz jako przeczytane' }).click();
  await expect.poll(async () => (await watched())?.changes).toEqual([]);
  await expect(alert).toHaveCount(0);
  const [removed] = await Promise.all([update('DELETE'), row.getByRole('button', { name: /Przestań obserwować/ }).click()]);
  expect(removed.ok()).toBe(true);
  await expect(row).toHaveCount(0);
  await expect.poll(watched).toBeUndefined();

  await page.goto(`/organizatorzy/${seed.organizer.slug}`);
  await expect(profileButton).toHaveAttribute('aria-pressed', 'true');
  await profileButton.click();
  await expect(profileButton).toHaveAttribute('aria-pressed', 'false');
});

test('Skrót na telefonie otwiera pulpit, a gość wraca przez logowanie', async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/regulamin');
  const header = page.getByRole('banner');
  await header.getByRole('button', { name: 'Menu', exact: true }).click();
  await header.getByRole('link', { name: 'Moja Inicjatywa', exact: true }).click();
  await expect(page.locator('[data-personal-calendar]')).toBeVisible();
  await page.getByRole('button', { name: 'Następny miesiąc', exact: true }).click();
  await page.getByRole('button', { name: 'Dziś', exact: true }).click();
  const guest = await browser.newPage({ baseURL: E2E.baseURL, storageState: { cookies: [], origins: [] } });
  try {
    let calls = 0;
    guest.on('request', req => { if (new URL(req.url()).pathname.includes(base)) calls++; });
    await guest.goto('/moja-inicjatywa');
    await expect(guest).toHaveURL(/\/logowanie\?redirect=(%2F|\/)moja-inicjatywa/);
    await expect(guest.locator('[data-watch-row]')).toHaveCount(0);
    expect(calls).toBe(0);
  } finally {
    await guest.close();
  }
});
