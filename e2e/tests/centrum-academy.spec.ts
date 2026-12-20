import type { Page } from '@playwright/test';
import { course } from '../../src/app/moje-wydarzenia/akademia/lessons';
import { E2E, storageStateFor } from '../support/env';
import { expect, expectHealthyPage, loginViaUi, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Naukę i uprawnienia sprawdzamy tylko na lokalnych kontach E2E.');

const academy = '/moje-wydarzenia/akademia';
const lessonUrl = (id: string) => academy + '?lekcja=' + id;
const lesson = course[1];
const progress = (page: Page) => page.getByRole('main').getByLabel('Postęp nauki', { exact: true });

async function fitsScreen(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function finishLesson(page: Page, tryWrong = false) {
  const main = page.getByRole('main');
  const { answers, correct, explanation } = lesson.quiz;
  const check = main.getByRole('button', { name: 'Sprawdź odpowiedź', exact: true });
  const complete = main.getByRole('button', { name: 'Ukończ lekcję', exact: true });
  const answer = (index: number) => main.getByRole('radio', { name: answers[index], exact: true });
  await expect(main.getByRole('heading', { name: lesson.title, level: 1 })).toBeVisible();
  if (tryWrong) {
    await answer((correct + 1) % answers.length).click();
    await check.click();
    await expect(complete.and(main.locator(':enabled'))).toHaveCount(0);
  }
  await answer(correct).click();
  await check.click();
  await expect(main).toContainText(explanation);
  await complete.click();
  await expect(main.getByRole('button', { name: 'Cofnij ukończenie' })).toBeVisible();
}

test('Gość wraca po zalogowaniu do wskazanej lekcji, bez dodatkowych parametrów', async ({ page }) => {
  const url = lessonUrl(lesson.id);
  await page.goto(url + '&redirect=https%3A%2F%2Fexample.org');
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'Zaloguj się', exact: true }))
    .toHaveAttribute('href', '/logowanie?redirect=' + encodeURIComponent(url));
  await expect(main.getByRole('radio')).toHaveCount(0);
  await expect(progress(page)).toHaveCount(0);
});

test.describe('Konto bez uprawnień organizatora', () => {
  test.use({ storageState: storageStateFor('user') });

  test('Bezpośredni adres lekcji nie omija uprawnień', async ({ page }) => {
    await page.goto(lessonUrl(lesson.id));
    await expect(page.getByRole('heading', { name: 'Brak dostępu', level: 1 })).toBeVisible();
    await expect(page.getByRole('main').getByRole('radio')).toHaveCount(0);
    await expect(progress(page)).toHaveCount(0);
  });
});

test.describe('Akademia organizatora', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('Przy awarii statystyk można ukończyć quiz i ponowić pobranie ćwiczenia', async ({ page }) => {
    let count = 0;
    await page.route('**/statistics/organizer/dashboard/**', route => {
      if (++count === 1) return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    await page.goto(lessonUrl(lesson.id));
    const main = page.getByRole('main');
    const retry = main.getByRole('button', { name: 'Pobierz wskazówki ponownie' });
    const exercise = main.locator('a[target="_blank"]').filter({ hasText: 'Otwórz w nowej karcie' });
    await expect(retry).toBeVisible();
    await expect(exercise).toHaveCount(0);
    await finishLesson(page);
    await retry.click();
    await expect(exercise).toBeVisible();
    await expect(retry).toHaveCount(0);
    await expect(main.getByRole('button', { name: 'Cofnij ukończenie' })).toBeVisible();
    await main.getByRole('link', { name: 'Wszystkie lekcje' }).click();
    await expect(progress(page)).toHaveAttribute('value', '1');
  });

  test('Bez potwierdzenia dostępu lekcje i personalizacja nie są pobierane', async ({ page }) => {
    let reports = 0;
    await page.route('**/statistics/organizer/dashboard/**', route => {
      reports++;
      return route.fulfill({ status: 503, json: {} });
    });
    await page.route('**/statistics/organizer/academy-access/', route => route.fulfill({ status: 503, json: {} }));
    await page.goto(lessonUrl(lesson.id));
    const main = page.getByRole('main');
    await expect(main.getByRole('button', { name: 'Spróbuj ponownie' })).toBeVisible();
    await expect(main.getByRole('radio')).toHaveCount(0);
    expect(reports).toBe(0);
  });

  for (const [reason, status] of [['Cofnięcie dostępu', 403], ['Raport innego konta', 200]] as const) {
    test(reason + ' blokuje treści prywatne mimo wcześniejszego potwierdzenia', async ({ page }) => {
      await page.route('**/statistics/organizer/dashboard/**', route => route.fulfill({
        status, json: { owner_id: -1, timeframe_days: 30 },
      }));
      await page.goto(lessonUrl(lesson.id));
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { name: 'Brak dostępu' })).toBeVisible();
      await expect(main.getByRole('radio')).toHaveCount(0);
      await expect(main.getByRole('button', { name: 'Pobierz wskazówki ponownie' })).toHaveCount(0);
    });
  }

  test('Z pulpitu na telefonie można przejść do ośmiu różnych lekcji', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/moje-wydarzenia/statystyki');
    const main = page.getByRole('main');
    await main.getByRole('link', { name: 'Akademia organizatora', exact: true }).click();
    await expect(page).toHaveURL(academy);
    await expect(main.getByRole('heading', { name: 'Akademia organizatora', level: 1 })).toBeVisible();
    const links = main.locator('a[data-lesson]');
    await expect(links).toHaveCount(8);
    const urls = await links.evaluateAll(items => items.map(item => item.getAttribute('href')));
    expect(new Set(urls).size).toBe(8);
    expect(urls.sort()).toEqual(course.map(item => lessonUrl(item.id)).sort());
    await expect(progress(page)).toHaveAttribute('value', '0');
    await fitsScreen(page);
    await links.filter({ hasText: lesson.title }).click();
    await expect(page).toHaveURL(lessonUrl(lesson.id));
    await expect(main.getByRole('heading', { name: lesson.title, level: 1 })).toBeVisible();
    await fitsScreen(page);
    await expectHealthyPage(page);
  });

  test('Wznowienie, poprawienie odpowiedzi i cofnięcie ukończenia nie zmieniają wydarzeń ani profilu', async ({ page }) => {
    const changes: string[] = [];
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (/^(POST|PUT|PATCH|DELETE)$/.test(request.method()) && /^\/api\/(events|organizers|auth\/(profile|organizer-request))\//.test(path)) {
        changes.push(path);
      }
    });
    const main = page.getByRole('main');
    const back = main.getByRole('link', { name: 'Wszystkie lekcje', exact: true });
    const url = lessonUrl(lesson.id);
    await page.goto(url);
    await back.click();
    await expect(page).toHaveURL(academy);
    await page.reload();
    await expect(progress(page)).toHaveAttribute('value', '0');
    await main.getByRole('link', { name: 'Kontynuuj lekcję', exact: true }).click();
    await expect(page).toHaveURL(url);
    await finishLesson(page, true);
    await page.reload();
    await expect(main.getByRole('button', { name: 'Cofnij ukończenie' })).toBeVisible();
    await back.click();
    await expect(progress(page)).toHaveAttribute('value', '1');
    await page.goto(url);
    await main.getByRole('button', { name: 'Cofnij ukończenie' }).click();
    await back.click();
    await expect(progress(page)).toHaveAttribute('value', '0');
    expect(changes).toEqual([]);
    await expectHealthyPage(page);
  });
});

