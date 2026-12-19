import { uniqueSuffix } from '../support/api';
import { expect, test, waitForHydration } from '../support/fixtures';
import { Mailbox } from '../support/mailbox';

test.describe('IK Media Hub (strefa dla mediów)', () => {
  test('rejestracja dziennikarza → aktywacja z maila → logowanie do strefy', async ({ page, mailbox, pageErrors }) => {
    test.slow(); // kilka sesji, maile i moderacja — najdłuższy scenariusz
    const suffix = uniqueSuffix();
    const email = `ewa.${suffix}@e2e.test`;
    const password = 'E2e-Haslo-2026!';

    await page.goto('/dla-mediow/rejestracja');
    await page.getByRole('textbox', { name: 'Imię' }).fill('Ewa');
    await page.getByRole('textbox', { name: 'Nazwisko' }).fill('Dziennikarska');
    await page.getByRole('textbox', { name: 'Nazwa użytkownika' }).fill(`ewa_${suffix}`);
    await page.getByRole('textbox', { name: 'Adres e-mail' }).fill(email);
    await page.getByRole('textbox', { name: /^Hasło/ }).fill(password);
    await page.getByRole('textbox', { name: /^Powtórz hasło/ }).fill(password);
    await page.getByRole('checkbox', { name: 'Akceptuję regulamin i politykę prywatności' }).check();
    await page.getByRole('button', { name: 'Utwórz konto' }).click();

    await expect(page).toHaveURL(/\/dla-mediow\/logowanie\?registered=true/);
    await expect(page.getByRole('main').getByRole('status')).toContainText('Kliknij link aktywacyjny');

    const mail = await mailbox.waitFor(email, { subject: /Potwierdź adres e-mail/ });
    const activated = await page.context().newPage();
    // The second tab does not inherit the fixture page's tracker and error handlers.
    await activated.route('**/*', route => ['localhost', '127.0.0.1'].includes(new URL(route.request().url()).hostname)
      ? route.continue() : route.abort());
    activated.on('pageerror', error => pageErrors.push(error.message));
    await activated.goto(Mailbox.link(mail, /\/verify-email\//));
    await expect(activated).toHaveURL(/\/dla-mediow\/logowanie\?verified=success/);
    await expect(activated.getByRole('main').getByRole('status')).toContainText('Adres e-mail potwierdzony');
    const submit = activated.getByRole('button', { name: 'Zaloguj się' });
    await waitForHydration(submit);
    await activated.getByRole('textbox', { name: 'Adres e-mail' }).fill(email);
    await activated.getByRole('textbox', { name: /^Hasło/ }).fill(password);
    await submit.click();
    await expect(activated).toHaveURL(/\/dla-mediow$/);
    await expect(activated.getByRole('heading', { level: 1, name: 'IK Media Hub' })).toBeVisible();
    await expect(activated.getByRole('heading', { name: 'Wniosek o dostęp dla mediów' })).toBeVisible();
    await expect(activated.getByRole('button', { name: 'Wyślij wniosek' })).toBeVisible();
  });

  test('błędne dane logowania w strefie prasowej', async ({ page }) => {
    await page.goto('/dla-mediow/logowanie');
    await page.getByRole('textbox', { name: 'Adres e-mail' }).fill(`nikt.${uniqueSuffix()}@e2e.test`);
    await page.getByRole('textbox', { name: /^Hasło/ }).fill('zle-haslo-123');
    await page.getByRole('button', { name: 'Zaloguj się' }).click();
    await expect(page).toHaveURL(/\/dla-mediow\/logowanie/);
    await expect(page.getByText(/Nieprawidłowy/).first()).toBeVisible();
  });

  test('rejestracja wymaga akceptacji regulaminu', async ({ page }) => {
    await page.goto('/dla-mediow/rejestracja');
    await page.getByRole('textbox', { name: 'Nazwa użytkownika' }).fill(`bez_${uniqueSuffix()}`);
    await page.getByRole('textbox', { name: 'Adres e-mail' }).fill(`bez.${uniqueSuffix()}@e2e.test`);
    await page.getByRole('textbox', { name: /^Hasło/ }).fill('E2e-Haslo-2026!');
    await page.getByRole('textbox', { name: /^Powtórz hasło/ }).fill('E2e-Haslo-2026!');
    await page.getByRole('button', { name: 'Utwórz konto' }).click();
    await expect(page).toHaveURL(/\/dla-mediow\/rejestracja/);
  });
});
