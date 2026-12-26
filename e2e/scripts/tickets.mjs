import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { FRONTEND_DIR, log } from './common.mjs';

// Zdalny tryb Playwright wybiera tylko @smoke, a tutaj wymagamy obu lokalnych serwerów.
if (process.env.E2E_BASE_URL || process.env.E2E_API_URL) {
  throw new Error('Zestaw biletów wymaga lokalnych usług. Usuń E2E_BASE_URL i E2E_API_URL z procesu testowego.');
}

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
const cases = new Set();
const passed = new Set();
const files = ['tickets.spec.ts', 'ticket-checkout.spec.ts'];

function* specs(suites) {
  for (const suite of suites) {
    yield* suite.specs;
    yield* specs(suite.suites ?? []);
  }
}

for (const mode of ['disabled', 'simulation']) {
  log('bilety', mode + ' — świeże procesy, baza i trzy sesje logowania');
  const env = {
    ...process.env,
    E2E_TICKET_SUITE: '1',
    E2E_TICKET_SALES: mode,
    E2E_STRIPE_SECRET_KEY: '',
  };
  // Raport w pamięci, bez zapisywania zamówień, adresów i kodów z asercji.
  delete env.PLAYWRIGHT_JSON_OUTPUT_NAME;
  delete env.PLAYWRIGHT_JSON_OUTPUT_FILE;
  const run = spawnSync(process.execPath, [
    cli, 'test', '--project=desktop', '--workers=1', '--retries=0', '--reporter=json', ...files,
  ], { cwd: FRONTEND_DIR, env, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (run.error) throw run.error;
  let report;
  try {
    report = JSON.parse(run.stdout);
  } catch {
    throw new Error('Brak raportu Playwright. Sprawdź instalację, katalog Django i dostępność portów.');
  }
  const counts = { setup: 0, 'tickets.spec.ts': 0, 'ticket-checkout.spec.ts': 0 };
  for (const spec of specs(report.suites)) {
    for (const test of spec.tests) {
      const file = path.basename(spec.file);
      const setup = test.projectName === 'setup';
      if (!setup && !files.includes(file)) throw new Error('Nieoczekiwany plik testowy: ' + file);
      if (!setup) cases.add(spec.id);
      if (test.results.length === 1 && test.results[0].status === 'passed') {
        counts[setup ? 'setup' : file]++;
        if (!setup) passed.add(spec.id);
      } else if (test.results[0]?.status !== 'skipped') {
        console.error(mode, file, spec.line, spec.title);
      }
    }
  }
  const [common, checkout] = mode === 'disabled' ? [14, 0] : [12, 8];
  log('bilety', mode + ' — logowanie ' + counts.setup + '/3, scenariusze ' +
    (counts[files[0]] + counts[files[1]]) + '/' + (common + checkout));
  if (run.status !== 0 || counts.setup !== 3 || counts[files[0]] !== common || counts[files[1]] !== checkout) {
    throw new Error('Niepełny przebieg: ' + mode + '. Sprawdź przygotowanie serwerów i wskazane scenariusze.');
  }
}

if (cases.size !== 22 || passed.size !== cases.size) {
  throw new Error('Nie wszystkie 22 scenariusze biletowe zostały zaliczone w wymaganym trybie.');
}
log('bilety', 'Zaliczono 22/22 różne scenariusze oraz 3/3 logowania w obu trybach.');
