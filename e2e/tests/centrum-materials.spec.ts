import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';
import type { SeedEvent } from '../support/seed';

test.skip(!E2E.isLocal, 'Materiały promocyjne sprawdzamy tylko na lokalnych kontach E2E.');

const studio = '/moje-wydarzenia/promocja';
const forEvent = (id: number) => studio + '?wydarzenie=' + id;
const pngButton = /^Pobierz PNG/i;

async function selectEvent(page: Page, event: SeedEvent) {
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Centrum promocji', level: 1 })).toBeVisible();
  await main.getByPlaceholder('Szukaj wydarzenia').fill(event.title);
  await main.getByRole('link', { name: event.title }).click();
  await expect(page).toHaveURL(forEvent(event.id));
  await expect(main.getByLabel('Tytuł na grafice')).toHaveValue(event.title);
  await expect(main.getByLabel('Tekst zaproszenia')).toHaveValue(new RegExp('/wydarzenia/' + event.id + '\\b'));
  await expectHealthyPage(page);
}

async function downloadGraphic(page: Page, format: RegExp, width: number, height: number) {
  const main = page.getByRole('main');
  await main.getByRole('button', { name: format }).click();
  const preview = main.locator('canvas:visible');
  await expect(preview).toHaveAttribute('width', String(width));
  await expect(preview).toHaveAttribute('height', String(height));
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    main.getByRole('button', { name: pngButton }).click(),
  ]);
  expect(await file.failure()).toBeNull();
  expect(file.suggestedFilename()).toMatch(/\.png$/i);
  const png = await readFile(await file.path());
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(png.toString('ascii', 12, 16)).toBe('IHDR');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
}

async function expectNoEditor(page: Page) {
  await expectHealthyPage(page);
  const main = page.getByRole('main');
  await expect(main.getByLabel('Tekst zaproszenia')).toHaveCount(0);
  await expect(main.getByRole('button', { name: pngButton })).toHaveCount(0);
  await expect(main.locator('canvas')).toHaveCount(0);
}

test('Gość z linkiem do generatora widzi logowanie', async ({ page, seed }) => {
  await page.goto(forEvent(seed.events.retreat.id));
  await expect(page.getByRole('main').getByRole('link', { name: 'Zaloguj się', exact: true })).toBeVisible();
  await expectNoEditor(page);
});

test.describe('Konto bez własnego wydarzenia', () => {
  test.use({ storageState: storageStateFor('user') });

  test('Podanie identyfikatora cudzego wydarzenia nie otwiera edytora', async ({ page, seed }) => {
    await page.goto(forEvent(seed.events.retreat.id));
    const main = page.getByRole('main');
    await expect(main.getByRole('alert')).toContainText('Nie masz dostępu');
    await expectNoEditor(page);
  });
});

