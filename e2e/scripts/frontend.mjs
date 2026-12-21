// Frontend dla E2E: produkcyjny build Next.js (osobny katalog .next-e2e) wskazujący na backend E2E + `next start`.
// Build jest pomijany, gdy od poprzedniego nic się nie zmieniło (E2E_FORCE_BUILD=1 wymusza nowy).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  BACKEND_URL, FRONTEND_DIR, FRONTEND_PORT, FRONTEND_URL, log, waitForUrl,
} from './common.mjs';

const DIST_DIR = '.next-e2e';
const nextBin = path.join(FRONTEND_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');

const env = {
  ...process.env,
  NEXT_DIST_DIR: DIST_DIR,
  NEXT_TELEMETRY_DISABLED: '1',
  BACKEND_URL,
  NEXT_PUBLIC_API_URL: BACKEND_URL,
  NEXT_PUBLIC_API_BASE_URL: BACKEND_URL,
  NEXT_PUBLIC_SITE_URL: FRONTEND_URL,
  // Tryb „test”: bez GA/Meta Pixel (testy nie mogą nabijać statystyk) i z paskiem środowiska testowego.
  NEXT_PUBLIC_APP_ENV: 'test',
  NEXT_PUBLIC_TICKET_SALES_LIVE_ENABLED: 'false',
  NEXT_PUBLIC_TICKET_SALES_ENABLED: process.env.E2E_TICKET_SALES === 'simulation' ? 'true' : 'false',
  NEXT_PUBLIC_RECAPTCHA_SITE_KEY: '',
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_e2e_dummy',
};
const BUILD_ENV_KEYS = [
  'NEXT_PUBLIC_TICKET_SALES_ENABLED', 'NEXT_PUBLIC_TICKET_SALES_LIVE_ENABLED',
  'BACKEND_URL', 'NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_API_BASE_URL', 'NEXT_PUBLIC_SITE_URL', 'NEXT_PUBLIC_APP_ENV',
  'NEXT_PUBLIC_RECAPTCHA_SITE_KEY', 'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY',
];

function newestMtime(dir) {
  let newest = 0;
  let count = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = newestMtime(full);
      newest = Math.max(newest, nested.newest);
      count += nested.count;
    } else {
      newest = Math.max(newest, statSync(full).mtimeMs);
      count += 1;
    }
  }
  return { newest, count };
}

function sourceStamp() {
  const parts = {};
  for (const dir of ['src', 'public']) parts[dir] = newestMtime(path.join(FRONTEND_DIR, dir));
  for (const file of ['next.config.mjs', 'package-lock.json', 'tailwind.config.ts', 'postcss.config.mjs', 'tsconfig.json']) {
    const full = path.join(FRONTEND_DIR, file);
    parts[file] = existsSync(full) ? statSync(full).mtimeMs : 0;
  }
  parts.env = Object.fromEntries(BUILD_ENV_KEYS.map((key) => [key, env[key]]));
  return JSON.stringify(parts);
}

const stampFile = path.join(FRONTEND_DIR, DIST_DIR, 'e2e-build-stamp.json');
const stamp = sourceStamp();
const upToDate = !process.env.E2E_FORCE_BUILD
  && existsSync(path.join(FRONTEND_DIR, DIST_DIR, 'BUILD_ID'))
  && existsSync(stampFile)
  && readFileSync(stampFile, 'utf-8') === stamp;

// Strony renderowane przy buildzie pytają API — backend musi już działać.
log('frontend', `czekam na backend ${BACKEND_URL}`);
await waitForUrl(`${BACKEND_URL}/api/classification/`);

if (upToDate) {
  log('frontend', `build ${DIST_DIR} aktualny — pomijam next build`);
} else {
  log('frontend', `next build → ${DIST_DIR} (API: ${BACKEND_URL})`);
  const build = spawnSync(process.execPath, [nextBin, 'build'], { cwd: FRONTEND_DIR, env, stdio: 'inherit' });
  if (build.status !== 0) process.exit(build.status ?? 1);
  writeFileSync(stampFile, stamp);
}

log('frontend', `next start na porcie ${FRONTEND_PORT}`);
const server = spawn(process.execPath, [nextBin, 'start', '-p', String(FRONTEND_PORT)], {
  cwd: FRONTEND_DIR, env, stdio: 'inherit',
});
const stop = () => { if (!server.killed) server.kill(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('exit', stop);
server.on('exit', (code) => process.exit(code ?? 0));
