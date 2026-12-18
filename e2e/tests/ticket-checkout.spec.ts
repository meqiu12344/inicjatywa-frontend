import { storageStateFor, E2E } from '../support/env';
import { expect, test } from '../support/fixtures';

test.describe('Symulacja zakupu biletów', () => {
  test.describe.configure({ mode: 'serial' });
  test.skip(!E2E.isLocal || process.env.E2E_TICKET_SALES !== 'simulation', 'Tylko lokalna symulacja');
  test.use({ storageState: storageStateFor('organizer') });

  for (const [button, result, mobile] of [
    ['Anuluj zamówienie', 'Zakup anulowany', false],
    ['Symuluj odrzucenie płatności', 'Płatność odrzucona', false],
    ['Potwierdź płatność testową', 'Zakup udany!', false],
    ['Potwierdź płatność testową', 'Zakup udany!', true],
  ] as const) {
    test(button + (mobile ? ' na telefonie' : ''), async ({ page, seed }) => {
      if (mobile) await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/wydarzenia/${seed.events.tickets.slug}`);
      await page.getByRole('link', { name: /^Kup bilety/ }).first().click();
      await page.getByRole('spinbutton', { name: /Liczba biletów.*Normalny/ }).fill('2');
      await page.getByRole('button', { name: 'Przejdź do podsumowania' }).click();
      await page.getByLabel('Imię', { exact: true }).fill('Anna');
      await page.getByLabel('Nazwisko', { exact: true }).fill('Testowa');
      await page.getByRole('button', { name: 'Przejdź do symulacji płatności' }).click();
      await expect(page.getByRole('heading', { name: 'Symulacja płatności' })).toBeVisible();
      const number = new URL(page.url()).searchParams.get('order_number')!;
      expect(number).toMatch(/^TKT-/);
      if (result === 'Zakup udany!') {
        await expect(page.getByText(/60,00\s*zł/).first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: test.info().outputPath('symulacja.png'), fullPage: true });
      }
      await page.getByRole('button', { name: button }).click();
      await expect(page.getByRole('heading', { name: result })).toBeVisible();
      if (result === 'Zakup udany!') {
        await page.goto('/moje-bilety');
        const refund = page.locator(`a[href="/bilety/zwrot/${number}"]`);
        await expect(refund.first()).toBeVisible();
        await refund.first().click();
        await page.getByRole('checkbox', { name: /Potwierdzam zwrot całego zamówienia/ }).check();
        const response = page.waitForResponse(r => r.url().includes(`/tickets/refund/${number}/`) && r.request().method() === 'POST');
        await page.getByRole('button', { name: 'Zwróć całe zamówienie' }).click();
        expect((await response).status()).toBe(200);
        await page.goto('/moje-bilety');
        await expect(page.getByRole('heading', { name: 'Brak biletów' })).toBeVisible();
        await expect(refund).toHaveCount(0);
      }
    });
  }
});
