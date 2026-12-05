import { Page } from '@playwright/test';
import { BackendApi, Credentials } from '../support/api';
import { expect, loginViaUi, test } from '../support/fixtures';

// Każdy test działa na własnym, świeżym koncie — zmiany profilu i hasła nie mogą wpływać na inne testy.
async function freshAccount(api: BackendApi, page: Page, prefix: string): Promise<Credentials & { username: string }> {
  const account = await api.register(prefix);
  await loginViaUi(page, account);
  return account;
}

test.describe('Profil użytkownika', () => {
  test('edycja bio zapisuje się po odświeżeniu', async ({ page, api }) => {
    const account = await freshAccount(api, page, 'profil');
    await page.goto('/profil');
    await expect(page.getByRole('heading', { level: 2, name: account.username })).toBeVisible();

    const bio = `Należę do wspólnoty parafialnej — ${Date.now()}`;
    await page.getByRole('textbox', { name: 'Opowiedz coś o sobie...' }).fill(bio);
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click();
    await expect(page.getByText('Profil został zaktualizowany')).toBeVisible();

    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Opowiedz coś o sobie...' })).toHaveValue(bio);
  });

  test('zainteresowania zapisują się i dają polecane wydarzenia', async ({ page, api, seed }) => {
    await freshAccount(api, page, 'zainteresowania');
    await page.goto('/profil/zainteresowania');
    await expect(page.getByRole('heading', { level: 1, name: 'Twoje zainteresowania' })).toBeVisible();

    const choices = ['Rodziny', 'Pielgrzymka', 'Modlitwa'];
    for (const name of choices) await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: 'Zapisz zainteresowania' }).click();
    await expect(page.getByText('Zainteresowania zostały zapisane!')).toBeVisible();

    // Po zapisie strona główna pokazuje rekomendacje dopasowane do zainteresowań.
    await expect(page.getByRole('heading', { level: 2, name: 'Polecane dla Ciebie' })).toBeVisible();
    await expect(page.getByRole('heading', { name: seed.events.pilgrimage.title }).first()).toBeVisible();

    await page.goto('/profil/zainteresowania');
    for (const name of choices) {
      await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    }
  });

  test('zmiana hasła w ustawieniach', async ({ page, api }) => {
    const account = await freshAccount(api, page, 'haslo');
    const newPassword = 'Zmienione-Haslo-E2e-9';
    await page.goto('/profil');
    await page.getByRole('button', { name: 'Ustawienia' }).click();
    await page.getByLabel('Aktualne hasło', { exact: true }).fill(account.password);
    await page.getByLabel('Nowe hasło', { exact: true }).fill(newPassword);
    await page.getByLabel('Potwierdź nowe hasło', { exact: true }).fill(newPassword);
    await page.getByRole('button', { name: 'Zmień hasło' }).click();
    await expect(page.getByText('Hasło zostało zmienione')).toBeVisible();

    const login = await api.request.post('/api/auth/login/', { data: { email: account.email, password: newPassword } });
    expect(login.status()).toBe(200);
  });

  test('zmiana hasła z błędnym obecnym hasłem jest odrzucana', async ({ page, api }) => {
    await freshAccount(api, page, 'zlehaslo');
    await page.goto('/profil');
    await page.getByRole('button', { name: 'Ustawienia' }).click();
    await page.getByLabel('Aktualne hasło', { exact: true }).fill('to-nie-jest-moje-haslo');
    await page.getByLabel('Nowe hasło', { exact: true }).fill('Zmienione-Haslo-E2e-9');
    await page.getByLabel('Potwierdź nowe hasło', { exact: true }).fill('Zmienione-Haslo-E2e-9');
    await page.getByRole('button', { name: 'Zmień hasło' }).click();
    await expect(page.getByRole('status').filter({ hasText: /hasło/i })).toBeVisible();
    await expect(page.getByText('Hasło zostało zmienione')).toHaveCount(0);
  });

  test('usunięcie konta wymaga hasła i wylogowuje', async ({ page, api }) => {
    const account = await freshAccount(api, page, 'usun');
    await page.goto('/profil');
    await page.getByRole('button', { name: 'Ustawienia' }).click();
    await page.getByRole('button', { name: 'Usuń konto' }).click();
    await page.getByRole('button', { name: 'Tak, usuń konto' }).click();
    await expect(page.getByText('Podaj hasło, aby usunąć konto')).toBeVisible();

    await page.getByLabel('Potwierdź hasłem', { exact: true }).fill(account.password);
    await page.getByRole('button', { name: 'Tak, usuń konto' }).click();
    await expect(page.getByText('Konto zostało usunięte')).toBeVisible();
    await expect(page.getByRole('banner').getByRole('link', { name: 'Zaloguj' })).toBeVisible();

    const login = await api.request.post('/api/auth/login/', { data: { email: account.email, password: account.password } });
    expect(login.status()).toBe(401);
  });
});
