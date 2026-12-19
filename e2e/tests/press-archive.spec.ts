import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Archiwizacja i trwałe usuwanie tylko na lokalnych danych.');
test.use({ storageState: storageStateFor('admin') });

test('Redakcja archiwizuje opublikowany materiał przed trwałym usunięciem', async ({ api, seed, page }) => {
  const { admin } = seed.users;
  const item = await api.post('/api/press/materials/', {
    title: 'Komunikat do archiwizacji', description: 'Treść komunikatu', kind: 'release',
    published: true, audience: 'internal', author: 'IK', contact_email: 'redakcja@example.com',
    license: 'Do publikacji', credit: 'Serwis IK',
  }, admin);
  const path = `/api/press/materials/${item.id}/`;
  await page.goto(`/admin/prasa?material=${item.id}`);
  const detail = page.locator('.press-detail');
  const remove = detail.getByRole('button', { name: 'Usuń materiał', exact: true });
  await expect(detail.getByRole('heading', { name: item.title })).toBeVisible();
  await expect(remove).toHaveCount(0);
  await detail.getByRole('button', { name: 'Przenieś do archiwum' }).click();
  await expect(remove).toBeVisible();
  expect(await api.get(path, admin)).toMatchObject({ published: false, workflow: 'archived' });
  page.once('dialog', dialog => dialog.accept());
  const deleted = page.waitForResponse(r => new URL(r.url()).pathname.endsWith(path) &&
    (r.request().method() === 'DELETE' || r.request().headers()['x-http-method-override'] === 'DELETE'));
  await remove.click();
  expect((await deleted).status()).toBe(204);
  await expect(detail).toHaveCount(0);
});
