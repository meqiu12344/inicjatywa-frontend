// Wspólne ścieżki i ustawienia skryptów startowych E2E (backend.mjs, frontend.mjs).
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FRONTEND_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// Repo Django — lokalnie frontend/ leży w jego katalogu; w innym układzie ustaw E2E_BACKEND_DIR.
export const BACKEND_DIR = path.resolve(process.env.E2E_BACKEND_DIR || path.join(FRONTEND_DIR, '..'));

export const E2E_DIR = path.join(FRONTEND_DIR, 'e2e');
export const RUN_DIR = path.join(E2E_DIR, '.run');
export const CACHE_DIR = path.join(E2E_DIR, '.cache');

export const BACKEND_PORT = Number(process.env.E2E_BACKEND_PORT || 8100);
export const FRONTEND_PORT = Number(process.env.E2E_FRONTEND_PORT || 3100);
// runserver słucha tylko na IPv4 — „localhost” na Windows bywa najpierw rozwiązywany do ::1.
export const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
export const FRONTEND_URL = `http://localhost:${FRONTEND_PORT}`;

export function pythonExecutable() {
  if (process.env.E2E_PYTHON) return process.env.E2E_PYTHON;
  const candidates = [
    path.join(BACKEND_DIR, 'venv', 'Scripts', 'python.exe'),
    path.join(BACKEND_DIR, 'venv', 'bin', 'python'),
    path.join(BACKEND_DIR, '.venv', 'Scripts', 'python.exe'),
    path.join(BACKEND_DIR, '.venv', 'bin', 'python'),
  ];
  return candidates.find((candidate) => existsSync(candidate)) || 'python';
}

export function log(scope, message) {
  console.log(`[e2e:${scope}] ${message}`);
}

/** Czeka, aż adres odpowie czymkolwiek poniżej 500. */
export async function waitForUrl(url, { timeoutMs = 300_000, intervalMs = 1_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const response = await fetch(url);
      if (response.status < 500) return;
    } catch {
      // serwer jeszcze nie słucha
    }
    if (Date.now() > deadline) throw new Error(`Brak odpowiedzi z ${url} po ${timeoutMs / 1000}s`);
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