test('Po zmianie konta w tej samej przeglądarce postęp drugiej osoby jest niezależny', async ({ page, seed }) => {
  await loginViaUi(page, seed.users.organizer, lessonUrl(lesson.id));
  await finishLesson(page);
  await page.goto(academy);
  await expect(progress(page)).toHaveAttribute('value', '1');
  await page.goto('/profil');
  await page.getByRole('main').getByRole('button', { name: 'Wyloguj się' }).click();
  await expect(page.getByRole('banner').getByRole('link', { name: 'Zaloguj' })).toBeVisible();
  await loginViaUi(page, seed.users.admin, academy);
  await expect(progress(page)).toHaveAttribute('value', '0');
  await expectHealthyPage(page);
});

test.describe('Postęp w Akademii', () => {
  test.use({ storageState: storageStateFor('organizer') });

  test('Po wszystkich quizach plan pokazuje komplet, a filtr pozwala wrócić do powtórek', async ({ page }) => {
    test.slow();
    const main = page.getByRole('main');
    await page.goto(lessonUrl(course[0].id));
    for (const [index, item] of course.entries()) {
      await expect(main.getByRole('heading', { name: item.title, level: 1 })).toBeInViewport();
      await main.getByRole('radio', { name: item.quiz.answers[item.quiz.correct], exact: true }).check();
      await main.getByRole('button', { name: 'Sprawdź odpowiedź' }).click();
      await main.getByRole('button', { name: 'Ukończ lekcję' }).click();
      await main.getByRole('link', { name: index === course.length - 1 ? 'Podsumowanie kursu' : 'Kolejna lekcja', exact: true }).click();
    }
    await expect(progress(page)).toHaveAttribute('value', String(course.length));
    await expect(main.getByRole('heading', { name: 'Wszystkie lekcje za Tobą!' })).toBeVisible();
    await main.getByRole('button', { name: 'Do ukończenia' }).click();
    await expect(main.locator('a[data-lesson]')).toHaveCount(0);
    await main.getByRole('button', { name: 'Ukończone', exact: true }).click();
    await expect(main.locator('a[data-lesson]')).toHaveCount(course.length);
  });

  test('Awaria zapisu w przeglądarce pozwala dokończyć quiz i ostrzega o ograniczeniu', async ({ page }) => {
    await page.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key.startsWith('ik:academy:')) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        return set.call(this, key, value);
      };
    });
    await page.goto(lessonUrl(lesson.id));
    await expect(page.getByText('Przeglądarka blokuje zapis.', { exact: false })).toBeVisible();
    await finishLesson(page);
    await page.getByRole('link', { name: 'Wszystkie lekcje' }).click();
    await expect(progress(page)).toHaveAttribute('value', '1');
  });
});
