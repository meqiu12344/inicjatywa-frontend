import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.use({ storageState: storageStateFor('organizer') });
test.skip(!E2E.isLocal, 'Scenariusz wymaga lokalnej bazy i atrap płatności.');

const next = (page: Page) => page.getByRole('button', { name: 'Następny krok' }).click();
const posterFile = (name: string) => ({
  name,
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'),
});

async function fillEvent(page: Page) {
  await page.goto('/wydarzenia/dodaj');
  await page.getByLabel('Nazwa wydarzenia').fill('Próba ponownego przesyłania plakatu');
  await page.getByRole('radio', { name: /Własny plakat/ }).click();
  await page.locator('#graphic input[type=file]').setInputFiles(posterFile('plakat.png'));
  await expect(page.getByAltText('Podgląd plakatu')).toBeVisible();
  await next(page);
  const day = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel('Data rozpoczęcia').fill(day);
  await page.getByLabel('Godzina rozpoczęcia').fill('17:30');
  await page.getByLabel('Data zakończenia').fill(day);
  await page.getByLabel('Godzina zakończenia').fill('19:00');
  await next(page);
  await page.getByRole('group', { name: 'Rodzaj wydarzenia *' }).getByRole('button', { name: 'Nabożeństwo' }).click();
  await page.getByRole('group', { name: 'Dla kogo?' }).getByRole('button', { name: 'Rodziny' }).click();
  await page.getByRole('group', { name: 'Tematyka' }).getByRole('button', { name: 'Modlitwa' }).click();
  await next(page);
  await page.getByRole('radio', { name: /^Stacjonarne/ }).focus();
  await page.keyboard.press('ArrowRight');
  await page.locator('input[name="online_link"]').fill('https://example.com/spotkanie');
  await next(page);
  await next(page);
  await page.getByRole('textbox', { name: /Editor editing area/ }).click();
  await page.keyboard.type('Spotkanie rodzin online i wspólna modlitwa wieczorna.');
  await next(page);
  await expect(page.getByRole('heading', { name: 'Podsumowanie wydarzenia' })).toBeVisible();
}

for (const paid of [false, true]) {
  test('ponowienie plakatu po zapisie ' + (paid ? 'szkicu z darowizną' : 'publicznego wydarzenia bez wpłaty'), async ({ page }) => {
    const creates: string[] = [];
    const images: string[] = [];
    // Żadna z tych prób nie wysyła żądania utworzenia sesji płatności do serwera.
    await page.route('**/api/auth/me/', async route => {
      const response = await route.fetch();
      const account = await response.json();
      account.profile.publishes_without_moderation = true;
      await route.fulfill({ response, json: account });
    });
    await page.route('**/api/payments/create-event-*/', async route => {
      creates.push(new URL(route.request().url()).pathname);
      const data = route.request().postDataJSON();
      expect(data.event_data.graphic_type).toBe('poster');
      if (paid) expect(data).toMatchObject({ payment_type: 'donation', amount: 50 });
      await route.fulfill({ status: 201, json: {
        event_id: 813, event_slug: 'test',
        ...(paid ? { checkout_url: '/test-payment', session_id: 'mock' } : { status: 'public' }),
      } });
    });
    await page.route('**/test-payment', route => route.fulfill({ body: 'Test płatności' }));
    await page.route('**/api/events/*/upload-image/', async route => {
      expect(new URL(route.request().url()).pathname).toBe('/api/events/813/upload-image/');
      const body = route.request().postDataBuffer()?.toString('latin1') || '';
      images.push(body.match(/filename="([^"]+)"/)?.[1] || '');
      if (images.length === 1) return route.fulfill({ status: 400, json: { image: ['Błąd przesłania'] } });
      await route.fulfill({ json: { image: '/plakat.png' } });
    });

    await fillEvent(page);
    if (paid) {
      await page.getByRole('checkbox', { name: 'Tak, chcę wesprzeć Inicjatywę Katolicką' }).check();
      await page.getByRole('button', { name: '50 zł', exact: true }).click();
    }
    await page.getByRole('button', { name: paid ? 'Przekaż darowiznę · 50 zł' : 'Opublikuj bez wpłaty' }).click();
    await expect(page.getByRole('heading', { name: /Wydarzenie zapisane.*przesłać plakatu/ })).toBeVisible();
    await expect(page.getByText(paid ? /Płatność czeka na dokończenie/ : /Wydarzenie jest już publiczne/)).toBeVisible();
    await expect(page).toHaveURL(/\/wydarzenia\/dodaj$/);
    if (paid) await page.getByLabel('Zmień plik').setInputFiles(posterFile('inny.png'));
    await page.getByRole('button', { name: 'Prześlij ponownie tylko plakat' }).click();
    await expect(page).toHaveURL(paid ? /\/test-payment$/ : /\/moje-wydarzenia$/);
    expect(creates).toEqual([paid ? '/api/payments/create-event-with-payment/' : '/api/payments/create-event-free/']);
    expect(images).toEqual(['plakat.png', paid ? 'inny.png' : 'plakat.png']);
  });
}

for (const bySlug of [false, true]) {
  test('wyczyszczenie linku do biletów w edycji przez ' + (bySlug ? 'slug' : 'ID'), async ({ page, api, seed }) => {
    const original = 'https://example.com/bilety';
    const event = await api.createPublicEvent(seed.users.organizer, seed.users.admin, {
      event_type: 'paid', ticket_url: original, ticket_price: '35.00',
    });
    const edit = bySlug ? '/wydarzenia/' + event.slug + '/edytuj' : '/moje-wydarzenia/' + event.id + '/edytuj';
    const openEditor = async () => {
      await page.goto(edit);
      await expect(page.locator('input[name="title"]')).toHaveValue(event.title);
      if (bySlug) for (let i = 0; i < 4; i++) await next(page);
    };
    await openEditor();
    const link = page.locator('input[name="ticket_url"]');
    await expect(link).toHaveValue(original);
    await link.fill('');
    if (bySlug) {
      await next(page);
      await expect(page.getByRole('heading', { name: 'Podsumowanie wydarzenia' })).toBeVisible();
      // Przejście do podsumowania samo nie może zapisać zmiany.
      expect((await api.get('/api/events/' + event.id + '/')).ticket_url).toBe(original);
    }
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click();
    await expect(page).toHaveURL('/wydarzenia/' + event.slug);
    await expect(page.locator('a[href="' + original + '"]')).toHaveCount(0);
    const saved = await api.get('/api/events/' + event.id + '/');
    expect(saved.ticket_url).toBeNull();
    expect(Number(saved.ticket_price)).toBe(35);
    await openEditor();
    await expect(link).toHaveValue('');
  });
}
