import { test as base, expect, Locator, Page } from '@playwright/test';
import { BackendApi, Credentials } from './api';
import { E2E } from './env';
import { Mailbox } from './mailbox';
import { loadSeed, Seed } from './seed';

// Analityka i piksele reklamowe nie mogą dostać ruchu z testów (szczególnie przy smoke na produkcji).
const TRACKERS = /googletagmanager\.com|google-analytics\.com|googleadservices\.com|doubleclick\.net|connect\.facebook\.net|facebook\.com\/tr/;
// Na zdalnym środowisku blokujemy też własne liczniki portalu (wyświetlenia wydarzeń widzą organizatorzy,
// wyświetlenia reklam rozlicza się z reklamodawcami) i logi frontendu. Lokalnie zostają — testują backend.
const PORTAL_TRACKING = /\/api\/statistics\/track\/|\/record_impression\/|\/record_click\/|\/api\/logs\//;

interface Fixtures {
  seed: Seed;
  api: BackendApi;
  mailbox: Mailbox;
  /** Nieobsłużone wyjątki JS zebrane z bieżącej strony; test nie przejdzie, jeśli jakieś wystąpią. */
  pageErrors: string[];
}

export const test = base.extend<Fixtures>({
  seed: async ({}, use) => {
    await use(loadSeed());
  },

  api: async ({ playwright }, use) => {
    const request = await playwright.request.newContext({ baseURL: E2E.apiURL });
    await use(new BackendApi(request));
    await request.dispose();
  },

  mailbox: async ({}, use) => {
    await use(new Mailbox());
  },

  pageErrors: async ({}, use) => {
    await use([]);
  },

  page: async ({ page, pageErrors }, use, testInfo) => {
    if (process.env.E2E_TICKET_SUITE === '1') {
      // Atrapy zarejestrowane przez page.route mają pierwszeństwo. Reszta ruchu zostaje lokalnie.
      const local = [new URL(E2E.baseURL).origin, new URL(E2E.apiURL).origin];
      await page.context().route(url => !local.includes(url.origin), route => route.abort());
    }
    await page.route(TRACKERS, (route) => route.abort());
    if (!E2E.isLocal) await page.route(PORTAL_TRACKING, (route) => route.abort());
    page.on('pageerror', (error) => pageErrors.push(`${page.url()}: ${error.message}`));

    // Po każdym goto czekamy na hydratację <main> — inaczej kliknięcia na stronach statycznych
    // (HTML z serwera) potrafią przepaść, zanim React podepnie handlery.
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      await page
        .waitForFunction(() => {
          const main = document.querySelector('main');
          return !!main && Object.keys(main).some((key) => key.startsWith('__reactProps'));
        }, null, { timeout: 15_000 })
        .catch(() => { /* asercje testu pokażą, co poszło nie tak */ });
      return response;
    };
    await use(page);
    if (!testInfo.annotations.some((annotation) => annotation.type === 'allow-page-errors')) {
      expect(pageErrors, 'nieobsłużone błędy JavaScript w przeglądarce').toEqual([]);
    }
  },
});

export { expect };

/**
 * Czeka, aż React zhydratyzuje element (strony statyczne przychodzą jako gotowy HTML, więc
 * kliknięcie przed hydratacją przepada bez śladu). React dopisuje węzłom klucz __reactProps$….
 */
export async function waitForHydration(target: Locator) {
  await expect
    .poll(() => target.evaluate((el) => Object.keys(el).some((key) => key.startsWith('__reactProps'))), {
      message: 'element nie został zhydratyzowany przez React',
    })
    .toBe(true);
}

/** Strona nie wpadła w error boundary (src/app/error.tsx) ani w 404. */
export async function expectHealthyPage(page: Page) {
  await expect(page.getByRole('heading', { name: 'Coś poszło nie tak' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Nie znaleziono strony' })).toHaveCount(0);
}

/** Logowanie przez formularz /logowanie. */
export async function loginViaUi(page: Page, { email, password }: Credentials, redirect?: string) {
  await page.goto(redirect ? `/logowanie?redirect=${encodeURIComponent(redirect)}` : '/logowanie');
  const submit = page.getByRole('button', { name: 'Zaloguj się' });
  await waitForHydration(submit);
  await page.getByLabel('E-mail lub nazwa użytkownika').fill(email);
  await page.getByLabel('Hasło', { exact: true }).fill(password);
  await submit.click();
  // Pod obciążeniem (kilka workerów, jeden proces runserver) przejście po logowaniu bywa wolne.
  await expect(page).not.toHaveURL(/\/logowanie/, { timeout: 30_000 });
}
