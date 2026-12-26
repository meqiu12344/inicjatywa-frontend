import { defineConfig, devices } from '@playwright/test';
import { cpus } from 'node:os';
import { E2E } from './e2e/support/env';

/**
 * Testy E2E całej strony — opis uruchamiania w e2e/README.md.
 *
 * Lokalnie Playwright sam stawia backend Django (świeża baza + seed_e2e) i produkcyjny build
 * frontendu. Z E2E_BASE_URL biegną tylko testy @smoke (odczyt, bez logowania) na wskazanym adresie.
 */
const isCI = !!process.env.CI;
const ticketSuite = process.env.E2E_TICKET_SUITE === '1';

export default defineConfig({
  testDir: './e2e/tests',
  outputDir: './test-results',
  preserveOutput: ticketSuite ? 'never' : 'always',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  // Każdy worker to osobny Chrome, a do tego next start i procesy Django na tej samej maszynie.
  // Na 12 wątkach 4 workery dały 3,8 min bez porażek, 6 workerów — 7 min i timeouty z braku CPU.
  workers: isCI ? 2 : Math.max(2, Math.floor(cpus().length / 3)),
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  grep: E2E.isLocal ? undefined : /@smoke/,
  use: {
    baseURL: E2E.baseURL,
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
    trace: ticketSuite ? 'off' : 'retain-on-failure',
    screenshot: ticketSuite ? 'off' : 'only-on-failure',
    // Nagrywanie wideo każdego testu (ffmpeg) kosztuje CPU, a przy obciążonej maszynie zamykanie
    // kontekstu potrafiło przekroczyć limit czasu testu. Lokalnie wystarcza trace (ma zrzuty ekranu).
    video: isCI && !ticketSuite ? 'retain-on-failure' : 'off',
  },
  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'] },
      dependencies: E2E.isLocal ? ['setup'] : [],
      testIgnore: /\.mobile\.spec\.ts/,
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'] },
      dependencies: E2E.isLocal ? ['setup'] : [],
      testMatch: /(smoke|\.mobile)\.spec\.ts/,
    },
  ],
  webServer: E2E.isLocal
    ? [
        {
          command: 'node e2e/scripts/backend.mjs',
          url: `${E2E.apiURL}/api/classification/`,
          timeout: 5 * 60_000,
          reuseExistingServer: !isCI && !ticketSuite,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        {
          command: 'node e2e/scripts/frontend.mjs',
          url: E2E.baseURL,
          timeout: 10 * 60_000,
          reuseExistingServer: !isCI && !ticketSuite,
          stdout: 'pipe',
          stderr: 'pipe',
        },
      ]
    : undefined,
});
