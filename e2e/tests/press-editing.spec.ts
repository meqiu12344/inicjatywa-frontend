import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Edytujemy wyłącznie lokalne szkice prasowe.');
test.use({ storageState: storageStateFor('admin') });

test.describe('Terminy warszawskie poza Polską', () => {
  test.use({ timezoneId: 'America/New_York' });

  test('zmiana tytułu zachowuje sekundy i przesunięcie strefy czasowej', async ({ page, api, seed }) => {
    const admin = seed.users.admin;
    const dates = {
      available_from: '2027-03-28T01:59:47+01:00',
      embargo_until: '2027-03-28T03:01:13+02:00',
      license_expires_at: '2027-10-31T02:25:11+02:00',
    };
    const item = await api.post('/api/press/materials/', {
      title: 'Próba terminu', description: 'Koncert', author: 'IK', kind: 'package',
      license: 'Do publikacji', credit: 'Serwis', contact_email: 'redakcja@example.com',
      published: false, ...dates,
    }, admin);
    await page.goto(`/dla-mediow?pressTab=mine&material=${item.id}`);
    const detail = page.locator('.press-detail');
    await detail.getByRole('button', { name: 'Edytuj materiał' }).click();
    const form = page.locator('form.press-material-form');
    for (const [name, value] of Object.entries(dates)) {
      await expect(form.locator(`[name=${name}]`)).toHaveValue(value.slice(0, 19));
    }
    await form.locator('[name=title]').fill('Nowy tytuł koncertu');
    await form.getByRole('button', { name: 'Zapisz materiał' }).click();
    await expect(detail.getByRole('heading', { name: 'Nowy tytuł koncertu' })).toBeVisible();
    expect(await api.get(`/api/press/materials/${item.id}/`, admin)).toMatchObject(dates);
  });
});

test('Korekta własnego szkicu zachowuje odbiorców i nie nadpisuje nowszej licencji', async ({
  page, api, seed,
}) => {
  const { admin, organizer } = seed.users;
  const item = await api.post('/api/press/materials/', {
    title: 'Zapowiedź koncertu', description: 'Koncert', author: 'IK', kind: 'package',
    license: 'Do publikacji', credit: 'Serwis', contact_email: 'redakcja@example.com',
    audience: 'selected', selected_partners: [organizer.id], published: false,
  }, admin);
  const path = `/api/press/materials/${item.id}/`;
  await page.goto(`/dla-mediow?pressTab=mine&material=${item.id}`);
  const detail = page.locator('.press-detail');
  const edit = detail.getByRole('button', { name: 'Edytuj materiał' });
  const form = page.locator('form.press-material-form');
  const title = form.locator('[name=title]');
  const save = form.getByRole('button', { name: 'Zapisz materiał' });
  await edit.click();
  await expect(form.locator('[name=selected_partners]')).toHaveCount(0);
  await title.fill('Poprawka tytułu');
  await save.click();
  await expect(detail.getByRole('heading', { name: 'Poprawka tytułu' })).toBeVisible();
  const saved = await api.get(path, admin);
  expect(saved.selected_partners).toEqual([organizer.id]);
  await edit.click();
  await title.fill('Kolejna poprawka');
  const other = await api.request.patch(path, {
    headers: { Authorization: `Bearer ${await api.token(admin)}` },
    data: { edit_version: saved.edit_version, license: 'Wyłącznie do emisji' },
  });
  expect(other.status()).toBe(200);
  await save.click();
  await expect(form.getByRole('alert')).toContainText('Materiał zmienił się');
  await expect(form.getByRole('region', { name: 'Konflikt edycji' })).toContainText('Licencja');
  await expect(save).toBeDisabled();
  await expect(title).toHaveValue('Kolejna poprawka');
  expect(await api.get(path, admin)).toMatchObject({
    title: 'Poprawka tytułu', license: 'Wyłącznie do emisji', selected_partners: [organizer.id],
  });
  page.once('dialog', dialog => dialog.accept());
  await form.getByRole('button', { name: 'Wczytaj nowszą wersję' }).click();
  await expect(form.locator('[name=license]')).toHaveValue('Wyłącznie do emisji');
  await expect(title).toHaveValue('Poprawka tytułu');
  await expect(save).toBeEnabled();
});
