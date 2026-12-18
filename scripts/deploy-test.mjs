// Build i deploy środowiska testowego (worker inicjatywa-frontend-test, test.inicjatywakatolicka.pl).
// Zmienne poniżej nadpisują .env.local (Next nie nadpisuje zmiennych już ustawionych w procesie).
// Użycie: npm run deploy:test
import { spawnSync } from 'node:child_process';

const BACKEND = 'https://api-test.inicjatywakatolicka.pl';

const env = {
  ...process.env,
  NEXT_PUBLIC_APP_ENV: 'test',
  NEXT_PUBLIC_TICKET_SALES_ENABLED: 'true',
  BACKEND_URL: BACKEND,
  NEXT_PUBLIC_API_URL: BACKEND,
  NEXT_PUBLIC_API_BASE_URL: BACKEND,
  // Bezwzględne adresy w metadanych (og:url, canonical) — domyślnie wskazują produkcję.
  NEXT_PUBLIC_SITE_URL: 'https://test.inicjatywakatolicka.pl',
  // Puste ID = brak tagów (i tak wyłączone przez NEXT_PUBLIC_APP_ENV=test).
  NEXT_PUBLIC_GA_MEASUREMENT_ID: '',
  NEXT_PUBLIC_GOOGLE_ADS_ID: '',
  NEXT_PUBLIC_META_PIXEL_ID: '',
};

const run = (args) => {
  // Jeden string zamiast tablicy argumentów: na Windows npx wymaga powłoki (bez ostrzeżenia DEP0190).
  const result = spawnSync(`npx opennextjs-cloudflare ${args.join(' ')}`, { stdio: 'inherit', env, shell: true });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

// Nie zakładaj nowego Workera, jeśli Wrangler jest zalogowany na inne konto.
const preflight = spawnSync('npx wrangler deployments list --name inicjatywa-frontend-test --env test --json', {
  stdio: ['ignore', 'pipe', 'inherit'], env, shell: true, encoding: 'utf8',
});
if (preflight.status !== 0 || !JSON.parse(preflight.stdout || '[]')?.length) {
  console.error('Nie potwierdzono dostępu do istniejącego Workera inicjatywa-frontend-test.');
  process.exit(1);
}
run(['build']);
run(['deploy', '--env', 'test']);
