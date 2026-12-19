import { uniqueSuffix } from '../support/api';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Dane redakcyjne tworzymy wyłącznie w lokalnej bazie testowej.');
test.use({ storageState: storageStateFor('admin'), timezoneId: 'Europe/Warsaw' });

test('Redakcja zapisuje tekst radiowy, kontakt i odrębne prawa razem z plikiem', async ({ api, seed, page }) => {
  const { admin, organizer } = seed.users;
  const event = await api.createPublicEvent(organizer, admin);
  const item = await api.post('/api/press/materials/', {
    title: `Radio ${uniqueSuffix()}`, description: 'Zapowiedź wydarzenia', kind: 'package',
    event: event.id, published: true, audience: 'internal', author: 'IK', contact_email: 'redakcja@example.com',
    license: 'Do publikacji', credit: 'Serwis IK',
  }, admin);
  const path = `/api/press/materials/${item.id}/`;
  await page.goto(`/admin/prasa?material=${item.id}`);
  const detail = page.locator('.press-detail');
  await expect(detail).toContainText(event.title);
  await expect(detail).toContainText(item.event_info);
  await detail.getByRole('button', { name: 'Edytuj materiał' }).click();
  const editor = page.locator('form.press-section.press-form');
  await expect(editor).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('editor.png'), animations: 'disabled' });
  await editor.getByText('Dla radia (opcjonalne)', { exact: true }).click();
  await editor.locator('[name=radio_short]').fill('Krótka zapowiedź na antenę');
  await editor.locator('[name=radio_long]').fill('Zapowiedź rozszerzona');
  await expect(editor.locator('details.press-editor-details output')).toHaveText(['4 słowa · ok. 2 s', '2 słowa · ok. 1 s']);
  await editor.locator('[name=guest]').fill('Rozmówca z zespołu');
  await editor.locator('[name=contact_phone]').fill('+48 000 111 222');
  await editor.getByRole('button', { name: 'Zapisz materiał' }).click();
  await expect(detail.getByRole('link', { name: '+48 000 111 222' })).toHaveAttribute('href', 'tel:+48000111222');
  await expect(detail).toContainText('Krótka zapowiedź na antenę');
  await expect(detail).toContainText('Rozmówca z zespołu');
  await expect(detail).toContainText('Co wstrzymuje pakiet radiowy?');
  await expect(detail.getByRole('button', { name: 'Pobierz pakiet radiowy' })).toHaveCount(0);
  await detail.getByText('Dłuższa informacja', { exact: true }).click();
  await expect(detail.getByText('Zapowiedź rozszerzona', { exact: true })).toBeVisible();

  const upload = detail.locator('form.press-upload');
  await upload.locator('input[type=file]').setInputFiles({
    name: 'zapowiedz.mp3', mimeType: 'audio/mpeg',
    buffer: Buffer.concat(Array(10).fill(Buffer.concat([Buffer.from('fffb9000', 'hex'), Buffer.alloc(413)]))),
  });
  await upload.locator('select[name=rights_mode]').selectOption('custom');
  await upload.getByRole('button', { name: 'Dodaj plik' }).click();
  await expect(upload.getByRole('alert')).toContainText('Wpisz co najmniej jeden warunek');
  expect((await api.get(path, admin)).attachments).toHaveLength(0);
  await upload.locator('[name=license]').fill('Tylko do jednorazowej emisji');
  await upload.locator('[name=credit]').fill('Archiwum redakcji');
  await upload.locator('[name=allowed_media][value=radio]').check();
  await upload.locator('[name=license_expires_at]').fill('2099-07-21T12:00');
  const created = page.waitForResponse(response => response.url().endsWith(path + 'attachments/'));
  await upload.getByRole('button', { name: 'Dodaj plik' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({
    credit: 'Archiwum redakcji', license: 'Tylko do jednorazowej emisji', allowed_media: ['radio'],
    license_expires_at: '2099-07-21T12:00:00+02:00',
  });
  await expect(upload.locator('select[name=rights_mode]')).toHaveValue('');
  await page.reload();
  await expect(detail).toContainText('Krótka zapowiedź na antenę');
  await detail.getByRole('button', { name: 'Nagrania MP3 (1) i prawa' }).click();
  await expect(detail.locator('.press-attachment-license')).toContainText('Archiwum redakcji');
  await expect(detail.getByRole('button', { name: 'Pobierz zapowiedz.mp3' })).toBeInViewport();
  const download = page.waitForEvent('download');
  await detail.getByRole('button', { name: 'Pobierz pakiet ZIP' }).click();
  const zip = await download;
  expect(zip.suggestedFilename()).toBe(`ik-media-${item.id}.zip`);
  expect(await zip.failure()).toBeNull();
  await page.getByRole('button', { name: 'Historia pobrań', exact: true }).click();
  const entry = page.getByRole('row').filter({ hasText: 'zapowiedz.mp3' }).first();
  await expect(entry).toContainText('Personel');
  await entry.getByText('Warunki z dnia pobrania').click();
  await expect(entry).toContainText('Tylko do jednorazowej emisji');
  await page.getByRole('button', { name: 'Pulpit', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Aktywność partnerów' })).toBeVisible();
  await expect(page.getByText('Deklaracje emisji', { exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('press-dashboard.png') });
});
