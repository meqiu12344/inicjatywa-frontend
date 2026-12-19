import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Wyłącznie na lokalnych danych.');
test.use({ storageState: storageStateFor('user'), viewport: { width: 390, height: 844 } });

function oneSecondWave() {
  const wave = Buffer.alloc(8044);
  wave.write('RIFF');
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(8000, 24);
  wave.writeUInt32LE(8000, 28);
  wave.writeUInt16LE(1, 32);
  wave.writeUInt16LE(8, 34);
  wave.write('data', 36);
  wave.writeUInt32LE(8000, 40);
  wave.fill(128, 44);
  return wave;
}

test.describe('Załączniki organizatora', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('Organizator odsłuchuje i wymienia plik szkicu z zachowaniem praw', async ({ api, seed, page }) => {
    const { organizer } = seed.users;
    const item = await api.post('/api/press/materials/', {
      kind: 'package', title: 'Zapowiedź festiwalu', description: 'Program koncertu', author: 'IK',
      contact_email: 'redakcja@example.com', license: 'Do emisji', credit: 'Serwis IK',
    }, organizer);
    const path = `/api/press/materials/${item.id}/`;
    const uploaded = await api.request.post(path + 'attachments/', {
      headers: { Authorization: `Bearer ${await api.token(organizer)}` },
      multipart: {
        rights: JSON.stringify({ credit: 'Korespondent radia' }),
        file: { name: 'robocze.wav', mimeType: 'audio/wav', buffer: oneSecondWave() },
      },
    });
    expect(uploaded.status()).toBe(201);
    await page.goto(`/dla-mediow?pressTab=mine&material=${item.id}`);
    const detail = page.locator('.press-detail');
    const card = detail.locator('.press-file-card');
    await card.getByRole('button', { name: 'Podgląd' }).click();
    await expect(card.getByText('Czas nagrania 0:01')).toBeVisible();
    await card.getByText('Wymień plik', { exact: true }).click();
    await card.locator('input[type=file]').setInputFiles({
      name: 'gotowe.wav', mimeType: 'audio/wav', buffer: oneSecondWave(),
    });
    page.once('dialog', dialog => dialog.accept());
    await card.getByRole('button', { name: 'Zastąp plik' }).click();
    await expect(card).toContainText('gotowe.wav');
    await expect(card).toContainText('Korespondent radia');
    await expect(card).not.toContainText('robocze.wav');
    await detail.getByRole('button', { name: 'Przekaż do weryfikacji' }).click();
    await expect(detail.getByText('Obieg redakcyjny · Do weryfikacji')).toBeVisible();
    await expect(card.getByText('Wymień plik')).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Podgląd' })).toHaveCount(0);
  });
});

test('Dziennikarz filtruje paczki, odsłuchuje nagranie i pobiera radiowy ZIP na telefonie', async ({ api, seed, page }) => {
  const { admin, user } = seed.users;
  const { access } = await api.post('/api/press/access/', {
    full_name: 'Ewa Nowak', newsroom: 'Radio Testowe', portfolio: 'https://example.com/serwis',
    motivation: 'Redaguję serwis informacyjny.',
  }, user);
  await api.post(`/api/press/admin/access/${access.id}/decision/`, { status: 'approved' }, admin);
  const topic = 'Festiwal organowy';
  const fields = {
    kind: 'package', published: true, audience: 'selected', selected_partners: [access.user_id],
    description: 'Koncert organowy na zakończenie festiwalu.', author: 'IK', contact_email: 'redakcja@example.com',
    allowed_media: ['radio'], license: 'Do emisji w radiu', credit: 'Serwis IK', topic,
  };
  await api.post('/api/press/materials/', { ...fields, title: 'Zapowiedź koncertu' }, admin);
  const item = await api.post('/api/press/materials/', {
    ...fields, title: 'Wieczór z muzyką organową', guest: 'Anna Nowak, organistka',
    radio_short: 'W niedzielę o godzinie osiemnastej w katedrze poznańskiej odbędzie się koncert organowy. Wstęp jest wolny.',
    radio_long: 'Podczas finału festiwalu usłyszymy dzieła Bacha i Mendelssohna.',
  }, admin);
  const base = `/api/press/materials/${item.id}/`;
  const upload = await api.request.post(base + 'attachments/', {
    headers: { Authorization: `Bearer ${await api.token(admin)}` },
    multipart: { rights: '{}', file: { name: 'rozmowa.wav', mimeType: 'audio/wav', buffer: oneSecondWave() } },
  });
  expect(upload.status()).toBe(201);
  await page.goto('/dla-mediow');
  const hub = page.locator('.press-hub');
  await hub.getByRole('searchbox', { name: 'Szukaj materiałów' }).fill(topic);
  await expect(hub.locator('.press-item')).toHaveCount(2);
  const filter = hub.getByRole('button', { name: 'Tylko pakiety radiowe' });
  await filter.click();
  await expect(hub.locator('.press-item')).toHaveCount(1);
  await hub.locator('.press-item').filter({ hasText: 'Pakiet radiowy' }).click();
  const detail = hub.locator('.press-detail');
  const kit = detail.getByRole('button', { name: 'Pobierz pakiet radiowy' });
  await expect(kit).toBeInViewport();
  await expect(detail.locator('audio')).toHaveCount(0);
  await detail.getByRole('button', { name: 'Odsłuchaj rozmowa.wav' }).click();
  await expect(detail.getByText('Czas nagrania 0:01')).toBeVisible();
  const report = '/api/press/reports/?scope=partner';
  expect((await api.get(report, user)).totals).toMatchObject({ previews: 1, plays: 0, downloads: 0 });
  const playing = page.waitForResponse(r => r.url().endsWith(base + 'activity/')
    && r.request().method() === 'POST' && r.request().postDataJSON().kind === 'play');
  await detail.locator('audio').evaluate((audio: HTMLAudioElement) => audio.play());
  expect((await playing).status()).toBe(204);
  expect((await api.get(report, user)).totals).toMatchObject({ previews: 1, plays: 1, downloads: 0 });
  await expect(detail.getByText('Pakiet gotowy')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const alignDetail = () => detail.evaluate(el => window.scrollBy({
    top: el.getBoundingClientRect().top - 116, behavior: 'instant',
  }));
  await alignDetail();
  await page.screenshot({ path: test.info().outputPath('radio-mobile.png') });
  const [file, response] = await Promise.all([
    page.waitForEvent('download'), page.waitForResponse(r => r.url().endsWith(base + 'radio-package/')), kit.click(),
  ]);
  expect(response.status()).toBe(200);
  expect(file.suggestedFilename()).toBe(`ik-radio-${item.id}.zip`);
  expect(await file.failure()).toBeNull();
  const stats = await api.get('/api/press/dashboard/', user);
  expect(stats).toMatchObject({ radio_packages: 1, packages: 1, downloads: 1 });
  expect((await api.get(report, user)).totals).toMatchObject({ radio_packages: 1, packages: 1, downloads: 1 });
  await page.setViewportSize({ width: 1440, height: 1080 });
  await expect(kit).toBeEnabled();
  await alignDetail();
  await page.screenshot({ path: test.info().outputPath('radio-desktop.png') });
});
