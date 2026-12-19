import { E2E, storageStateFor } from '../support/env';
import { expect, test, waitForHydration } from '../support/fixtures';
import { Mailbox } from '../support/mailbox';

test.skip(!E2E.isLocal, 'Powiadomienia trafiają wyłącznie do lokalnej skrzynki testowej.');

const fields = {
  description: 'Rozmowa z prowadzącymi warsztaty śpiewu.', author: 'IK', kind: 'audio',
  license: 'Do emisji', credit: 'Serwis IK', contact_email: 'kontakt@example.com',
};

test('Dziennikarz ustawia alerty, zapisuje prywatną notatkę i zgłasza temat redakcji', async ({
  api, seed, page, mailbox, browser,
}) => {
  test.slow();
  const { admin } = seed.users;
  const reader = await api.register('press_alert');
  const verification = await mailbox.waitFor(reader.email, { subject: /Potwierdź adres e-mail/ });
  await page.goto(Mailbox.link(verification, /\/verify-email\//));
  const { access } = await api.post('/api/press/access/', {
    full_name: 'Ewa Nowak', newsroom: 'Radio Nadzieja', portfolio: 'https://example.com/serwis',
    motivation: 'Redaguję serwis informacyjny.',
  }, reader);
  await api.post(`/api/press/admin/access/${access.id}/decision/`, { status: 'approved' }, admin);
  const shared = { ...fields, audience: 'selected', selected_partners: [access.user_id],
    region: 'Małopolska, Podkarpacie', topic: 'Muzyka, Kultura', published: true };
  await api.post('/api/press/materials/', { ...shared, title: 'Zapowiedź warsztatów' }, admin);
  const item = await api.post('/api/press/materials/', {
    ...shared, title: 'Warsztaty śpiewu w Krakowie', urgent: true,
  }, admin);
  const settings = '/dla-mediow?pressTab=preferences';
  await page.goto(settings);
  const hub = page.locator('.press-hub');
  await hub.getByRole('link', { name: 'Zaloguj się' }).click();
  const submit = page.getByRole('button', { name: 'Zaloguj się' });
  await waitForHydration(submit);
  await page.getByRole('textbox', { name: 'Adres e-mail' }).fill(reader.email);
  await page.getByRole('textbox', { name: /^Hasło/ }).fill(reader.password);
  await submit.click();
  await expect(page).toHaveURL(settings);
  const frequency = hub.locator('[name=email_frequency]');
  await expect(frequency).toHaveValue('off');
  await hub.getByRole('button', { name: '+ Małopolska' }).click();
  await hub.locator('[name=topics]').fill('Muzyka');
  await hub.locator('[name=formats][value=audio]').check();
  await hub.locator('[name=urgent_only]').check();
  await frequency.selectOption('weekly');
  const include = hub.getByRole('checkbox', { name: /Uwzględnij także wcześniej dostępne/ });
  await expect(include).toBeVisible();
  await expect(include).not.toBeChecked();
  await expect(hub.getByText('Dostępne teraz · 1')).toBeVisible();
  await expect(hub.getByText(item.title)).toBeVisible();
  await include.check();
  await hub.locator('[name=topics]').fill('Kultura');
  await expect(include).toBeVisible();
  await expect(include).not.toBeChecked();
  await include.check();
  await hub.getByRole('button', { name: 'Zapisz ustawienia' }).click();
  await expect(hub.getByText('Ustawienia zapisane.')).toBeVisible();
  await page.reload();
  await expect(frequency).toHaveValue('weekly');
  await expect(hub.locator('[name=regions]')).toHaveValue('Małopolska');
  await expect(hub.getByText('W kolejce do wysłania · 1')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1180 });
  await page.screenshot({ path: test.info().outputPath('preferences.png'), animations: 'disabled' });
  await hub.getByRole('button', { name: 'Biblioteka' }).click();
  await expect(hub.locator('.press-item')).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath('library.png'), animations: 'disabled' });
  await page.goto('/dla-mediow?personalized=1');
  await expect(hub.getByRole('checkbox', { name: 'Moje zainteresowania' })).toBeChecked();
  await hub.getByRole('checkbox', { name: 'Moje zainteresowania' }).uncheck();
  await expect(hub.locator('.press-item')).toHaveCount(2);
  await hub.getByRole('checkbox', { name: 'Moje zainteresowania' }).check();
  await expect(hub.locator('.press-item')).toHaveCount(1);
  await hub.locator('.press-item').filter({ hasText: item.title }).click();
  const panel = hub.getByRole('region', { name: 'Zainteresowanie i prywatna notatka' });
  await panel.getByText('Prywatna notatka', { exact: true }).click();
  const note = 'Prywatny plan rozmowy';
  await panel.locator('[name=note]').fill(note);
  await panel.getByRole('button', { name: 'Zapisz notatkę' }).click();
  await expect(panel.getByText('Zapisano prywatną notatkę.')).toBeVisible();
  await panel.getByRole('button', { name: 'Interesuje mnie ten temat' }).click();
  await expect(panel.getByRole('button', { name: 'Wycofaj zainteresowanie' })).toBeVisible();
  const notices = mailbox.all().filter(m => m.subject.includes('Nowe zainteresowanie') && m.body.includes(item.title));
  expect(notices).toHaveLength(1);
  expect(notices[0].body).not.toContain(note);
  const staff = await browser.newPage({ storageState: storageStateFor('admin'), baseURL: E2E.baseURL });
  try {
    await staff.goto('/admin/prasa');
    await expect(staff.locator('.press-inbox')).toBeVisible();
    await staff.screenshot({ path: test.info().outputPath('dashboard.png'), animations: 'disabled' });
    const contactLink = Mailbox.link(notices[0], /pressTab=interests&interest=/);
    await staff.goto(contactLink);
    await expect(staff.getByRole('heading', { name: 'Historia obsługi' })).toBeVisible();
    await expect(staff.locator('.press-review')).not.toContainText(note);
    await staff.getByLabel('Opiekun').selectOption({ index: 1 });
    await staff.getByLabel('Status zgłoszenia').selectOption('contact');
    await staff.getByRole('button', { name: 'Zapisz zmiany' }).click();
    await expect(staff.getByText('Zapisano obsługę zgłoszenia.')).toBeVisible();
    await staff.reload();
    await expect(staff.locator('.press-review ol')).toContainText('W kontakcie');
    await staff.getByRole('link', { name: 'Lista zgłoszeń' }).click();
    await staff.getByLabel('Wyszukaj zgłoszenie').fill('bez-takiej-redakcji');
    await expect(staff.getByText('Nie znaleziono pasujących zgłoszeń.')).toBeVisible();
    await staff.getByLabel('Wyszukaj zgłoszenie').fill('Radio Nadzieja');
    await staff.getByRole('combobox', { name: 'Status', exact: true }).selectOption('contact', { timeout: 10000 });
    const row = staff.locator('.press-review').filter({ hasText: item.title });
    await expect(row).toContainText('Radio Nadzieja');
    await expect(row).toContainText(reader.email);
    await expect(row).not.toContainText(note);
    await row.getByRole('link', { name: item.title }).click();
    await expect(staff.locator('.press-detail h2')).toHaveText(item.title);
    await hub.getByRole('button', { name: 'Zapisane', exact: true }).click();
    await hub.getByRole('checkbox', { name: 'Zgłoszone zainteresowanie' }).check();
    await page.setViewportSize({ width: 390, height: 844 });
    await hub.locator('.press-item').filter({ hasText: item.title }).click();
    await panel.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('interest-mobile.png'), animations: 'disabled' });
    await panel.getByRole('button', { name: 'Wycofaj zainteresowanie' }).click();
    await expect(panel.getByRole('button', { name: 'Interesuje mnie ten temat' })).toBeVisible();
    await panel.getByText('Prywatna notatka', { exact: true }).click();
    await expect(panel.locator('[name=note]')).toHaveValue(note);
    await staff.getByRole('button', { name: 'Zainteresowanie tematami' }).click();
    await expect(staff.getByText('Brak zgłoszeń zainteresowania.')).toBeVisible();
    await staff.goto(contactLink);
    await expect(staff.getByText('To zgłoszenie zostało wycofane lub jest już niedostępne.')).toBeVisible();
    await expect(staff.locator('.press-hub')).not.toContainText(reader.email);
  } finally {
    await staff.close();
  }
  await page.goto(settings);
  await expect(frequency).toHaveValue('weekly');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await frequency.selectOption('off');
  await hub.getByRole('button', { name: 'Zapisz ustawienia' }).click();
  await expect(hub.getByText('Ustawienia zapisane.')).toBeVisible();
  expect((await api.get('/api/press/preferences/', reader)).email_frequency).toBe('off');
});

