import { E2E, storageStateFor } from '../support/env';
import { expect, loginViaUi, test } from '../support/fixtures';
import { Mailbox } from '../support/mailbox';

test.skip(!E2E.isLocal, 'Obieg wniosku i wiadomości wyłącznie w lokalnym środowisku testowym.');

test('Dziennikarka uzupełnia ten sam wniosek na telefonie i otrzymuje dostęp dopiero po zatwierdzeniu', async ({
  api, page, mailbox, browser,
}) => {
  test.slow();
  const reader = await api.register('press_change');
  const verification = await mailbox.waitFor(reader.email, { subject: /Potwierdź adres e-mail/ });
  await page.goto(Mailbox.link(verification, /\/verify-email\//));
  const application = {
    full_name: 'Ewa Nowak', newsroom: 'Redakcja testowa', medium: 'portal',
    website: 'https://example.com/portal', portfolio: 'https://example.com/autorzy',
    motivation: 'Przygotowuję zapowiedzi wydarzeń do serwisu lokalnego.',
  };
  const { access } = await api.post('/api/press/access/', application, reader);
  const reason = 'Proszę podać link do swojej publikacji zamiast listy autorów.';
  const updatedLink = 'https://example.com/relacje/koncert';
  const reply = 'Dodałam odnośnik do relacji z koncertu.';
  const library = page.getByRole('searchbox', { name: 'Szukaj materiałów' });
  const assertWaiting = async (status: 'needs_info' | 'pending') => {
    const state = await api.get('/api/press/access/', reader);
    expect(state.access).toMatchObject({ id: access.id, status });
    await expect(library).toHaveCount(0);
    const denied = await api.request.get('/api/press/materials/', {
      headers: { Authorization: `Bearer ${await api.token(reader)}` },
    });
    expect(denied.status()).toBe(403);
  };

  const staff = await browser.newPage({ storageState: storageStateFor('admin'), baseURL: E2E.baseURL });
  try {
    await staff.goto('/admin/prasa?pressTab=access');
    const card = staff.getByRole('article').filter({ hasText: reader.email });
    await card.getByRole('button', { name: 'Poproś o uzupełnienie' }).click();
    const send = card.getByRole('button', { name: 'Wyślij prośbę' });
    await expect(send).toBeDisabled();
    await card.getByRole('textbox', { name: /Co trzeba uzupełnić/ }).fill(reason);
    await card.locator('input[type="checkbox"][value="portfolio"]').check();
    await card.locator('form').screenshot({ path: test.info().outputPath('redakcja.png'), animations: 'disabled' });
    await send.click();
    await expect(staff.getByText('Prośba zapisana, e-mail wysłany.')).toBeVisible();
    await expect(card).toHaveCount(0);

    const request = await mailbox.waitFor(reader.email, { subject: /Uzupełnij wniosek/ });
    expect(request.body).not.toContain(reason);
    const link = Mailbox.link(request, /\/dla-mediow\?pressTab=access/);
    expect(link).toBe(`${E2E.baseURL}/dla-mediow?pressTab=access`);
    await page.setViewportSize({ width: 390, height: 844 });
    await loginViaUi(page, reader, '/regulamin');
    await page.goto(link);
    const hub = page.locator('.press-hub');
    await expect(hub.getByRole('heading', { name: 'Do uzupełnienia' })).toBeVisible();
    await expect(hub.getByText(reason, { exact: true }).first()).toBeVisible();
    await assertWaiting('needs_info');
    for (const [field, value] of Object.entries(application)) {
      await expect(hub.locator(`[name="${field}"]`)).toHaveValue(value);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const clip = await hub.locator('.press-access-request').boundingBox();
    if (!clip) throw new Error('Brak formularza wniosku');
    await page.screenshot({ path: test.info().outputPath('wniosek.png'), fullPage: true, clip, animations: 'disabled' });
    await hub.getByRole('button', { name: 'Link do publikacji / profil autora' }).click();
    const portfolio = hub.locator('input[name="portfolio"]');
    await expect(portfolio).toBeFocused();
    await expect.poll(() => portfolio.evaluate(input => {
      const rect = input.getBoundingClientRect();
      return document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) === input;
    })).toBe(true);
    await hub.locator('input[name="portfolio"]').fill(updatedLink);
    await hub.getByRole('textbox', { name: /Odpowiedź dla redakcji/ }).fill(reply);
    await hub.getByRole('button', { name: 'Prześlij ponownie do oceny' }).click();
    await expect(hub.getByRole('heading', { name: 'Oczekuje na weryfikację' })).toBeVisible();
    await expect(hub.locator('input[name="portfolio"]')).toHaveCount(0);
    await assertWaiting('pending');
    await mailbox.waitFor(reader.email, { subject: /Wniosek przekazany ponownie do oceny/ });

    const target = `${E2E.baseURL}/admin/prasa?pressTab=access&application=${access.id}`;
    const notices = mailbox.all().filter(m => /Uzupełniony wniosek/.test(m.subject) && m.links.includes(target));
    expect(notices).toHaveLength(1);
    expect(notices[0].body).not.toContain(reader.email);
    expect(notices[0].body).not.toContain(reply);
    await staff.goto(Mailbox.link(notices[0], /\/admin\/prasa\?pressTab=access&application=/));
    await expect(staff.getByRole('article')).toHaveCount(1);
    await expect(card.getByText('Uzupełniony', { exact: true })).toBeVisible();
    await expect(card.getByRole('link', { name: 'Publikacje autora' })).toHaveAttribute('href', updatedLink);
    await expect(card).toContainText(reason);
    await card.locator('summary').filter({ hasText: 'Historia uzupełnień' }).click();
    await expect(card.getByText(reply, { exact: true })).toBeVisible();
    await card.getByRole('button', { name: 'Zatwierdź' }).click();
    await expect(staff.getByText('Decyzja zapisana, e-mail wysłany.')).toBeVisible();
    expect((await api.get('/api/press/access/', reader)).access).toMatchObject({
      ...application, id: access.id, status: 'approved', portfolio: updatedLink,
    });
    await page.reload();
    await expect(library).toBeVisible();
  } finally {
    await staff.close();
  }
});
