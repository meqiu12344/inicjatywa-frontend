import { Page } from '@playwright/test';
import { uniqueSuffix } from '../support/api';
import { storageStateFor } from '../support/env';
import { expect, loginViaUi, test } from '../support/fixtures';

/** Otwiera kartę wydarzenia na liście „Moje wydarzenia” (wyszukiwarka listy zawęża do jednego). */
async function findInMyEvents(page: Page, title: string) {
  await page.goto('/moje-wydarzenia');
  await page.getByRole('textbox', { name: 'Szukaj po tytule wydarzenia...' }).fill(title);
  await expect(page.getByRole('heading', { level: 3, name: title })).toBeVisible();
}

test.describe('Zostań organizatorem', () => {
  test('wniosek użytkownika → akceptacja admina → może dodawać wydarzenia', async ({ page, api, browser }) => {
    test.slow(); // kilka sesji, maile i moderacja — najdłuższy scenariusz
    const account = await api.register('kandydat');
    const organization = `Wspólnota Testowa ${uniqueSuffix()}`;

    // Użytkownik bez roli organizatora trafia z „Dodaj wydarzenie” na formularz wniosku.
    await loginViaUi(page, account);
    await page.goto('/wydarzenia/dodaj');
    await expect(page).toHaveURL(/\/zostan-organizatorem/);
    await page.getByRole('textbox', { name: /Nazwa organizacji/ }).fill(organization);
    await page.getByPlaceholder(/Opisz czym zajmuje się/).fill('Organizujemy spotkania modlitewne i rekolekcje dla młodzieży w naszej parafii.');
    await page.getByPlaceholder(/Opisz jakie wydarzenia chcesz/).fill('Chcemy publikować nasze rekolekcje i koncerty, aby dotrzeć do większej liczby osób.');
    await page.getByRole('button', { name: 'Złóż wniosek' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Wniosek został złożony!' })).toBeVisible();

    // Administrator zatwierdza wniosek w panelu (osobna sesja przeglądarki).
    const adminContext = await browser.newContext({ storageState: storageStateFor('admin') });
    const admin = await adminContext.newPage();
    await admin.goto('/admin/wnioski-organizatorow');
    await admin.getByRole('button', { name: 'Oczekujące' }).click();
    await admin.getByRole('heading', { level: 3, name: organization }).click();
    await admin.getByRole('link', { name: 'Pełne szczegóły wniosku' }).click();
    await expect(admin.getByRole('heading', { level: 1, name: 'Szczegóły wniosku organizatora' })).toBeVisible();
    await expect(admin.getByText('Organizujemy spotkania modlitewne')).toBeVisible();
    admin.once('dialog', (dialog) => dialog.accept());
    await admin.getByRole('button', { name: 'Zatwierdź wniosek' }).click();
    await expect(admin.getByText('Zatwierdzony').first()).toBeVisible();
    await adminContext.close();

    // Po ponownym zalogowaniu użytkownik ma rolę organizatora i dostęp do formularza.
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
    await loginViaUi(page, account);
    await page.goto('/wydarzenia/dodaj');
    await expect(page.getByRole('heading', { level: 1, name: 'Dodaj wydarzenie' })).toBeVisible();
  });
});

test.describe('Panel organizatora', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('dodanie wydarzenia formularzem krok po kroku trafia do moderacji', async ({ page }) => {
    test.slow(); // kilka sesji, maile i moderacja — najdłuższy scenariusz
    const title = `Różaniec w plenerze ${uniqueSuffix()}`;
    const next = () => page.getByRole('button', { name: 'Następny krok' }).click();

    await page.goto('/wydarzenia/dodaj');
    // 1. Podstawowe
    await page.getByRole('textbox', { name: 'Nazwa wydarzenia' }).fill(title);
    await expect(page.getByRole('radio', { name: /Gotowa Karta IK/ })).toBeChecked();
    await next();
    // 2. Termin
    await expect(page.getByRole('heading', { name: 'Termin wydarzenia' })).toBeVisible();
    const start = new Date(Date.now() + 40 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    await page.getByLabel('Data rozpoczęcia').fill(start);
    await page.getByLabel('Godzina rozpoczęcia').fill('17:30');
    await page.getByLabel('Data zakończenia').fill(start);
    await page.getByLabel('Godzina zakończenia').fill('19:00');
    await next();
    // 3. Charakter
    await page.getByRole('group', { name: 'Rodzaj wydarzenia *' }).getByRole('button', { name: 'Nabożeństwo' }).click();
    await page.getByRole('group', { name: 'Dla kogo?' }).getByRole('button', { name: 'Rodziny' }).click();
    await page.getByRole('group', { name: 'Tematyka' }).getByRole('button', { name: 'Modlitwa' }).click();
    await page.getByRole('textbox', { name: 'Wpisz tag i naciśnij Enter' }).fill('różaniec');
    await page.keyboard.press('Enter');
    await next();
    // 4. Lokalizacja — online, żeby nie zależeć od geokodowania adresu. Forma uczestnictwa to prawdziwe
    // radio (wcześniej display:none — bez klawiatury i czytnika ekranu), wybierane strzałkami.
    const onsite = page.getByRole('radio', { name: /^Stacjonarne/ });
    await expect(onsite).toBeChecked();
    await onsite.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: /^Online/ })).toBeChecked();
    await page.locator('input[name="online_link"]').fill('https://example.com/rozaniec');
    await next();
    // 5. Uczestnicy — domyślnie bez limitu i bezpłatne
    await expect(page.getByRole('checkbox', { name: 'Brak limitu uczestników' })).toBeChecked();
    await next();
    // 6. Opis (CKEditor)
    await page.getByRole('textbox', { name: /Editor editing area/ }).click();
    await page.keyboard.type('Wspólna modlitwa różańcowa w drodze. Zabierz różaniec i wygodne buty.');
    await next();
    // 7. Wsparcie i podsumowanie
    await expect(page.getByRole('heading', { name: 'Podsumowanie wydarzenia' })).toBeVisible();
    await expect(page.getByText(title)).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Tak, chcę wesprzeć Inicjatywę Katolicką' })).not.toBeChecked();
    await expect(page.getByRole('button', { name: '10 zł', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Wyślij do sprawdzenia bez wpłaty' }).click();

    await expect(page).toHaveURL(/\/moje-wydarzenia$/);
    await findInMyEvents(page, title);
    await expect(page.getByRole('region', { name: 'Status wydarzenia' }).first()).toContainText('Do moderacji');

    // Do czasu akceptacji wydarzenie nie jest na liście publicznej.
    await page.goto(`/szukaj?q=${encodeURIComponent(title)}`);
    await expect(page.getByRole('heading', { level: 3, name: title })).toHaveCount(0);
  });

  test('podsumowanie rozdziela bezpłatne zgłoszenie, darowiznę i zamówienie plakatu', async ({ page }) => {
    await page.goto('/wydarzenia/dodaj');
    await page.getByRole('textbox', { name: 'Nazwa wydarzenia' }).fill('Próba formularza');
    const summary = page.getByRole('button', { name: 'Przejdź do sekcji: Podsumowanie' });
    const first = page.getByRole('button', { name: 'Przejdź do sekcji: Podstawowe' });
    const support = page.getByRole('checkbox', { name: 'Tak, chcę wesprzeć Inicjatywę Katolicką' });
    const free = page.getByRole('button', { name: 'Wyślij do sprawdzenia bez wpłaty' });
    await summary.click();
    await expect(free).toBeEnabled();
    await support.check();
    await expect(page.getByRole('button', { name: 'Wybierz kwotę darowizny' })).toBeDisabled();
    await page.getByRole('button', { name: '50 zł', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Przekaż darowiznę · 50 zł' })).toBeEnabled();
    await support.uncheck();
    await expect(free).toBeEnabled();

    await first.click();
    await page.getByRole('checkbox', { name: /Indywidualny projekt plakatu/ }).check();
    await page.getByRole('button', { name: '15 zł', exact: true }).click();
    await summary.click();
    await expect(support).toHaveCount(0);
    await expect(free).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Zapłać 15 zł za plakat' })).toBeEnabled();
  });

  test('walidacja kroku: bez nazwy nie da się przejść dalej', async ({ page }) => {
    await page.goto('/wydarzenia/dodaj');
    await page.getByRole('button', { name: 'Następny krok' }).click();
    await expect(page.getByText('Nazwa wydarzenia jest wymagana').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Podstawowe informacje' })).toBeVisible();
  });

  test('edycja opublikowanego wydarzenia (wejście z listy)', async ({ page, api, seed }) => {
    const event = await api.createPublicEvent(seed.users.organizer, seed.users.admin);
    const newTitle = `${event.title} — zmieniony`;

    await findInMyEvents(page, event.title);
    await page.getByRole('link', { name: 'Edytuj' }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Edytuj wydarzenie' })).toBeVisible();
    await page.locator('input[name="title"]').fill(newTitle);
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click();
    await expect(page.getByText('Wydarzenie zostało zapisane!')).toBeVisible();

    await page.goto(`/wydarzenia/${event.id}`);
    await expect(page.getByRole('heading', { level: 1, name: newTitle })).toBeVisible();
  });

  test('usunięcie wydarzenia z listy wymaga potwierdzenia', async ({ page, api, seed }) => {
    const event = await api.createEvent(seed.users.organizer);
    await findInMyEvents(page, event.title);
    await page.getByRole('button', { name: 'Usuń', exact: true }).first().click();
    await page.getByRole('button', { name: 'Tak, usuń' }).click();
    await expect(page.getByText('Wydarzenie zostało usunięte')).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: event.title })).toHaveCount(0);
    const response = await api.request.get(`/api/events/${event.id}/`);
    expect(response.status()).toBe(404);
  });

  test('zakładki statusów filtrują listę', async ({ page, seed }) => {
    await page.goto('/moje-wydarzenia');
    const search = page.getByRole('textbox', { name: 'Szukaj po tytule wydarzenia...' });
    await page.getByRole('button', { name: /^Zakończone \d+/ }).click();
    await search.fill(seed.events.past.title);
    await expect(page.getByRole('heading', { level: 3, name: seed.events.past.title })).toBeVisible();
    await search.fill(seed.events.retreat.title);
    await expect(page.getByRole('heading', { level: 3, name: seed.events.retreat.title })).toHaveCount(0);
    await page.getByRole('button', { name: /^Opublikowane \d+/ }).click();
    await expect(page.getByRole('heading', { level: 3, name: seed.events.retreat.title })).toBeVisible();
  });

  test('„Edytuj profil” na stronie organizatora prowadzi do ustawień konta', async ({ page, seed }) => {
    await page.goto(`/organizatorzy/${seed.organizer.slug}`);
    await page.getByRole('link', { name: 'Edytuj profil' }).click();
    await expect(page).toHaveURL(/\/profil$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Profil użytkownika' })).toBeVisible();
  });

  // Podstrony panelu otwierane bezpośrednio (link z maila, odświeżenie, nowa karta).
  const SUBPAGES: Array<[name: string, path: (id: number, slug: string) => string]> = [
    ['statystyki wydarzenia', (id) => `/moje-wydarzenia/${id}/statystyki`],
    ['promocja wydarzenia', (id) => `/moje-wydarzenia/${id}/promuj`],
    ['statystyki zbiorcze', () => '/moje-wydarzenia/statystyki'],
    ['zarządzanie biletami', (id) => `/bilety/organizator/zarzadzaj/${id}`],
    ['wypłaty', () => '/bilety/organizator/wyplaty'],
    ['społeczność organizatorów', () => '/spolecznosc-organizatorow'],
    ['edycja profilu organizatora', () => '/organizatorzy/parafia-testowa-sw-jozefa/edytuj'],
  ];
  for (const [name, path] of SUBPAGES) {
    test(`bezpośrednie wejście: ${name}`, async ({ page, seed }) => {
      const url = path(seed.events.retreat.id, seed.events.retreat.slug);
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await expect(page).toHaveURL(url);
      await expect(page.getByRole('heading', { name: 'Coś poszło nie tak' })).toHaveCount(0);
    });
  }

  test.describe('bezpośrednie wejście nie wyrzuca zalogowanego organizatora', () => {
    // Regresja: useEffect przekierowywał do logowania, zanim store sesji wczytał się z localStorage.
    // Błąd zależał od kolejności renderów, więc sprawdzamy kilka wejść z rzędu.
    async function staysOnPage(page: Page, url: string, heading: string) {
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        await page.goto(url);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await page.waitForLoadState('networkidle');
        expect(new URL(page.url()).pathname, `wejście ${attempt}: przekierowano z ${url}`).toBe(url);
      }
    }

    test('edycja wydarzenia (/moje-wydarzenia/[id]/edytuj)', async ({ page, seed }) => {
      await staysOnPage(page, `/moje-wydarzenia/${seed.events.retreat.id}/edytuj`, 'Edytuj wydarzenie');
    });

    test('rejestracje na wydarzenie (/moje-wydarzenia/[id]/rejestracje)', async ({ page, seed }) => {
      await staysOnPage(page, `/moje-wydarzenia/${seed.events.retreat.id}/rejestracje`, 'Rejestracje');
    });
  });

  test.describe('gość na stronach organizatora', () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test('edycja i rejestracje odsyłają do logowania z powrotem na tę samą stronę', async ({ page, seed }) => {
      for (const path of [`/moje-wydarzenia/${seed.events.retreat.id}/edytuj`, `/moje-wydarzenia/${seed.events.retreat.id}/rejestracje`]) {
        await page.goto(path);
        await expect(page).toHaveURL(new RegExp(`/logowanie\\?redirect=${path.replace(/\//g, '(%2F|/)')}$`));
      }
    });
  });
});
