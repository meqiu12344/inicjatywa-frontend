import { Page } from '@playwright/test';
import { uniqueSuffix } from '../support/api';
import { Role, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

async function openPendingEvent(page: Page, title: string) {
  await page.goto('/admin/wydarzenia');
  await page.getByRole('button', { name: 'Do zatwierdzenia' }).click();
  await page.getByRole('heading', { level: 3, name: title }).first().click();
}

test.describe('Panel admina — dostęp', () => {
  for (const role of ['user', 'organizer'] as Role[]) {
    test.describe(`rola ${role}`, () => {
      test.use({ storageState: storageStateFor(role) });

      for (const path of ['/admin', '/admin/wydarzenia', '/admin/wnioski-organizatorow']) {
        test(`${path} → „Brak dostępu”`, async ({ page }) => {
          await page.goto(path);
          await expect(page.getByRole('heading', { level: 1, name: 'Brak dostępu' })).toBeVisible();
        });
      }
    });
  }
});

test.describe('Panel admina', () => {
  test.use({ storageState: storageStateFor('admin') });

  test('pulpit pokazuje moduły i prowadzi do nich', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByRole('heading', { level: 1, name: 'Panel administracyjny' })).toBeVisible();
    for (const module of ['Wnioski organizatorów', 'Zatwierdzanie wydarzeń', 'Statystyki', 'Newsletter', 'Reklamy', 'IK Media Hub']) {
      await expect(page.getByRole('heading', { level: 3, name: module })).toBeVisible();
    }
    await page.getByRole('link', { name: /Zatwierdzanie wydarzeń/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Zatwierdzanie wydarzeń' })).toBeVisible();
  });

  const ADMIN_PAGES: Array<[path: string, heading: string]> = [
    ['/admin/wydarzenia', 'Zatwierdzanie wydarzeń'],
    ['/admin/wnioski-organizatorow', 'Wnioski organizatorów'],
    ['/admin/statystyki', 'Statystyki platformy'],
    ['/admin/reklamy', 'Zarządzanie reklamami'],
    ['/admin/prasa', 'IK Media Hub'],
  ];
  for (const [path, heading] of ADMIN_PAGES) {
    test(`${path} się renderuje`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Coś poszło nie tak' })).toHaveCount(0);
    });
  }

  test('/admin/pending-requests przekierowuje do wniosków', async ({ page }) => {
    await page.goto('/admin/pending-requests');
    await expect(page).toHaveURL(/\/admin\/wnioski-organizatorow/);
  });

  test('zatwierdzenie wydarzenia publikuje je na portalu', async ({ page, api, seed }) => {
    const event = await api.createEvent(seed.users.organizer);
    expect(event.status).toBe('pending');

    await openPendingEvent(page, event.title);
    await page.getByRole('button', { name: 'Zatwierdź', exact: true }).click();
    await expect(page.getByText('Wydarzenie zostało zatwierdzone')).toBeVisible();
    expect(await api.eventStatus(event.id, seed.users.admin)).toBe('public');

    await page.goto(`/szukaj?q=${encodeURIComponent(event.title)}`);
    await expect(page.getByRole('heading', { level: 3, name: event.title })).toBeVisible();
  });

  test('odrzucenie wydarzenia z powodem wraca do organizatora', async ({ page, api, seed, browser }) => {
    test.slow(); // kilka sesji, maile i moderacja — najdłuższy scenariusz
    const event = await api.createEvent(seed.users.organizer);
    const reason = `Uzupełnij program wydarzenia (${uniqueSuffix()})`;

    await openPendingEvent(page, event.title);
    await page.getByRole('button', { name: 'Odrzuć', exact: true }).click();
    await page.getByPlaceholder('Wpisz powód odrzucenia...').fill(reason);
    await page.getByRole('button', { name: 'Odrzuć wydarzenie' }).click();
    await expect(page.getByText('Wydarzenie zostało odrzucone')).toBeVisible();

    const organizerContext = await browser.newContext({ storageState: storageStateFor('organizer') });
    const organizer = await organizerContext.newPage();
    await organizer.goto('/moje-wydarzenia');
    await organizer.getByRole('textbox', { name: 'Szukaj po tytule wydarzenia...' }).fill(event.title);
    const status = organizer.getByRole('region', { name: 'Status wydarzenia' }).first();
    await expect(status).toContainText('wymaga poprawy');
    await expect(status).toContainText(reason);
    await organizerContext.close();
  });

  test.describe('newsletter', () => {
    test('lista szkiców i subskrybentów', async ({ page, api, seed }) => {
      // Regresja: lista padała (RangeError), gdy istniał choć jeden szkic — API nie zwracało created_at.
      const title = `Szkic do listy ${uniqueSuffix()}`;
      await api.post('/api/newsletter/admin/drafts/', { title, content: '<p>Szkic utworzony przez test.</p>' }, seed.users.admin);
      await page.goto('/admin/newsletter');
      await expect(page.getByRole('heading', { level: 1, name: 'Newsletter' })).toBeVisible();
      // Nagłówek renderuje się przed odpowiedzią API — dopiero tytuł szkicu dowodzi, że lista działa.
      await expect(page.getByRole('heading', { level: 3, name: title })).toBeVisible();

      await page.getByRole('button', { name: /Subskrybenci/ }).click();
      await page.getByPlaceholder('Szukaj po emailu...').fill(seed.newsletter.subscriberEmail);
      await expect(page.getByText(seed.newsletter.subscriberEmail)).toBeVisible();
    });

    test('nowy newsletter: podgląd i zapis szkicu', async ({ page, api, seed }) => {
      const title = `Szkic newslettera ${uniqueSuffix()}`;
      await page.goto('/admin/newsletter');
      await page.getByRole('link', { name: 'Nowy newsletter' }).click();
      await page.getByPlaceholder('Wpisz tytuł...').fill(title);
      await page.locator('.ck-editor__editable').click();
      await page.keyboard.type('Treść szkicu przygotowanego w teście E2E.');
      await page.getByRole('button', { name: 'Podgląd' }).click();
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      await expect(page.frameLocator('iframe[title="Podgląd treści newslettera"]').getByText('Treść szkicu przygotowanego w teście E2E.')).toBeVisible();
      await page.getByRole('button', { name: 'Edycja' }).click();
      await page.getByRole('button', { name: 'Zapisz szkic' }).click();
      await expect(page.getByText('Zapisano szkic')).toBeVisible();

      await page.goto('/admin/newsletter');
      await expect(page.getByRole('heading', { level: 3, name: title })).toBeVisible();
    });

    test('bezpośrednie wejście na /admin/newsletter/nowy', async ({ page }) => {
      // Regresja: return przed useMutation zmieniał liczbę hooków po wczytaniu sesji (React #310).
      await page.goto('/admin/newsletter/nowy');
      await expect(page.getByPlaceholder('Wpisz tytuł...')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Coś poszło nie tak' })).toHaveCount(0);
    });
  });

  test('podgląd wniosku na liście pokazuje opis i motywację', async ({ page, api }) => {
    // Regresja: API listy wniosków nie zwracało treści, więc podgląd był zawsze pusty.
    const applicant = await api.register('wniosek');
    const organization = `Fundacja Testowa ${uniqueSuffix()}`;
    await api.post('/api/auth/organizer-request/', {
      organization_name: organization,
      official_website: 'https://example.com/fundacja',
      description: 'Opis działalności fundacji testowej.',
      motivation: 'Motywacja fundacji testowej.',
    }, applicant);

    await page.goto('/admin/wnioski-organizatorow');
    await page.getByRole('button', { name: 'Oczekujące' }).click();
    await page.getByRole('heading', { level: 3, name: organization }).click();
    await expect(page.getByText('Opis działalności fundacji testowej.')).toBeVisible();
    await expect(page.getByText('Motywacja fundacji testowej.')).toBeVisible();
  });
});
