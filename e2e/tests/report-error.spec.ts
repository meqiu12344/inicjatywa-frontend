import { expect, test } from '../support/fixtures';

test.describe('Zgłaszanie błędów', () => {
  test('ogólny formularz wysyła zgłoszenie do administracji', async ({ page, mailbox }) => {
    const marker = `Znacznik ${Date.now()}`;
    await page.goto('/zglos-blad');
    await page.getByRole('textbox', { name: 'Imię i nazwisko *' }).fill('Jan Testowy');
    await page.getByRole('textbox', { name: 'Adres e-mail *' }).fill('zglaszajacy@e2e.test');
    await page.getByRole('textbox', { name: 'Opis błędu *' }).fill(`Przycisk w kalendarzu nie reaguje na kliknięcie. ${marker}`);
    await page.getByRole('button', { name: 'Wyślij zgłoszenie' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Dziękujemy za zgłoszenie!' })).toBeVisible();

    // settings_e2e kieruje maile administracji na admin@e2e.test.
    const mail = await mailbox.waitFor('admin@e2e.test', { subject: /Zgłoszenie błędu od Jan Testowy/ });
    expect(mail.body).toContain(marker);
  });

  test('ogólny formularz wymaga opisu', async ({ page }) => {
    await page.goto('/zglos-blad');
    await page.getByRole('textbox', { name: 'Imię i nazwisko *' }).fill('Jan Testowy');
    await page.getByRole('textbox', { name: 'Adres e-mail *' }).fill('zglaszajacy@e2e.test');
    await page.getByRole('button', { name: 'Wyślij zgłoszenie' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Dziękujemy za zgłoszenie!' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Zgłoś błąd' })).toBeVisible();
  });

  test('zgłoszenie błędu w wydarzeniu', async ({ page, seed }) => {
    await page.goto(`/wydarzenia/${seed.events.retreat.slug}`);
    await page.getByRole('link', { name: 'Zgłoś błąd w wydarzeniu' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Zgłoś błąd' })).toBeVisible();

    const submit = page.getByRole('button', { name: 'Wyślij zgłoszenie' });
    await expect(submit).toBeDisabled();
    await page.getByText('Błędna data lub godzina').click();
    await page.getByRole('textbox', { name: 'Opis problemu *' }).fill('Na plakacie parafii podano inną godzinę rozpoczęcia — 19:00.');
    await page.getByRole('textbox', { name: 'Twój email (opcjonalnie)' }).fill('czytelnik@e2e.test');
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Dziękujemy za zgłoszenie!' })).toBeVisible();
  });
});
