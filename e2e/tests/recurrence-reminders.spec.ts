import { uniqueSuffix } from '../support/api';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Obserwacje i cykle sprawdzamy tylko w lokalnej bazie E2E.');
test.use({ storageState: storageStateFor('user'), timezoneId: 'America/New_York' });

const warsawDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' });
function day(offset: number) {
  const localDay = new Date(warsawDate.format(new Date()) + 'T12:00:00Z');
  localDay.setUTCDate(localDay.getUTCDate() + offset);
  return localDay.toISOString().slice(0, 10);
}

test('Przypomnienia pomijają trwające spotkanie i blokują spóźnione terminy', async ({ api, page, seed }) => {
  const { organizer, admin, user } = seed.users;
  const ongoing = await api.createPublicEvent(organizer, admin, {
    title: 'Trwający wyjazd ' + uniqueSuffix(), start_date: day(-1) + 'T11:00', end_date: day(1) + 'T11:00',
  });
  const series = await api.createPublicEvent(organizer, admin, {
    title: 'Cotygodniowe spotkania ' + uniqueSuffix(), recurrence: 'weekly',
    start_date: day(-6) + 'T18:00', end_date: day(8) + 'T20:00',
  });
  const headers = { Authorization: 'Bearer ' + await api.token(user) };
  const path = (id: number) => '/api/auth/initiative/events/' + id + '/';
  for (const id of [ongoing.id, series.id]) {
    const response = await api.request.put(path(id), { headers, data: {} });
    expect(response.status()).toBe(200);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/moja-inicjatywa');
  const current = page.locator(`[data-watch-row="${ongoing.id}"]`);
  await expect(current.getByRole('combobox')).toBeDisabled();
  await expect(current).toContainText('Minęły wszystkie terminy');
  const next = page.locator(`[data-watch-row="${series.id}"]`);
  await expect(next).toContainText('Następne spotkanie');
  await expect(next).toContainText('18:00');
  await expect(next.locator('option[value="168"]')).toBeDisabled();
  await next.getByRole('combobox').selectOption('1');
  await expect(next.locator('time')).toHaveAttribute('datetime', new RegExp('^' + day(1) + 'T17:00:00'));
  await expect(next.locator('time')).toContainText('17:00');
  for (const id of [ongoing.id, series.id]) {
    expect((await api.request.delete(path(id), { headers })).status()).toBe(204);
  }
});

test('Ranking i profil wskazują ten sam dzień cyklu, a drugą stronę można ponowić po 503', async ({ page, seed, api }) => {
  const { organizer, admin } = seed.users;
  const series = await api.createPublicEvent(organizer, admin, {
    title: 'Jutrzejszy cykl ' + uniqueSuffix(), recurrence: 'weekly',
    start_date: day(-6) + 'T13:00', end_date: day(8) + 'T15:00',
  });
  const slug = seed.organizer.slug;
  const profile = await api.get<{ upcoming_count: number; next_upcoming_date: string }>('/api/organizers/' + slug + '/');
  const events = await api.get<{ count: number; results: { id: number }[] }>(
    '/api/events/?organizer=' + slug + '&upcoming=true&page_size=6',
  );
  expect(profile.upcoming_count).toBe(events.count);
  expect(profile.next_upcoming_date).toBe(day(1));
  expect(events.results.some(event => event.id === series.id)).toBe(true);
  await page.goto('/organizatorzy');
  const card = page.locator('[data-organizer-id]').filter({ hasText: seed.organizer.name });
  await expect(card.locator(`[data-upcoming-count="${events.count}"]`)).toBeVisible();
  await expect(card.locator('time')).toHaveAttribute('datetime', day(1));
  let fail = true;
  await page.route(url => url.pathname === '/api/events/' && url.searchParams.get('page') === '2'
    && url.searchParams.get('organizer') === slug && url.searchParams.get('upcoming') === 'true', async route => {
    if (!fail || route.request().method() !== 'GET') return route.continue();
    fail = false;
    await route.fulfill({ status: 503, headers: {
      'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin, 'Access-Control-Allow-Credentials': 'true',
    }, json: { detail: 'Przerwa w działaniu usługi.' } });
  });
  await page.goto('/organizatorzy/' + slug);
  await expect(page.locator(`time[datetime="${day(1)}"]`).first()).toBeVisible();
  const region = page.getByRole('region', { name: 'Nadchodzące wydarzenia' });
  await expect(region).toContainText(series.title);
  await expect(region).toContainText('13:00');
  await region.getByRole('button', { name: 'Następna strona' }).click();
  await expect(region.getByRole('alert')).toBeVisible();
  await expect(region).not.toContainText('Brak nadchodzących wydarzeń');
  await region.getByRole('button', { name: 'Spróbuj ponownie' }).click();
  await expect(region.locator('h4').first()).toBeVisible();
  await expect(region).not.toContainText(series.title);
  await region.getByRole('button', { name: 'Poprzednia strona' }).click();
  await expect(region).toContainText(series.title);
});
