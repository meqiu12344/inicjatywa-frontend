import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Tylko lokalne konto testowe organizatora.');
test.use({ storageState: storageStateFor('organizer') });

test('Kadrowanie i anulowanie nie zapisują profilu. Błąd zapisu zachowuje szkic.', async ({ page, seed }) => {
  const slug = seed.organizer.slug;
  const path = '/organizatorzy/' + slug + '/edytuj';
  const saves: string[] = [];
  // The backend tests cover persistence. Avoid changing the account shared by other browser tests.
  await page.route('**/api/organizers/' + slug + '/', async route => {
    const request = route.request();
    if (request.method() === 'GET') return route.continue();
    saves.push(request.postDataBuffer()?.toString('utf8') ?? '');
    await route.fulfill({ status: 400, json: { detail: 'Próbny błąd zapisu' } });
  });
  await page.goto(path);
  const form = page.locator('main form');
  const description = form.getByLabel('Opis', { exact: true });
  const city = form.getByLabel('Miasto', { exact: true });
  await description.fill('Opis roboczy');
  await city.fill('Łódź');
  const file = form.locator('input[type=file]');
  await file.setInputFiles('public/images/inicjatywa-logo-email.png');
  await form.getByRole('button', { name: 'Anuluj', exact: true }).click();
  await expect(form.getByRole('button', { name: 'Zatwierdź' })).toHaveCount(0);
  await file.setInputFiles('public/images/inicjatywa-logo-email.png');
  await form.getByRole('button', { name: 'Zatwierdź' }).click();
  const preview = form.getByText('Nowe logo jest w podglądzie', { exact: false });
  await expect(preview).toBeVisible();
  await expect(description).toHaveValue('Opis roboczy');
  expect(saves).toHaveLength(0);
  const save = form.getByRole('button', { name: 'Zapisz zmiany' });
  await save.click();
  await expect.poll(() => saves.length).toBe(1);
  await expect(save).toBeEnabled();
  expect(saves[0]).toContain('name="logo"');
  expect(saves[0]).toContain('Opis roboczy');
  expect(saves[0]).toContain('Łódź');
  expect(saves[0]).not.toContain('name="is_public"');
  await expect(page).toHaveURL(path);
  await expect(description).toHaveValue('Opis roboczy');
  await expect(city).toHaveValue('Łódź');
  await expect(preview).toBeVisible();
});

test('Po ukryciu profil można otworzyć z konta i ponownie udostępnić', async ({ page, seed }) => {
  const slug = seed.organizer.slug;
  const path = '/organizatorzy/' + slug + '/edytuj';
  const api = '**/api/organizers/' + slug + '/';
  let visible = true;
  await page.route(api + 'editor/', async route => {
    await route.fulfill({ json: { id: 1, name: 'Parafia', city: 'Toruń', is_public: visible } });
  });
  await page.route('**/api/auth/organizer-profile/', async route => {
    await route.fulfill({ json: { id: 1, slug, status: 'approved', organization_name: 'Parafia', is_public: visible } });
  });
  await page.route(api, async route => {
    const req = route.request();
    if (req.method() === 'GET') return route.continue();
    const body = req.postDataBuffer()?.toString('utf8') ?? '';
    visible = /name="is_public"\s+true/.test(body);
    await route.fulfill({ json: { is_public: visible } });
  });
  await page.goto(path);
  const checkbox = page.getByLabel(/Profil publiczny/);
  const save = page.getByRole('button', { name: 'Zapisz zmiany' });
  await checkbox.uncheck();
  await save.click();
  await expect(page).toHaveURL('/profil');
  await page.getByRole('link', { name: 'Edytuj ukryty profil', exact: true }).click();
  await expect(page).toHaveURL(path);
  await expect(checkbox).not.toBeChecked();
  await expect(page.getByLabel('Miasto', { exact: true })).toHaveValue('Toruń');
  await checkbox.check();
  await save.click();
  await expect(page).toHaveURL('/organizatorzy/' + slug);
  expect(visible).toBe(true);
});
