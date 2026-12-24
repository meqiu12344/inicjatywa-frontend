import { E2E, storageStateFor } from '../support/env';
import { expect, expectHealthyPage, test, waitForHydration } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Etap I sprawdzamy tylko na lokalnych wydarzeniach.');

const promotionPath = (id: number) => `/api/events/${id}/promote/`;

test.describe('Wybór pakietu promocji', () => {
  // Samo otwarcie cennika, wybór wydarzenia ani powrót do formularza nie może inicjować płatności.
  test.beforeEach(async ({ page }) => {
    await page.route(url => /\/api\/events\/[^/]+\/(promote|upgrade-promotion)\/$/.test(url.pathname), async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      await route.abort();
      throw new Error('Próba utworzenia płatności bez potwierdzenia zakupu.');
    });
  });

  test('Po zalogowaniu organizator wraca do wyboru wydarzenia z pakietem Silver', async ({ page, seed }) => {
    await page.goto('/promocja');
    await page.getByRole('link', { name: 'Wybierz Silver' }).click();
    await expect(page).toHaveURL(url => url.pathname === '/logowanie' &&
      url.searchParams.get('redirect') === '/moje-wydarzenia?plan=silver');
    const submit = page.getByRole('button', { name: 'Zaloguj się' });
    await waitForHydration(submit);
    await page.getByLabel('E-mail lub nazwa użytkownika').fill(seed.users.organizer.email);
    await page.getByLabel('Hasło', { exact: true }).fill(seed.users.organizer.password);
    await submit.click();
    await expect(page).toHaveURL('/moje-wydarzenia?plan=silver', { timeout: 30_000 });
    await expect(page.getByRole('main')).toContainText('Wybrany pakiet Silver');
  });

  test.describe('Konto organizatora', () => {
    test.use({ storageState: storageStateFor('organizer') });

    test('Na telefonie Gold przechodzi z cennika przez listę i pozostaje wybrany po odświeżeniu', async ({ page, seed }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/promocja');
      const gold = page.getByRole('link', { name: 'Wybierz Gold' });
      await expect(gold).toHaveAttribute('href', '/moje-wydarzenia?plan=gold');
      await gold.click();
      await expect(page).toHaveURL('/moje-wydarzenia?plan=gold');
      const main = page.getByRole('main');
      await expect(main).toContainText('Wybrany pakiet Gold');

      const event = seed.events.bulk12; // Termin za 38 dni pozwala na pełny pakiet Gold.
      await main.getByPlaceholder('Szukaj po tytule wydarzenia...').fill(event.title);
      const path = `/moje-wydarzenia/${event.id}/promuj?plan=gold`;
      const link = main.getByRole('link', { name: 'Płatna promocja', exact: true });
      await expect(link).toHaveAttribute('href', path);
      await link.click();
      await expect(page).toHaveURL(path);
      const selection = main.getByRole('radio', { name: 'Gold', exact: true });
      await expect(selection).toBeChecked();
      await page.reload();
      await expect(selection).toBeChecked();
      await expect(main.getByRole('button', { name: /Kup promocję Gold/ })).toBeEnabled();
      await expectHealthyPage(page);
    });

    test('Krótki termin wyklucza Gold i Silver, ale pozwala wybrać Bronze', async ({ page, seed }) => {
      const { id } = seed.events.retreat;
      const response = page.waitForResponse(r => r.request().method() === 'GET' &&
        new URL(r.url()).pathname === promotionPath(id));
      await page.goto(`/moje-wydarzenia/${id}/promuj?plan=gold`);
      const report = await (await response).json();
      const gold = report.plans.find((plan: { level: string }) => plan.level === 'gold');
      expect(gold.available).toBe(false);
      expect(gold.unavailable_reason).toBeTruthy();
      const main = page.getByRole('main');
      await expect(main).toContainText(gold.unavailable_reason);
      for (const name of ['Silver', 'Gold']) {
        await expect(main.getByRole('radio', { name, exact: true })).toBeDisabled();
      }
      await expect(main.getByRole('button', { name: /Wybierz plan/ })).toBeDisabled();
      await main.getByRole('heading', { name: 'Bronze', level: 3 }).click();
      await expect(main.getByRole('button', { name: /Kup promocję Bronze/ })).toBeEnabled();
      await expectHealthyPage(page);
    });

    test('Trwająca płatność ma pierwszeństwo przed pakietem z linku do wydarzenia', async ({ page, seed }) => {
      const event = seed.events.bulk12;
      await page.route(url => url.pathname === promotionPath(event.id), async route => {
        if (route.request().method() !== 'GET') return route.fallback();
        const response = await route.fetch();
        const json = await response.json();
        json.pending_checkout = true;
        json.pending_level = 'gold';
        await route.fulfill({ response, json });
      });
      await page.goto(`/wydarzenia/${event.slug}/promuj?plan=bronze`);
      const main = page.getByRole('main');
      await expect(main.getByRole('radio', { name: 'Gold', exact: true })).toBeChecked();
      await expect(main.getByRole('radio', { name: 'Bronze', exact: true })).toBeDisabled();
      await expect(main.getByRole('button', { name: /Kontynuuj płatność Gold/ })).toBeEnabled();
      await expectHealthyPage(page);
    });
  });
});

test('Tylko promowane ogranicza wyniki, po usunięciu filtra nadal działa wyszukiwanie tekstowe', async ({ page, seed }) => {
  // W bazie E2E nie ma aktywnych promocji. Po zdjęciu filtra powinny wrócić wpisy publiczne.
  await page.goto('/szukaj?promoted=true');
  const main = page.getByRole('main');
  const chip = main.getByRole('button', { name: 'Usuń filtr Tylko promowane' });
  await expect(chip).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Brak wyników' })).toBeVisible();
  await expect(page).toHaveURL('/szukaj?promoted=true');

  await main.getByRole('textbox', { name: 'Szukaj wydarzeń, rekolekcji, pielgrzymek...' }).fill('adwentowe');
  // Wyniki może dostarczyć serwer przy zmianie adresu, bez osobnego żądania API w przeglądarce.
  await expect(page).toHaveURL(url => url.pathname === '/szukaj' &&
    url.searchParams.get('promoted') === 'true' && url.searchParams.get('q') === 'adwentowe');
  await expect(chip).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Brak wyników' })).toBeVisible();
  await chip.click();
  await expect(page).toHaveURL('/szukaj?q=adwentowe');
  await expect(main.getByRole('heading', { name: 'Znaleziono 1 wydarzenie' })).toBeVisible();
  await expect(main.getByRole('heading', { name: seed.events.retreat.title })).toBeVisible();

  await main.getByRole('button', { name: /Więcej filtrów/ }).click();
  await main.getByRole('checkbox', { name: 'Tylko promowane' }).check();
  await expect(chip).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Brak wyników' })).toBeVisible();
  await expect(main.getByRole('heading', { name: seed.events.retreat.title })).toHaveCount(0);
  await main.getByRole('button', { name: 'Wyczyść filtry', exact: true }).click();
  await expect(page).toHaveURL('/szukaj');
  await expect(chip).toHaveCount(0);
  await expect(main.getByRole('heading', { name: seed.events.concert.title })).toBeVisible();
  await expectHealthyPage(page);
});
