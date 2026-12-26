import { uniqueSuffix } from '../support/api';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Wyłącznie lokalny serwer oraz atrapa wysyłki newslettera.');
test.use({ storageState: storageStateFor('admin') });

const drafts = '/api/newsletter/admin/drafts/';
const sendRoute = '**/api/newsletter/admin/send/';
type Draft = { id: number; title: string; content: string; version: string };

test.beforeEach(async ({ page }) => {
  // Każda próba, także nieoczekiwana, musi pozostać w przeglądarce.
  await page.context().route(sendRoute, route => route.abort());
});

test('wybrany szkic można odszukać, anulować zmiany, zapisać i wysłać tylko po potwierdzeniu', async ({ page, api, seed }) => {
  const title = 'Pielgrzymka ' + uniqueSuffix();
  const load = (id: number) => api.get<Draft>(drafts + id + '/', seed.users.admin);
  const create = async (content: string) => {
    const { id } = await api.post<Draft>(drafts, { title, content }, seed.users.admin);
    return load(id);
  };
  const first = await create('<p>Pierwszy szkic</p>');
  const second = await create('<p>Drugi szkic</p>');
  const attempts: unknown[] = [];
  await page.route(sendRoute, async route => {
    if (route.request().method() !== 'POST') return route.abort();
    attempts.push(route.request().postDataJSON());
    await route.fulfill({ json: {
      id: second.id, status: 'partial', total: 101, sent_count: 100, fail_count: 1, skipped_count: 0, retryable: true,
    } });
  });

  await page.goto('/admin/newsletter');
  const reject = page.getByRole('button', { name: 'Odrzuć opcjonalne' });
  if (await reject.isVisible()) await reject.click();
  const list = page.getByRole('region', { name: 'Szkice' });
  const search = page.getByRole('searchbox', { name: 'Szukaj szkiców po tytule' });
  await search.fill('Brak dopasowań ' + uniqueSuffix());
  await expect(list.getByText('Brak pasujących szkiców.')).toBeVisible();
  await search.fill(' ' + title.toUpperCase() + ' ');
  await expect(list.getByRole('article')).toHaveCount(2);
  const edit = list.getByRole('link', { name: `Edytuj szkic nr ${second.id} — ${title}`, exact: true });
  await edit.click();
  const subject = page.getByLabel('Tytuł newslettera');
  const text = page.locator('.ck-editor__editable');
  await expect(text).toContainText('Drugi szkic');
  await subject.fill('Tytuł do odrzucenia');
  await page.getByRole('link', { name: 'Anuluj edycję' }).click();
  await expect(page).toHaveURL('/admin/newsletter');
  expect(await load(second.id)).toEqual(second);
  await edit.click();
  await expect(subject).toHaveValue(title);
  await expect(text).toContainText('Drugi szkic');
  await text.fill('Treść po zmianie');
  const send = page.getByRole('button', { name: 'Wyślij newsletter' });
  await expect(send).toBeDisabled();
  await subject.fill(title + ' po zmianie');
  await page.getByRole('button', { name: 'Zapisz szkic' }).click();
  await expect(send).toBeEnabled();
  const saved = await load(second.id);
  expect(saved.title).toBe(title + ' po zmianie');
  expect(saved.content).toContain('Treść po zmianie');
  expect(saved.version).not.toBe(second.version);
  expect(await load(first.id)).toEqual(first);
  await page.reload();
  await expect(subject).toHaveValue(saved.title);
  await expect(text).toContainText('Treść po zmianie');
  page.once('dialog', dialog => dialog.dismiss());
  await send.click();
  expect(attempts).toEqual([]);
  page.once('dialog', dialog => dialog.accept());
  await send.click();
  await expect(page.getByText('Częściowa wysyłka')).toBeVisible();
  expect(attempts).toEqual([{ draft_id: second.id, version: saved.version, send_key: expect.any(String) }]);
  expect(await load(first.id)).toEqual(first);
});

test('błąd pobrania szkicu nie otwiera pustego formularza i pozwala ponowić odczyt', async ({ page, api, seed }) => {
  const draft = await api.post<Draft>(drafts, { title: 'Odczyt ' + uniqueSuffix(), content: '<p>Treść szkicu</p>' }, seed.users.admin);
  await page.route('**' + drafts + draft.id + '/', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto('/admin/newsletter/' + draft.id);
  await expect(page.getByText(/Nie można otworzyć tego szkicu/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Wyślij newsletter' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Spróbuj ponownie' }).click();
  await expect(page.getByLabel('Tytuł newslettera')).toHaveValue(draft.title);
});
