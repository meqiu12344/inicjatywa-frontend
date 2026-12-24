import { Page } from '@playwright/test';
import { E2E } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';

const resultCards = (page: Page) => page.getByRole('main').locator('a[href^="/wydarzenia/"]').filter({ has: page.locator('article') });
const resultTitle = (page: Page, title: string) => resultCards(page).getByRole('heading', { name: title, exact: true });

test.describe('Wyszukiwarka wydarzeń', () => {
  test('pokazuje tylko publiczne, nadchodzące wydarzenia', async ({ page, seed }) => {
    await page.goto('/szukaj');
    await expect(page.getByRole('heading', { level: 2, name: /Znaleziono \d+ wydarze/ })).toBeVisible();
    await expect(resultTitle(page, seed.events.retreat.title)).toBeVisible();
    await expect(resultTitle(page, seed.events.concert.title)).toBeVisible();

    for (const key of ['pending', 'hidden', 'past'] as const) {
      await page.goto(`/szukaj?q=${encodeURIComponent(seed.events[key].title)}`);
      await expect(page.getByRole('heading', { level: 2, name: /Znaleziono/ })).toBeVisible();
      await expect(resultTitle(page, seed.events[key].title), `${key} nie powinno być na liście`).toHaveCount(0);
    }
  });

  test('wyszukiwanie po tekście zawęża wyniki', async ({ page, seed }) => {
    await page.goto('/szukaj');
    await page.getByRole('textbox', { name: 'Szukaj wydarzeń, rekolekcji, pielgrzymek...' }).fill('adwentowe');
    await page.getByRole('main').getByRole('button', { name: 'Szukaj', exact: true }).click();
    await expect(page).toHaveURL(/[?&]q=adwentowe/);
    // Odmiana liczebnika (wcześniej „Znaleziono 1 wydarzeń”).
    await expect(page.getByRole('heading', { level: 2, name: 'Znaleziono 1 wydarzenie' })).toBeVisible();
    await expect(resultTitle(page, seed.events.retreat.title)).toBeVisible();
    await expect(resultTitle(page, seed.events.concert.title)).toHaveCount(0);
  });

  test('filtr „Online” pokazuje wydarzenia online', async ({ page, seed }) => {
    await page.goto('/szukaj');
    await page.getByRole('button', { name: 'Online', exact: true }).click();
    await expect(page).toHaveURL(/[?&]online=true/);
    await expect(resultTitle(page, seed.events.webinar.title)).toBeVisible();
    await expect(resultTitle(page, seed.events.retreat.title)).toHaveCount(0);
  });

  test('Enter i lupa wybierają bieżące miasto bez czekania na listę', async ({ page, seed }) => {
    await page.goto('/szukaj');
    const city = page.getByRole('textbox', { name: 'Miasto', exact: true });
    await city.fill('Kraków');
    await city.press('Enter');
    await expect.poll(() => new URL(page.url()).searchParams.get('city')).toBe('Kraków');
    await expect(resultTitle(page, seed.events.retreat.title)).toBeVisible();
    await city.fill('Warszawa');
    await page.getByRole('main').getByRole('button', { name: 'Szukaj', exact: true }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('city')).toBe('Warszawa');
    await expect(resultTitle(page, seed.events.concert.title)).toBeVisible();
    await expect(resultTitle(page, seed.events.retreat.title)).toHaveCount(0);
  });

  test('filtry pozostają pod menu także po przewinięciu', async ({ page }) => {
    await page.goto('/szukaj');
    const main = page.getByRole('main');
    const toggle = main.getByRole('button', { name: /^(Więcej filtrów|Filtry)/ });
    for (const width of [320, 390, 1366]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => window.scrollTo({ top: 850, behavior: 'instant' }));
      await expect.poll(() => toggle.evaluate(button => {
        const rect = button.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth &&
          button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      })).toBe(true);
      await toggle.click();
      await expect(main.getByRole('combobox', { name: 'Sortowanie' })).toHaveCount(1);
      await main.getByRole('button', { name: /^Pokaż wyniki/ }).click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    }
  });

  test('filtr miasta z podpowiedzi', async ({ page, seed }) => {
    await page.goto('/szukaj');
    await page.getByRole('textbox', { name: 'Miasto' }).fill('Krak');
    await page.getByRole('button', { name: 'Kraków', exact: true }).click();
    await page.getByRole('main').getByRole('button', { name: 'Szukaj', exact: true }).click();
    await expect(resultTitle(page, seed.events.retreat.title)).toBeVisible();
    // Koncert jest w Warszawie.
    await expect(resultTitle(page, seed.events.concert.title)).toHaveCount(0);
  });

  test('paginacja przechodzi na drugą stronę wyników', async ({ page }) => {
    await page.goto('/szukaj');
    const pagination = page.getByRole('main').getByRole('navigation');
    await expect(pagination.getByRole('button', { name: 'Poprzednia' })).toBeDisabled();
    const firstPageTitles = await resultCards(page).getByRole('heading').allInnerTexts();
    expect(firstPageTitles.length).toBe(12);

    await pagination.getByRole('button', { name: 'Następna' }).click();
    await expect(pagination.getByRole('button', { name: 'Poprzednia' })).toBeEnabled();
    await expect.poll(async () => resultCards(page).getByRole('heading').first().innerText()).not.toBe(firstPageTitles[0]);
    const secondPageTitles = await resultCards(page).getByRole('heading').allInnerTexts();
    expect(secondPageTitles.filter((title) => firstPageTitles.includes(title))).toEqual([]);
  });

  test('na telefonie można zmienić stronę wyników bez przewijania w poziomie', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/szukaj');
    const pagination = page.getByRole('navigation', { name: 'Strony wyników' });
    const picker = pagination.getByRole('combobox', { name: 'Strona wyników' });
    await expect(picker).toHaveValue('1');
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect.poll(() => pagination.evaluate(nav => nav.scrollWidth <= nav.clientWidth)).toBe(true);
    }
    await picker.selectOption('2');
    await expect(page).toHaveURL(/[?&]page=2(?:&|$)/);
    await pagination.getByRole('button', { name: 'Poprzednia' }).click();
    await expect(picker).toHaveValue('1');
    await expect(pagination.getByRole('button', { name: 'Następna' })).toBeEnabled();
  });

  test('szukajka na stronie głównej przenosi do wyników', async ({ page, seed }) => {
    await page.goto('/');
    await page.getByRole('textbox', { name: 'Szukaj wydarzeń...' }).fill('Pielgrzymka');
    await page.getByRole('main').getByRole('button', { name: 'Szukaj', exact: true }).click();
    await expect(page).toHaveURL(/\/szukaj\?.*q=Pielgrzymka/);
    await expect(resultTitle(page, seed.events.pilgrimage.title)).toBeVisible();
  });
});

