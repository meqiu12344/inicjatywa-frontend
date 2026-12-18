import { uniqueSuffix } from '../support/api';
import { expect, loginViaUi, test } from '../support/fixtures';
import { Mailbox } from '../support/mailbox';

const NEW_PASSWORD = 'Nowe-Haslo-E2e-77';

test.describe('Rejestracja', () => {
  test('nowe konto: formularz → mail weryfikacyjny → potwierdzenie → logowanie', async ({ page, mailbox }) => {
    const suffix = uniqueSuffix();
    const email = `maria.${suffix}@e2e.test`;

    await page.goto('/rejestracja');
    await page.getByRole('textbox', { name: 'Imię' }).fill('Maria');
    await page.getByRole('textbox', { name: 'Nazwisko' }).fill('Nowak');
    await page.getByRole('textbox', { name: 'Nazwa użytkownika *' }).fill(`maria_${suffix}`);
    await page.getByRole('textbox', { name: 'Adres email *' }).fill(email);
    await page.getByRole('textbox', { name: 'Hasło *', exact: true }).fill(NEW_PASSWORD);
    await page.getByRole('textbox', { name: 'Powtórz hasło *' }).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Stwórz' }).click();

    await expect(page).toHaveURL(/\/logowanie\?registered=true/);
    await expect(page.getByText('Konto utworzone! Sprawdź swoją skrzynkę e-mail, aby je aktywować.')).toBeVisible();
    // Jeden komunikat, nie dwa prawie identyczne toasty (rejestracja + logowanie).
    await expect(page.getByRole('status').filter({ hasText: 'Konto utworzone' })).toHaveCount(1);

    const mail = await mailbox.waitFor(email, { subject: /Potwierdź adres e-mail/ });
    expect(mail.body).toContain('Witaj, Maria!');
    await page.goto(Mailbox.link(mail, /\/verify-email\//));
    await expect(page).toHaveURL(/\/logowanie\?verified=success/);
    await expect(page.getByRole('main').getByText('Twój adres e-mail został zweryfikowany!')).toBeVisible();

    await loginViaUi(page, { email, password: NEW_PASSWORD });
    await expect(page.getByRole('banner').getByRole('button', { name: 'Maria' })).toBeVisible();

    await page.goto('/profil');
    await expect(page.getByText('Zweryfikowany', { exact: true }).first()).toBeVisible();
  });

  test('niezgodne hasła blokują wysłanie formularza', async ({ page }) => {
    await page.goto('/rejestracja');
    await page.getByRole('textbox', { name: 'Nazwa użytkownika *' }).fill(`zle_${uniqueSuffix()}`);
    await page.getByRole('textbox', { name: 'Adres email *' }).fill(`zle.${uniqueSuffix()}@e2e.test`);
    await page.getByRole('textbox', { name: 'Hasło *', exact: true }).fill(NEW_PASSWORD);
    await page.getByRole('textbox', { name: 'Powtórz hasło *' }).fill(`${NEW_PASSWORD}-inne`);
    await page.getByRole('button', { name: 'Stwórz' }).click();
    await expect(page.getByText('Hasła nie są identyczne')).toBeVisible();
    await expect(page).toHaveURL(/\/rejestracja/);
  });

  test('zajęty adres e-mail jest odrzucany', async ({ page, seed }) => {
    await page.goto('/rejestracja');
    await page.getByRole('textbox', { name: 'Nazwa użytkownika *' }).fill(`dubel_${uniqueSuffix()}`);
    await page.getByRole('textbox', { name: 'Adres email *' }).fill(seed.users.user.email);
    await page.getByRole('textbox', { name: 'Hasło *', exact: true }).fill(NEW_PASSWORD);
    await page.getByRole('textbox', { name: 'Powtórz hasło *' }).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Stwórz' }).click();
    await expect(page.getByText('Użytkownik z tym adresem email już istnieje').first()).toBeVisible();
    await expect(page).toHaveURL(/\/rejestracja/);
  });
});

test.describe('Logowanie', () => {
  test('błędne hasło pokazuje komunikat i nie loguje', async ({ page, seed }) => {
    await page.goto('/logowanie');
    await page.getByLabel('Email lub nazwa użytkownika').fill(seed.users.user.email);
    await page.getByLabel('Hasło', { exact: true }).fill('zle-haslo-123');
    await page.getByRole('button', { name: 'Zaloguj się' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Nieprawidłowy' })).toBeVisible();
    await expect(page).toHaveURL(/\/logowanie/);
    await expect(page.getByRole('banner').getByRole('link', { name: 'Zaloguj' })).toBeVisible();
  });

  test('logowanie nazwą użytkownika i powrót na stronę z ?redirect', async ({ page, seed }) => {
    await page.goto('/logowanie?redirect=/moje-bilety');
    await page.getByLabel('Email lub nazwa użytkownika').fill(seed.users.user.username);
    await page.getByLabel('Hasło', { exact: true }).fill(seed.users.user.password);
    await page.getByRole('button', { name: 'Zaloguj się' }).click();
    await expect(page).toHaveURL(/\/moje-bilety$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Moje bilety' })).toBeVisible();
  });

  test('przekierowanie ?redirect nie wyprowadza poza serwis', async ({ page, seed }) => {
    await page.goto('/logowanie?redirect=//example.com');
    await page.getByLabel('Email lub nazwa użytkownika').fill(seed.users.user.email);
    await page.getByLabel('Hasło', { exact: true }).fill(seed.users.user.password);
    await page.getByRole('button', { name: 'Zaloguj się' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Odkryj wydarzenia katolickie w Polsce' })).toBeVisible();
    expect(new URL(page.url()).hostname).toBe('localhost');
  });

  test('wylogowanie czyści sesję', async ({ page, seed }) => {
    await loginViaUi(page, seed.users.user);
    await page.goto('/profil');
    await page.getByRole('main').getByRole('button', { name: 'Wyloguj się' }).click();
    await expect(page.getByRole('banner').getByRole('link', { name: 'Zaloguj' })).toBeVisible();
    await page.goto('/profil');
    await expect(page).toHaveURL(/\/logowanie\?redirect=(%2F|\/)profil/);
  });

  test('niezweryfikowany e-mail: logowanie działa, profil pokazuje status', async ({ page, seed }) => {
    await loginViaUi(page, seed.users.unverified);
    await page.goto('/profil');
    await expect(page.getByText('Niezweryfikowany', { exact: true }).first()).toBeVisible();
  });
});

test.describe('Strony wymagające logowania', () => {
  for (const path of ['/profil', '/profil/zainteresowania', '/moje-wydarzenia', '/moje-bilety']) {
    test(`${path} przekierowuje gościa do logowania i wraca po zalogowaniu`, async ({ page, seed }) => {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`/logowanie\\?redirect=${path.replace(/\//g, '(%2F|/)')}$`));
      await page.getByLabel('Email lub nazwa użytkownika').fill(seed.users.user.email);
      await page.getByLabel('Hasło', { exact: true }).fill(seed.users.user.password);
      await page.getByRole('button', { name: 'Zaloguj się' }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    });
  }

  test('dodawanie wydarzenia wymaga konta', async ({ page }) => {
    await page.goto('/wydarzenia/dodaj');
    await expect(page).toHaveURL(/\/logowanie\?redirect=(%2F|\/)wydarzenia(%2F|\/)dodaj/);
    await expect(page.getByRole('heading', { level: 1, name: 'Stwórz konto, aby dodać wydarzenie' })).toBeVisible();
  });

  for (const path of ['/admin', '/admin/wydarzenia', '/admin/wnioski-organizatorow']) {
    test(`${path} odmawia gościowi dostępu`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: 'Brak dostępu' })).toBeVisible();
    });
  }
});

test.describe('Reset hasła', () => {
  test('link z maila pozwala ustawić nowe hasło', async ({ page, api, mailbox }) => {
    const account = await api.register('reset');

    await page.goto('/logowanie');
    await page.getByRole('link', { name: 'Zapomniałeś hasła?' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Reset hasła' })).toBeVisible();
    await page.getByLabel('Adres email').fill(account.email);
    await page.getByRole('button', { name: 'Wyślij link resetujący' }).click();
    await expect(page.getByRole('heading', { name: 'Sprawdź swoją skrzynkę' })).toBeVisible();

    const mail = await mailbox.waitFor(account.email, { subject: /Resetowanie hasła/ });
    await page.goto(Mailbox.link(mail, /\/resetuj-haslo\?uid=/));
    await page.locator('#new_password').fill(NEW_PASSWORD);
    await page.locator('#new_password_confirm').fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Zmień hasło' }).click();
    await expect(page.getByRole('heading', { name: 'Hasło zmienione!' })).toBeVisible();

    // Stare hasło już nie działa, nowe tak.
    const oldLogin = await api.request.post('/api/auth/login/', { data: { email: account.email, password: account.password } });
    expect(oldLogin.status()).toBe(401);
    await loginViaUi(page, { email: account.email, password: NEW_PASSWORD });
  });

  test('nieznany adres nie zdradza, czy konto istnieje', async ({ page, mailbox }) => {
    const email = `nikt.${uniqueSuffix()}@e2e.test`;
    await page.goto('/reset-hasla');
    await page.getByLabel('Adres email').fill(email);
    await page.getByRole('button', { name: 'Wyślij link resetujący' }).click();
    await expect(page.getByRole('heading', { name: 'Sprawdź swoją skrzynkę' })).toBeVisible();
    await expect(mailbox.waitFor(email, { timeout: 1_500 })).rejects.toThrow(/Brak maila/);
  });

  test('link bez tokenu jest odrzucany', async ({ page }) => {
    await page.goto('/resetuj-haslo');
    await expect(page.getByRole('heading', { name: 'Nieprawidłowy link' })).toBeVisible();
  });
});
