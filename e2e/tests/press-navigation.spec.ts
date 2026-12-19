import { uniqueSuffix } from '../support/api';
import { E2E } from '../support/env';
import { expect, test, waitForHydration } from '../support/fixtures';
import { Mailbox } from '../support/mailbox';

test.skip(!E2E.isLocal, 'Próby publikacji wyłącznie w lokalnej bazie testowej.');

test('Dziennikarz wraca po logowaniu do materiału i z telefonu do pozycji na liście', async ({
  api, seed, page, mailbox,
}) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  const reader = await api.register('radio');
  const verification = await mailbox.waitFor(reader.email, { subject: /Potwierdź adres e-mail/ });
  await page.goto(Mailbox.link(verification, /\/verify-email\//));
  const { admin } = seed.users;
  const { access } = await api.post('/api/press/access/', {
    full_name: 'Anna Testowa', newsroom: 'Radio Test', portfolio: 'https://example.com/autor',
    motivation: 'Informacje do serwisu radiowego',
  }, reader);
  await api.post(`/api/press/admin/access/${access.id}/decision/`, { status: 'approved' }, admin);

  const topic = uniqueSuffix();
  const materials: { id: number; title: string }[] = [];
  for (let i = 0; i < 12; i++) {
    materials.push(await api.post('/api/press/materials/', {
      title: `Zapowiedź ${topic} ${i}`, description: 'Krótki opis. '.repeat(60),
      kind: 'package', published: true, author: 'IK', contact_email: 'redakcja@example.com',
      license: 'Do emisji', credit: 'Radio Test', audience: 'selected', selected_partners: [access.user_id],
    }, admin));
  }
  const item = materials[6];
  const attachment = await api.request.post(`/api/press/materials/${item.id}/attachments/`, {
    headers: { Authorization: `Bearer ${await api.token(admin)}` },
    multipart: {
      rights: '{}',
      file: { name: 'tekst.txt', mimeType: 'text/plain', buffer: Buffer.from('Tekst do odczytania') },
    },
  });
  expect(attachment.status()).toBe(201);

  const list = '/dla-mediow?utm_source=alert';
  const link = `${list}&material=${item.id}`;
  await page.goto(link);
  const hub = page.locator('.press-hub');
  for (const name of ['Utwórz konto', 'Zaloguj się']) {
    const href = await hub.getByRole('link', { name }).getAttribute('href');
    expect(new URL(href!, E2E.baseURL).searchParams.get('redirect')).toBe(link);
  }
  await hub.getByRole('link', { name: 'Zaloguj się' }).click();
  const submit = page.getByRole('button', { name: 'Zaloguj się' });
  await waitForHydration(submit);
  await page.getByRole('textbox', { name: 'Adres e-mail' }).fill(reader.email);
  await page.getByRole('textbox', { name: /^Hasło/ }).fill(reader.password);
  await submit.click();
  await expect(page).toHaveURL(link);
  const title = hub.getByRole('heading', { name: item.title });
  await expect(title).toBeInViewport();
  await page.reload();
  await expect(title).toBeInViewport();
  const back = hub.getByRole('button', { name: 'Wróć do listy' });
  // A sticky header can cover a button even when it is inside the viewport.
  await expect.poll(() => back.evaluate(button => {
    const rect = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + 2));
  })).toBe(true);
  await page.screenshot({ path: test.info().outputPath('mobile-detail.png'), animations: 'disabled' });
  await hub.getByText('Zgłoś wykorzystanie materiału', { exact: true }).click();
  await hub.getByRole('button', { name: 'Zgłoś emisję', exact: true }).click();
  await expect(hub.getByText('Emisja zgłoszona', { exact: true })).toBeVisible();
  await hub.getByRole('button', { name: 'Cofnij zgłoszenie emisji' }).click();
  await expect(hub.getByRole('button', { name: 'Zgłoś emisję', exact: true })).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(list);

  const search = hub.getByRole('searchbox', { name: 'Szukaj materiałów' });
  const matchesSearch = (url: URL, phrase: string) =>
    url.pathname.endsWith('/press/materials/') && url.searchParams.get('search') === phrase;
  await Promise.all([
    page.waitForResponse(response => matchesSearch(new URL(response.url()), topic) && response.ok()),
    search.fill(topic),
  ]);
  await expect(hub.locator('.press-item')).toHaveCount(12);
  const card = hub.locator('.press-item').filter({ hasText: item.title });
  // The portal applies smooth scrolling to html. Measure after placing the card at rest.
  await card.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const y = await page.evaluate(() => window.scrollY);
  for (const browserBack of [false, true]) {
    await card.click();
    await expect(page).toHaveURL(link);
    await expect(title).toBeInViewport();
    await expect(hub.getByRole('button', { name: 'Pobierz pakiet ZIP' })).toBeInViewport();
    await expect(card).toBeHidden();
    if (browserBack) await page.goBack();
    else await back.click();
    await expect(page).toHaveURL(list);
    await expect(search).toHaveValue(topic);
    await expect(card).toBeInViewport();
    await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - y)).toBeLessThan(8);
  }

  // Navigate back while the filtered list is still loading and the original card is unmounted.
  const nextSearch = topic.slice(0, -1);
  let clickedTop: number;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(url => matchesSearch(url, nextSearch), async route => {
    await gate;
    await route.continue();
  }, { times: 1 });
  try {
    const pending = page.waitForRequest(request => matchesSearch(new URL(request.url()), nextSearch));
    await search.fill(nextSearch);
    // Activate before the debounce timer fires, without waiting for the page's smooth scroll.
    clickedTop = await card.evaluate(element => {
      element.scrollIntoView({ block: 'center', behavior: 'instant' });
      const top = element.getBoundingClientRect().top;
      (element as HTMLButtonElement).click();
      return top;
    });
    await pending;
    await expect(title).toBeInViewport();
    await page.goBack();
    await expect(page).toHaveURL(list);
    await expect(hub.getByText('Ładowanie materiałów…', { exact: true })).toBeVisible();
  } finally {
    release();
  }
  await expect(card).toBeInViewport();
  await expect(card).toBeFocused();
  await expect.poll(() => card.evaluate((element, top) =>
    Math.abs(element.getBoundingClientRect().top - top), clickedTop)).toBeLessThan(8);

  await api.post(`/api/press/materials/${item.id}/workflow/`, { status: 'archived' }, admin);
  await page.goto(link);
  await expect(hub.getByRole('alert')).toContainText('Materiał jest niedostępny');
  await expect(title).toHaveCount(0);
  await back.click();
  await expect(page).toHaveURL(list);
  await expect(search).toBeVisible();
});