test.describe('Materiały organizatora', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('Z pulpitu na telefonie można pobrać post, relację i kod QR w docelowych rozmiarach', async ({ page, seed }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/moje-wydarzenia/statystyki');
    await page.getByRole('main').getByRole('link', { name: 'Centrum promocji', exact: true }).click();
    await expect(page).toHaveURL(studio);
    await selectEvent(page, seed.events.retreat);
    await downloadGraphic(page, /^Post/i, 1080, 1350);
    await downloadGraphic(page, /^Relacja/i, 1080, 1920);
    await downloadGraphic(page, /^Kod QR/i, 1024, 1024);
  });

  test('Pełna sala pozwala pobrać komunikat bez zachęt do zapisów', async ({ page, seed }) => {
    const id = seed.events.retreat.id;
    await page.route(url => url.pathname === '/api/events/' + id + '/', async route => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      const data = await response.json();
      await route.fulfill({ response, json: {
        ...data, event_type: 'free', participant_limit: 20, registrations_count: 20,
        is_limited: false, is_fully_booked: false, registration_full: true,
        meta_description: 'Zapisz się już teraz!',
      } });
    });
    await page.goto(forEvent(id));
    const main = page.getByRole('main');
    await expect(main.getByText(/dodaliśmy informację o braku wolnych miejsc/)).toBeVisible();
    const text = main.getByLabel('Tekst zaproszenia');
    await expect(text).toHaveValue(/Brak wolnych miejsc/);
    await expect(text).not.toHaveValue(/Zapraszamy|Zapisz się|Wstęp wolny/);
    await main.getByRole('button', { name: 'Ogłoszenie parafialne' }).click();
    await expect(text).toHaveValue(/Brak wolnych miejsc/);
    await expect(text).not.toHaveValue(/Zapraszamy|Zapisz się|Wstęp wolny/);
    await downloadGraphic(page, /^Post/i, 1080, 1350);
  });

  test('Obie wersje tekstu przyjmują termin i miejsce dopiero po potwierdzeniu, bez utraty dopisków', async ({ page, seed }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(forEvent(seed.events.retreat.id));
    const main = page.getByRole('main');
    const text = main.getByLabel('Tekst zaproszenia');
    const before = await text.inputValue();
    await text.fill(before + '\nWejście od ogrodu.');
    await main.getByLabel('Termin', { exact: true }).fill('Sobota o 18.30');
    await main.getByLabel('Miejsce', { exact: true }).fill('Aula w Toruniu');
    await expect(text).toHaveValue(before + '\nWejście od ogrodu.');
    await main.getByRole('button', { name: 'Zastosuj termin i miejsce w obu tekstach' }).click();
    await expect(text).toHaveValue(/Sobota o 18\.30.*Aula w Toruniu.*Wejście od ogrodu\./s);
    await main.getByRole('button', { name: 'Ogłoszenie parafialne' }).click();
    await expect(text).toHaveValue(/Sobota o 18\.30 · Aula w Toruniu/);
    await text.fill('Własne ogłoszenie');
    await main.getByLabel('Termin', { exact: true }).fill('Niedziela o 17.00');
    await main.getByRole('button', { name: 'Zastosuj w zaproszeniu' }).click();
    await expect(text).toHaveValue('Własne ogłoszenie');
    await expect(main.getByText(/Sprawdź ręcznie termin i miejsce w ogłoszeniu/)).toBeVisible();
    await main.getByRole('button', { name: 'Zaproszenie', exact: true }).click();
    await expect(text).toHaveValue(/Niedziela o 17\.00.*Wejście od ogrodu\./s);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('Po ostatnim spotkaniu cyklu lista i studio wyjaśniają brak terminu', async ({ page, seed }) => {
    const { id } = seed.events.retreat;
    const exhausted = { recurrence: 'weekly', next_occurrence: null };
    await page.route(url => url.pathname === '/api/events/my/', async route => {
      const response = await route.fetch();
      const data = await response.json();
      const event = data.results.find((item: { id: number }) => item.id === id);
      await route.fulfill({ response, json: { ...data, next: null, count: 1, results: [{ ...event, ...exhausted }] } });
    });
    await page.route(url => url.pathname === '/api/events/' + id + '/', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json(), ...exhausted } });
    });
    await page.goto('/moje-wydarzenia');
    await expect(page.getByText(/Brak kolejnego terminu w tym cyklu/)).toBeVisible();
    await expect(page.locator('a[href="' + forEvent(id) + '"]')).toHaveCount(0);
    await page.goto(studio);
    await expect(page.getByText('Brak kolejnego terminu w opublikowanych cyklach')).toBeVisible();
    await page.goto(forEvent(id));
    await expect(page.getByText(/Brak kolejnego terminu w tym cyklu/)).toBeVisible();
    await expectNoEditor(page);
  });

  test('Korekty materiałów nie przechodzą do kolejnego wydarzenia ani nie zmieniają oryginału', async ({ page, seed }) => {
    const main = page.getByRole('main');
    await page.goto(studio);
    await selectEvent(page, seed.events.retreat);
    const title = main.getByLabel('Tytuł na grafice');
    const invitation = main.getByLabel('Tekst zaproszenia');
    const original = await invitation.inputValue();
    await title.fill('Tytuł tylko na plakacie');
    await invitation.fill('Własne zaproszenie E2E');
    await expect(title).toHaveValue('Tytuł tylko na plakacie');
    await expect(invitation).toHaveValue('Własne zaproszenie E2E');
    await main.getByText('Zmień wydarzenie', { exact: true }).click();
    await selectEvent(page, seed.events.webinar);
    await expect(invitation).not.toHaveValue(/Własne zaproszenie E2E/);
    await main.getByText('Zmień wydarzenie', { exact: true }).click();
    await selectEvent(page, seed.events.retreat);
    await expect(invitation).toHaveValue(original);
  });
});