test.describe('Strona wydarzenia', () => {
  test('pokazuje szczegóły, klasyfikację, organizatora i lokalizację', async ({ page, seed }) => {
    await page.goto(`/wydarzenia/${seed.events.retreat.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: seed.events.retreat.title })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'O wydarzeniu' })).toBeVisible();
    await expect(page.getByText('Program obejmuje konferencję')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Rekolekcje', exact: true })).toHaveAttribute('href', '/szukaj?rodzaj=rekolekcje');
    await expect(page.getByRole('link', { name: 'Dla wszystkich' })).toBeVisible();
    await expect(page.getByText('ul. Testowa 1, Kraków')).toBeVisible();
    await expect(page.getByText('Bezpłatne')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Przejdź do Google Maps' })).toHaveAttribute('href', /google\.com\/maps/);
    await expectHealthyPage(page);
  });

  test('metadane: tytuł, opis, Open Graph i adres kanoniczny wydarzenia', async ({ page, seed }) => {
    const event = seed.events.retreat;
    await page.goto(`/wydarzenia/${event.slug}`);
    await expect(page).toHaveTitle(`${event.title} | Inicjatywa Katolicka`);
    const meta = (selector: string) => page.locator(selector).first();
    await expect(meta('meta[name="description"]')).toHaveAttribute('content', /Zapraszamy na wydarzenie przygotowane/);
    await expect(meta('meta[property="og:title"]')).toHaveAttribute('content', event.title);
    await expect(meta('meta[property="og:url"]')).toHaveAttribute('content', `${E2E.baseURL}/wydarzenia/${event.slug}`);
    await expect(meta('link[rel="canonical"]')).toHaveAttribute('href', `${E2E.baseURL}/wydarzenia/${event.slug}`);
  });

  test('wydarzenie czekające na moderację jest dostępne z linku, ale wyłączone z indeksowania', async ({ page, seed }) => {
    await page.goto(`/wydarzenia/${seed.events.pending.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: seed.events.pending.title })).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
  });

  test('link organizatora prowadzi do jego profilu z nadchodzącymi wydarzeniami', async ({ page, seed }) => {
    await page.goto(`/wydarzenia/${seed.events.retreat.slug}`);
    await page.getByRole('link', { name: new RegExp(`Organizator ${seed.organizer.name}`) }).click();
    await expect(page).toHaveURL(`/organizatorzy/${seed.organizer.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: new RegExp(seed.organizer.name) })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Nadchodzące wydarzenia' })).toBeVisible();
    await expect(page.getByRole('heading', { name: seed.events.retreat.title })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edytuj profil' })).toHaveCount(0);
  });

  test('link rodzaju wydarzenia filtruje wyszukiwarkę', async ({ page, seed }) => {
    await page.goto(`/wydarzenia/${seed.events.pilgrimage.slug}`);
    await page.getByRole('link', { name: 'Pielgrzymka', exact: true }).click();
    await expect(page).toHaveURL(/\/szukaj\?rodzaj=pielgrzymka/);
    await expect(resultTitle(page, seed.events.pilgrimage.title)).toBeVisible();
    await expect(resultTitle(page, seed.events.retreat.title)).toHaveCount(0);
  });

  test('wydarzenie płatne pokazuje cenę i link do biletów', async ({ page, seed }) => {
    await page.goto(`/wydarzenia/${seed.events.concert.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: seed.events.concert.title })).toBeVisible();
    const ticketLink = page.getByRole('link', { name: /Kup bilet zewnętrzny/ });
    await expect(ticketLink).toHaveAttribute('href', 'https://example.com/bilety');
    // Polski format kwoty (wcześniej „40.00 zł”).
    await expect(ticketLink).toContainText(/40,00\s*zł/);
    await expect(page.getByText('Płatne', { exact: true }).locator('..')).toContainText(/40,00\s*zł/);
  });

  test('wydarzenie online nie pokazuje mapy', async ({ page, seed }) => {
    await page.goto(`/wydarzenia/${seed.events.webinar.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: seed.events.webinar.title })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Przejdź do Google Maps' })).toHaveCount(0);
  });

  test('zakończone wydarzenie ma informację o zakończeniu', async ({ page, seed }) => {
    await page.goto(`/wydarzenia/${seed.events.past.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: seed.events.past.title })).toBeVisible();
    await expect(page.getByText('To wydarzenie zostało zakończone')).toBeVisible();
  });

  test('adres w formacie slug-id (z kalendarza) też działa', async ({ page, seed }) => {
    const event = seed.events.bulk1;
    await page.goto(`/wydarzenia/${event.slug}-${event.id}`);
    await expect(page.getByRole('heading', { level: 1, name: event.title })).toBeVisible();
  });

  test('przyciski udostępniania zawierają adres wydarzenia', async ({ page, seed }) => {
    await page.goto(`/wydarzenia/${seed.events.retreat.slug}`);
    const encoded = encodeURIComponent(`/wydarzenia/${seed.events.retreat.slug}`);
    await expect(page.getByRole('main').getByRole('link', { name: 'Facebook' })).toHaveAttribute('href', new RegExp(`facebook\\.com/sharer.*${encoded}`));
    await expect(page.getByRole('main').getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', new RegExp(`wa\\.me/.*${encoded}`));
  });
});

