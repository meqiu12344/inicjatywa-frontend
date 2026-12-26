import { E2E } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Odpowiedzi i czas przeglądarki zmieniamy tylko w izolacji.');

test('Pierwsze wyświetlenie korzysta z pięciu sekcji SSR, po minucie wracają aktualne karty i miniatury', async ({ page, api }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const start = Date.now();
  await page.clock.setFixedTime(new Date(start));
  const keys = ['gold', 'promoted', 'latest', 'top10', 'category-sliders'];
  const calls: string[] = [];
  const posters: string[] = [];
  const [event] = await api.get<Record<string, unknown>[]>('/api/events/latest/?limit=1');
  expect(event).toBeTruthy();
  const results = Array.from({ length: 15 }, (_, i) => ({
    ...event, id: 700000 + i, slug: 'nowy-' + i, title: 'Po odświeżeniu ' + i,
    image_thumbnail: 'https://res.cloudinary.com/demo/image/upload/v456/events/test-' + i + '.webp',
  }));
  await page.route(url => keys.some(key => url.pathname === '/api/events/' + key + '/'), async route => {
    const request = route.request();
    if (request.method() !== 'GET') return route.continue();
    const key = new URL(request.url()).pathname.split('/')[3];
    calls.push(key);
    await route.fulfill({
      headers: { 'Access-Control-Allow-Origin': E2E.baseURL, 'Access-Control-Allow-Credentials': 'true' },
      json: key === 'latest' ? results : [],
    });
  });
  await page.route('https://res.cloudinary.com/**', async route => {
    const url = route.request().url();
    if (url.includes('/v456/events/test-')) posters.push(url);
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420"><rect width="300" height="420" fill="navy"/></svg>',
    });
  });

  await page.goto('/');
  const reject = page.getByRole('button', { name: 'Odrzuć opcjonalne' });
  if (await reject.isVisible()) await reject.click();
  const latest = page.getByRole('region', { name: 'Najnowsze Wydarzenia' });
  await expect(latest).toBeAttached();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  expect(calls).toEqual([]);

  await page.clock.setFixedTime(new Date(start + 61_000));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await expect.poll(() => [...calls].sort()).toEqual([...keys].sort());
  const last = latest.getByRole('heading', { name: 'Po odświeżeniu 14', exact: true });
  await expect(last).toBeAttached();
  expect(posters.some(url => url.includes('/test-14.webp'))).toBe(false);
  await last.scrollIntoViewIfNeeded();
  const picture = latest.locator('[data-event-poster] img[alt="Po odświeżeniu 14"]');
  await expect(picture).toBeVisible();
  await expect.poll(() => picture.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(posters.some(url => /\/w_\d+,c_limit,q_auto:good,f_auto\/v456\/events\/test-14\.webp/.test(url))).toBe(true);
  await expect(page.getByRole('region', { name: 'Top 10' })).toHaveCount(0);
});
