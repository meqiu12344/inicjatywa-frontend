import { E2E } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Kontrola układu na lokalnym serwerze.');
test('Wejście, logowanie i rejestracja mieszczą się na ekranie komputera i telefonu', async ({ page }) => {
  test.slow();
  for (const [path, name, heading] of [
    ['/dla-mediow', 'welcome', 'IK Media Hub'],
    ['/dla-mediow/logowanie', 'login', 'Zaloguj się'],
    ['/dla-mediow/rejestracja', 'register', 'Utwórz konto'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
    if (name === 'welcome') await expect(page.locator('.press-welcome')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: width > 800 ? 1000 : 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      if (width !== 320) await page.screenshot({
        path: test.info().outputPath(`${name}-${width}.png`), animations: 'disabled',
      });
    }
  }
});
