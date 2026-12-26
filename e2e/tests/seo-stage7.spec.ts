import { E2E } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Lokalny portal testowy z wyłączoną indeksacją.');

test('XML zawiera docelowe adresy i karta zwraca kanoniczny adres oraz potwierdzony termin', async ({ request, page, seed }) => {
  const robots = await request.get('/robots.txt');
  expect(await robots.text()).toMatch(/Disallow: \/\s*$/m);
  const response = await request.get('/sitemap.xml');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/xml');
  expect(response.headers()['x-robots-tag']).toContain('noindex');
  const xml = await response.text();
  const urls = await page.evaluate(source => {
    const doc = new DOMParser().parseFromString(source, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('Błąd XML');
    return Array.from(doc.getElementsByTagNameNS('*', 'loc'), loc => loc.textContent);
  }, xml);
  expect(new Set(urls).size).toBe(urls.length);
  expect(urls).toContain(E2E.baseURL + '/kalendarz');
  expect(urls).not.toContain(E2E.baseURL + '/login/');
  expect(urls).not.toContain(E2E.baseURL + '/register/');
  const event = seed.events.pilgrimage;
  const url = E2E.baseURL + '/wydarzenia/' + event.slug;
  expect(urls).toContain(url);
  const document = await page.goto(url);
  expect(document?.status()).toBe(200);
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', url);
  const script = page.locator('script[type="application/ld+json"]');
  await expect(script).toHaveCount(1);
  expect(JSON.parse((await script.textContent())!)).toMatchObject({
    '@type': 'Event', url, startDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}/),
  });
  await expect(page.locator('meta[name=robots]').first()).toHaveAttribute('content', /noindex/);
});

test('Opis i tytuł wyszukiwarki, kalendarza i katalogu organizatorów są różne', async ({ page }) => {
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const url of ['/szukaj', '/kalendarz', '/organizatorzy']) {
    await page.goto(url);
    const title = await page.title();
    expect(title).not.toBe('Inicjatywa Katolicka');
    titles.add(title);
    const desc = await page.locator('meta[name=description]').getAttribute('content');
    expect(desc).toBeTruthy();
    descriptions.add(desc!);
  }
  expect(titles.size).toBe(3);
  expect(descriptions.size).toBe(3);
});