test.describe('Obieg decyzji', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('Linki w wiadomościach prowadzą redakcję i autora do właściwego zgłoszenia', async ({
    api, seed, page, browser, mailbox,
  }) => {
    const author = seed.users.organizer;
    const item = await api.post('/api/press/materials/', { ...fields, title: 'Koncert do weryfikacji' }, author);
    const path = `/dla-mediow?pressTab=mine&material=${item.id}`;
    await page.goto(path);
    const detail = page.locator('.press-detail');
    await detail.getByRole('button', { name: 'Przekaż do weryfikacji' }).click();
    await expect(detail.getByText(/Przekazano materiał do weryfikacji.*Wysłano/)).toBeVisible();
    const message = mailbox.all().find(m => m.subject.includes('Materiał do weryfikacji') && m.body.includes(item.title));
    expect(message).toBeTruthy();
    const staff = await browser.newPage({ storageState: storageStateFor('admin'), baseURL: E2E.baseURL });
    const reason = 'Dodaj kontakt do osoby prowadzącej.';
    try {
      await staff.goto(Mailbox.link(message!, /\/admin\/prasa\?material=/));
      await expect(staff.locator('.press-detail h2')).toHaveText(item.title);
      await staff.getByLabel('Uzasadnienie decyzji').fill(reason);
      await staff.getByRole('button', { name: 'Odeślij do poprawy' }).click();
      await expect(staff.getByText(/Odesłano materiał do poprawy.*Wysłano/)).toBeVisible();
    } finally {
      await staff.close();
    }
    const sent = await mailbox.waitFor(author.email, { subject: /Materiał do poprawy/ });
    expect(sent.body).toContain(reason);
    const link = Mailbox.link(sent, /pressTab=mine/);
    expect(new URL(link).search).toBe(new URL(path, E2E.baseURL).search);
    await page.goto(link);
    await expect(detail.getByText('Uwagi redakcji do poprawy')).toBeVisible();
    await expect(detail.locator('.press-status')).toContainText(reason);
    await expect(detail.getByRole('button', { name: 'Edytuj materiał' })).toBeVisible();
  });
});
