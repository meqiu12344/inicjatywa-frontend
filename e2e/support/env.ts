import path from 'node:path';

/**
 * Gdzie biegną testy.
 *
 * - Domyślnie (lokalnie / CI): własny stack z e2e/scripts — Django na świeżej bazie z danymi
 *   seed_e2e i produkcyjny build Next.js. Działa cały zestaw testów.
 * - E2E_BASE_URL=https://… : tylko testy oznaczone @smoke (wyłącznie odczyt, bez logowania,
 *   bez założeń o danych). Nadają się do sprawdzenia produkcji po wdrożeniu.
 */
const remoteBaseURL = process.env.E2E_BASE_URL?.replace(/\/+$/, '');
const frontendPort = Number(process.env.E2E_FRONTEND_PORT || 3100);
const backendPort = Number(process.env.E2E_BACKEND_PORT || 8100);

function apiFor(baseURL: string): string {
  if (process.env.E2E_API_URL) return process.env.E2E_API_URL.replace(/\/+$/, '');
  const url = new URL(baseURL);
  url.hostname = `api.${url.hostname.replace(/^www\./, '')}`;
  return url.origin;
}

const e2eDir = path.resolve(__dirname, '..');

export const E2E = {
  isLocal: !remoteBaseURL,
  baseURL: remoteBaseURL || `http://localhost:${frontendPort}`,
  apiURL: remoteBaseURL ? apiFor(remoteBaseURL) : `http://127.0.0.1:${backendPort}`,
  e2eDir,
  runDir: path.join(e2eDir, '.run'),
  authDir: path.join(e2eDir, '.auth'),
};

export type Role = 'user' | 'organizer' | 'admin';

export function storageStateFor(role: Role): string {
  return path.join(E2E.authDir, `${role}.json`);
}
