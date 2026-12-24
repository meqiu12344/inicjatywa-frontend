import { E2E, storageStateFor } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Pomoc formularza sprawdzamy na lokalnym koncie organizatora.');
test.use({ storageState: storageStateFor('organizer') });

const form = '/wydarzenia/dodaj';
const title = 'Rodzinne spotkanie w ogrodzie';

test('Pomoc na telefonie podąża za krokiem i nie zmienia formularza', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const writes: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    // The existing form posts the draft to generate a PNG preview without saving it.
    if (path === '/api/events/ik-card-preview/' && request.method() === 'POST') return;
    if (/^(POST|PUT|PATCH|DELETE)$/.test(request.method()) && /^\/api\/(events|payments)\//.test(path)) {
      writes.push(path);
    }
  });
  await page.goto(form);
  const toggle = page.getByRole('button', { name: 'Pomoc do tego kroku', exact: true });
  const tips = page.getByRole('region', { name: 'Wskazówki do formularza' });
  const input = page.getByRole('textbox', { name: 'Nazwa wydarzenia' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(tips).toBeHidden();
  await input.fill(title);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(tips).toContainText('Gotowa Karta IK');
  await expect(input).toHaveValue(title);
  await page.getByRole('button', { name: 'Następny krok' }).click();
  await expect(tips).toContainText('Wybierz dzień rozpoczęcia');
  await page.getByRole('button', { name: 'Poprzedni krok' }).click();
  await expect(tips).toContainText('Gotowa Karta IK');
  await toggle.click();
  await expect(tips).toBeHidden();
  await expect(input).toHaveValue(title);
  await expect(page).toHaveURL(form);
  expect(writes).toEqual([]);
  await expectHealthyPage(page);
});

test('Wejście z przewodnika rozwija pomoc tylko raz i pozwala ją zamknąć', async ({ page }) => {
  await page.goto(form + '?przewodnik=formularz');
  const toggle = page.getByRole('button', { name: 'Pomoc do tego kroku', exact: true });
  const tips = page.getByRole('region', { name: 'Wskazówki do formularza' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('textbox', { name: 'Nazwa wydarzenia' }).fill(title);
  await page.getByRole('button', { name: 'Przejdź do sekcji: Podsumowanie' }).click();
  const support = page.getByRole('checkbox', { name: 'Tak, chcę wesprzeć Inicjatywę Katolicką' });
  await expect(support).not.toBeChecked();
  await expect(tips).toContainText('Wyślij do sprawdzenia bez wpłaty');
  await support.check();
  await expect(tips).toContainText('Darowizna jest dobrowolna');
  await support.uncheck();
  await expect(tips).toContainText('Wyślij do sprawdzenia bez wpłaty');
  await toggle.click();
  await page.getByRole('button', { name: 'Przejdź do sekcji: Podstawowe' }).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('textbox', { name: 'Nazwa wydarzenia' })).toHaveValue(title);
  await expectHealthyPage(page);
});
