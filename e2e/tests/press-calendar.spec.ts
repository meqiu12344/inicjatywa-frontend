import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, loginViaUi, test } from '../support/fixtures';
import { Mailbox } from '../support/mailbox';

test.skip(!E2E.isLocal, 'Kalendarz i materiały sprawdzamy tylko w lokalnej bazie testowej.');

async function snapshot(page: Page, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  const clip = await page.locator('[data-press-calendar]').boundingBox();
  if (!clip) throw new Error('Nie znaleziono kalendarza redakcyjnego');
  await page.screenshot({ path: test.info().outputPath(name), fullPage: true, clip, animations: 'disabled' });
}

test('Kalendarz pokazuje terminy zgodne z uprawnieniami i zachowuje filtry po powrocie z materiału', async ({
  api, seed, page, mailbox, browser,
}) => {
  test.slow();
  const { organizer, admin } = seed.users;
  const reader = await api.register('press_calendar');
  const verification = await mailbox.waitFor(reader.email, { subject: /Potwierdź adres e-mail/ });
  await page.goto(Mailbox.link(verification, /\/verify-email\//));
  const { access } = await api.post('/api/press/access/', {
    full_name: 'Anna Testowa', newsroom: 'Radio Przystań', medium: 'radio',
    portfolio: 'https://example.org/anna', motivation: 'Zapowiedzi wydarzeń kulturalnych',
  }, reader);
  await api.post(`/api/press/admin/access/${access.id}/decision/`, { status: 'approved' }, admin);

  // Use Warsaw calendar months even on CI running in UTC, including December → January.
  const month = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date()).slice(0, 7);
  const [year, number] = month.split('-').map(Number);
  const next = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
  const tag = 'jubileusz';
  const event = await api.createPublicEvent(organizer, admin, {
    title: 'Koncert jubileuszowy w Oliwie', start_date: `${next}-15T18:00`, end_date: `${next}-15T20:00`,
  });
  const base = {
    kind: 'release', published: true, description: 'Program koncertu', event: event.id,
    author: 'Biuro koncertowe', credit: 'Festiwal', license: 'Do publikacji po embargu',
    contact_email: 'koncert@example.org', available_from: `${month}-01T00:00`,
  };
  const recipients = { audience: 'selected', selected_partners: [access.user_id] };
  const story = await api.post('/api/press/materials/', {
    ...base, ...recipients, title: `Jubileusz chóru • zapowiedź nr ${event.id}`,
    embargo_until: `${next}-10T09:30`, embargo_mode: 'block',
  }, admin);
  const internal = await api.post('/api/press/materials/', {
    ...base, title: `Jubileusz chóru • scenariusz nr ${event.id}`, audience: 'internal',
  }, admin);
  const scheduled = await api.post('/api/press/materials/', {
    ...base, ...recipients, title: `Jubileusz chóru • program nr ${event.id}`, available_from: `${next}-12T12:00`,
  }, admin);

  const staff = await browser.newPage({
    storageState: storageStateFor('admin'), baseURL: E2E.baseURL, viewport: { width: 1440, height: 1100 },
  });
  try {
    await staff.goto('/admin/prasa?pressTab=calendar');
    const desk = staff.locator('.press-hub');
    await expect(desk.getByRole('heading', { name: 'Kalendarz redakcyjny', level: 2 })).toBeVisible();
    await desk.getByRole('searchbox', { name: 'Szukaj w kalendarzu' }).fill(tag);
    const published = desk.locator('article[data-kind="publication"]');
    await expect(published.filter({ hasText: internal.title })).toBeVisible();
    await expect(published.filter({ hasText: story.title })).toBeVisible();
    await desk.getByRole('button', { name: 'Następny miesiąc' }).click();
    await expect(desk.getByLabel('Miesiąc kalendarza')).toHaveValue(next);
    await expect(published.filter({ hasText: scheduled.title })).toBeVisible();
    const concert = desk.locator('article[data-kind="event"]').filter({ hasText: event.title })
      .filter({ hasText: story.title });
    await expect(concert).toHaveCount(1);
    await expect(concert).toContainText(story.title);
    await expect(concert).toContainText(internal.title);
    await expect(concert).toContainText(scheduled.title);
    await expect(concert).toContainText('Tylko IK');
    await expect(concert).toContainText('Zaplanowano');
    await snapshot(staff, 'kalendarz-redakcja.png');
  } finally {
    await staff.close();
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await loginViaUi(page, reader, '/dla-mediow');
  const hub = page.locator('.press-hub');
  await hub.getByRole('button', { name: 'Kalendarz', exact: true }).click();
  await expect(page).toHaveURL(/[?&]pressTab=calendar(?:&|$)/);
  const search = hub.getByRole('searchbox', { name: 'Szukaj w kalendarzu' });
  await search.fill(tag);
  await expect(hub.locator('article[data-kind="publication"]').filter({ hasText: story.title })).toBeVisible();
  await expect(hub).not.toContainText(internal.title);
  await hub.getByRole('button', { name: 'Następny miesiąc' }).click();
  const monthInput = hub.getByLabel('Miesiąc kalendarza');
  await expect(monthInput).toHaveValue(next);
  const concert = hub.locator('article[data-kind="event"]').filter({ hasText: event.title });
  const embargo = hub.locator('article[data-kind="embargo"]').filter({ hasText: story.title });
  await expect(concert).toContainText(story.title);
  await expect(embargo).toBeVisible();
  await expect(hub).not.toContainText(internal.title);
  await expect(hub).not.toContainText(scheduled.title);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await snapshot(page, 'kalendarz-telefon.png');
  const grid = hub.getByRole('group', { name: 'Wybór dnia' });
  await grid.getByRole('button', { name: /, 15 .*Wydarzenia/ }).click();
  await expect(concert).toBeVisible();
  await expect(embargo).toHaveCount(0);
  await hub.getByRole('button', { name: 'Cały miesiąc' }).click();
  await expect(embargo).toBeVisible();
  await hub.getByRole('button', { name: /^Koniec embarga/ }).click();
  await expect(concert).toHaveCount(0);
  await expect(embargo).toBeVisible();
  await embargo.getByRole('link').filter({ hasText: story.title }).click();
  await expect(page).toHaveURL(new RegExp(`[?&]material=${story.id}(?:&|$)`));
  await expect(hub.getByRole('heading', { name: story.title, exact: true })).toBeVisible();
  await page.goBack();
  await expect(monthInput).toHaveValue(next);
  await expect(search).toHaveValue(tag);
  await expect(embargo).toBeVisible();
  await expect(concert).toHaveCount(0);
  await hub.getByRole('button', { name: /Wszystkie/ }).click();
  await expect(concert).toBeVisible();
});
