import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Przewodnik sprawdzamy tylko na lokalnych kontach E2E.');

const events = '/moje-wydarzenia';
const dashboard = events + '/statystyki';
const promo = events + '/promocja';
const start = events + '?przewodnik=start';
const trigger = (page: Page) => page.getByRole('button', { name: 'Przewodnik organizatora', exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const plan = (page: Page) => dialog(page).getByRole('heading', { name: 'Co chcesz zrobić?' });
const control = (page: Page, name: string) => dialog(page).getByRole('button', { name, exact: true });

async function checkStep(page: Page) {
  await expect(dialog(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const card = document.querySelector('[data-guide-card]')?.getBoundingClientRect();
    const spot = document.querySelector('[data-guide-highlight]')?.getBoundingClientRect();
    const fits = (rect: DOMRect) => rect.width > 0 && rect.height > 0 &&
      rect.left >= -1 && rect.top >= -1 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1;
    return !!card && !!spot && fits(card) && fits(spot) &&
      (card.bottom <= spot.top || spot.bottom <= card.top || card.right <= spot.left || spot.right <= card.left);
  }), { message: 'Dymek i wyróżnienie powinny być widoczne w całości i nie zasłaniać się nawzajem' }).toBe(true);
}

async function completeTour(page: Page) {
  for (let step = 1; step <= 10; step++) {
    await checkStep(page);
    const finish = control(page, 'Zakończ');
    if (await finish.isVisible()) {
      expect(step).toBeGreaterThanOrEqual(4);
      await finish.click();
      await expect(dialog(page)).toBeHidden();
      return;
    }
    const card = page.locator('[data-guide-card]');
    const before = await card.innerText();
    await control(page, 'Dalej').click();
    await expect.poll(() => card.innerText()).not.toBe(before);
  }
  throw new Error('Nie udało się dotrzeć do końca przewodnika');
}

test('Gość z linkiem do przewodnika trafia na logowanie', async ({ page }) => {
  await page.goto(start);
  await expect(page).toHaveURL(/\/logowanie\?/);
  await expect(dialog(page)).toBeHidden();
});

test.describe('Konto bez uprawnień organizatora', () => {
  test.use({ storageState: storageStateFor('user') });

  test('Parametr przewodnika nie odblokowuje narzędzi organizatora', async ({ page }) => {
    await page.goto(start);
    await expect(page.getByRole('heading', { level: 1, name: 'Moje wydarzenia' })).toBeVisible();
    await expect(trigger(page)).toHaveCount(0);
    await expect(dialog(page)).toBeHidden();
    await page.goto(dashboard + '?przewodnik=kroki');
    await expect(page.getByRole('heading', { name: 'Brak dostępu' })).toBeVisible();
    await expect(dialog(page)).toBeHidden();
  });
});

test.describe('Przewodnik organizatora', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('Na telefonie można przejść od listy wydarzeń do statystyk i obejrzeć wszystkie kroki', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(start);
    await expect(plan(page)).toBeVisible();
    await dialog(page).getByText('Statystyki i rozwój', { exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === dashboard);
    await completeTour(page);
    await expect(trigger(page)).toBeVisible();
  });

  test('Plan, cofanie i zamykanie działają bez zmian w wydarzeniach', async ({ page }) => {
    const writes: string[] = [];
    page.on('request', request => {
      if (/^(POST|PUT|PATCH|DELETE)$/.test(request.method()) && new URL(request.url()).pathname.startsWith('/api/events/')) {
        writes.push(request.method());
      }
    });
    await page.goto(events);
    await expect(trigger(page)).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    await trigger(page).click();
    await expect(plan(page)).toBeVisible();
    const list = dialog(page).getByText('Moje wydarzenia', { exact: true });
    await list.click();
    await checkStep(page);
    const card = page.locator('[data-guide-card]');
    const first = await card.innerText();
    await control(page, 'Dalej').click();
    await expect.poll(() => card.innerText()).not.toBe(first);
    await control(page, 'Wstecz').click();
    await expect.poll(() => card.innerText()).toBe(first);
    await control(page, 'Plan').click();
    await expect(plan(page)).toBeVisible();
    await list.click();
    await completeTour(page);
    await trigger(page).click();
    await expect(plan(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    expect(writes).toEqual([]);
  });

  test('Pulpit prowadzi do promocji, po zamknięciu można wyszukać wydarzenie', async ({ page, seed }) => {
    await page.goto(dashboard);
    await trigger(page).click();
    await dialog(page).getByText('Materiały do promocji', { exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === promo);
    await checkStep(page);
    await control(page, 'Zamknij przewodnik').click();
    await expect(dialog(page)).toBeHidden();
    await page.getByPlaceholder('Szukaj wydarzenia').fill(seed.events.retreat.title);
    await expect(page.getByRole('link', { name: seed.events.retreat.title })).toBeVisible();
  });


  test('Po wybraniu miejsca przewodnik oddaje fokus wyszukiwarce, nie zmienia filtra', async ({ page }) => {
    await page.goto(events);
    const search = page.locator('[data-guide="find-event"]');
    await search.fill('nie ma takiego tytułu');
    await trigger(page).click();
    await dialog(page).getByText('Moje wydarzenia', { exact: true }).click();
    await dialog(page).getByRole('button', { name: /Znajdź wydarzenie po tytule/ }).click();
    await expect(dialog(page)).toContainText('Wpisz fragment nazwy');
    await control(page, 'Zamknij i zostań w tym miejscu').click();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('nie ma takiego tytułu');
  });

  test('Przewodnik przy grafice zachowuje poprawki i pomija kolory w trybie QR', async ({ page, seed }) => {
    await page.setViewportSize({ width: 390, height: 812 });
    await page.goto(promo);
    await page.getByPlaceholder('Szukaj wydarzenia').fill(seed.events.retreat.title);
    await trigger(page).click();
    await dialog(page).getByText('Materiały do promocji', { exact: true }).click();
    await control(page, 'Dalej').click();
    await dialog(page).getByRole('link', { name: 'Otwórz z przewodnikiem' }).click();
    await expect(dialog(page)).toContainText('Dopasuj format do odbiorcy');
    await expect(page).toHaveURL(promo + '?wydarzenie=' + seed.events.retreat.id);
    await completeTour(page);
    const draft = page.getByLabel('Tekst zaproszenia');
    await draft.fill('Tekst zaproszenia po korekcie');
    await page.getByRole('button', { name: /Kod QR/ }).click();
    await trigger(page).click();
    await dialog(page).getByText('Materiały do promocji', { exact: true }).click();
    await checkStep(page);
    await expect(dialog(page).getByRole('button', { name: /Sprawdź wygląd grafiki/ })).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(dialog(page)).toContainText('Zapisz gotową grafikę');
    await page.keyboard.press('Escape');
    await expect(draft).toHaveValue('Tekst zaproszenia po korekcie');
  });

  test('Plan otwiera kontekstową pomoc w pustym formularzu', async ({ page }) => {
    await page.goto(start);
    await dialog(page).getByText('Dodawanie wydarzenia', { exact: true }).click();
    await expect(page.getByRole('region', { name: 'Wskazówki do formularza' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Nazwa wydarzenia' })).toBeEmpty();
    await expect(dialog(page)).toBeHidden();
  });
});