test.describe('Kalendarz', () => {
  test('pokazuje wydarzenia miesiąca i przełącza miesiące', async ({ page, seed }) => {
    await page.goto('/kalendarz');
    const monthHeading = page.getByRole('heading', { level: 2 }).filter({ hasText: /^\p{L}+ \d{4}$/u });
    const currentMonth = (await monthHeading.textContent())!.trim();

    await page.getByRole('button', { name: 'Następny miesiąc' }).click();
    await expect(monthHeading).not.toHaveText(currentMonth);
    await page.getByRole('button', { name: 'Poprzedni miesiąc' }).click();
    await expect(monthHeading).toHaveText(currentMonth);

    // Rekolekcje zaczynają się za 7 dni — w tym albo następnym miesiącu.
    const retreatLink = page.getByRole('link', { name: new RegExp(seed.events.retreat.title) });
    if (!(await retreatLink.count())) await page.getByRole('button', { name: 'Następny miesiąc' }).click();
    await retreatLink.first().click();
    await expect(page.getByRole('heading', { level: 1, name: seed.events.retreat.title })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Powrót do kalendarza' })).toBeVisible();
  });
});

test.describe('Organizatorzy', () => {
  test('katalog wyszukuje organizatora po nazwie', async ({ page, seed }) => {
    await page.goto('/organizatorzy');
    const search = page.getByRole('textbox', { name: 'Szukaj po nazwie lub opisie' });
    const result = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === '/api/organizers/' && url.searchParams.get('search') === 'Parafia Testowa';
    });
    await search.fill('Parafia Testowa');
    expect((await result).ok()).toBe(true);
    await expect(page.getByRole('heading', { name: seed.organizer.name })).toBeVisible();
    await search.fill('Nie ma takiej nazwy xyz');
    await expect(page.getByRole('heading', { name: 'Brak wyników' })).toBeVisible();
    await expect(page.getByRole('heading', { name: seed.organizer.name })).toHaveCount(0);
  });
});
