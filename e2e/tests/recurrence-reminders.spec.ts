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
