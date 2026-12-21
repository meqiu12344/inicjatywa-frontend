'use client';

/**
 * Gate scanning client — łączy się z endpointami /tickets/gate/* backendu.
 *
 * Tryby:
 *  - ONLINE:  POST /tickets/gate/scan/ (atomowa weryfikacja + oznaczenie)
 *  - OFFLINE: weryfikacja podpisu Ed25519 w przeglądarce (Web Crypto) +
 *             sprawdzenie przynależności hashu do manifestu; skan trafia do
 *             kolejki i jest synchronizowany po powrocie sieci (reconcile).
 *
 * Uwierzytelnianie: token urządzenia w nagłówku 'X-Gate-Token'
 * (per-wydarzenie, trzymany w localStorage).
 */
import { apiClient } from '@/lib/api/client';

export type GateResult =
  | 'admit'
  | 'already_used'
  | 'duplicate'
  | 'not_found'
  | 'wrong_event'
  | 'unpaid'
  | 'invalid';

export interface GateScanOutcome {
  result: GateResult;
  admit: boolean;
  is_duplicate: boolean;
  offline: boolean;
  message?: string;
  ticket?: {
    code?: string;
    tid?: string;
    type?: string;
    attendee?: string;
    used_at?: string | null;
  };
}

export interface GateManifest {
  gate_name: string;
  entry_opens_at: string;
  entry_closes_at: string | null;
  event_id: number;
  event_title: string;
  generated_at: string;
  public_key: string | null;
  signing_enabled: boolean;
  valid_count: number;
  valid_hashes: string[];
}

interface QueuedScan {
  code: string;
  scanned_at: string;
  client_nonce: string;
}

// ── localStorage keys ─────────────────────────────────────
const tokenKey = (eventId: number) => `gate_token_${eventId}`;
const manifestKey = (eventId: number) => `gate_manifest_${eventId}`;
const queueKey = (eventId: number) => `gate_queue_${eventId}`;

// ── Token management ──────────────────────────────────────
export function getDeviceToken(eventId: number): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(tokenKey(eventId));
}

export function setDeviceToken(eventId: number, token: string): void {
  localStorage.setItem(tokenKey(eventId), token.trim());
}

export function clearDeviceToken(eventId: number): void {
  localStorage.removeItem(tokenKey(eventId));
  localStorage.removeItem(manifestKey(eventId));
}

function revoke(eventId: number, token: string) {
  if (getDeviceToken(eventId) === token) clearDeviceToken(eventId);
}

// ── base64url helpers (zgodne z backendem) ────────────────
function b64urlToBytes(data: string): Uint8Array {
  const pad = '='.repeat((4 - (data.length % 4)) % 4);
  const b64 = (data + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function decodeJsonPayload(messageB64: string): Record<string, unknown> | null {
  try {
    const bytes = b64urlToBytes(messageB64);
    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// ── Manifest (pre-sync) ───────────────────────────────────
export async function fetchManifest(eventId: number, token: string): Promise<GateManifest> {
  const res = await apiClient.get('/tickets/gate/manifest/', {
    headers: { 'X-Gate-Token': token },
    timeout: 15_000,
  }).catch((error: { response?: { status?: number } }) => {
    if (error.response?.status === 401 || error.response?.status === 403) revoke(eventId, token);
    throw error;
  });
  const manifest = res.data as GateManifest;
  if (manifest.event_id !== eventId) throw new Error('Token bramki nie pasuje do tego wydarzenia.');
  const ready = manifest.signing_enabled && !!manifest.public_key && Array.isArray(manifest.valid_hashes)
    && !!(await importPublicKey(manifest.public_key));
  if (!ready) {
    localStorage.removeItem(manifestKey(eventId));
    return { ...manifest, signing_enabled: false, valid_hashes: [] };
  }
  try {
    localStorage.setItem(manifestKey(eventId), JSON.stringify(manifest));
    return manifest;
  } catch {
    localStorage.removeItem(manifestKey(eventId));
    // Brak miejsca na tym urządzeniu nie blokuje skanowania online.
    return { ...manifest, signing_enabled: false, valid_hashes: [] };
  }
}

export function getCachedManifest(eventId: number): GateManifest | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(manifestKey(eventId));
  if (!raw) return null;
  try {
    const manifest = JSON.parse(raw) as GateManifest;
    const age = Date.now() - Date.parse(manifest.generated_at);
    if (!(age >= 0 && age < 30 * 60_000 && manifest.entry_closes_at &&
        Date.parse(manifest.entry_opens_at) < Date.parse(manifest.entry_closes_at))) return null;
    return manifest.event_id === eventId && manifest.signing_enabled === true && manifest.public_key &&
      Array.isArray(manifest.valid_hashes) ? manifest : null;
  } catch {
    return null;
  }
}

// ── Offline signature verification (Ed25519, Web Crypto) ──
let cachedKey: { b64: string; key: CryptoKey } | null = null;

async function importPublicKey(publicKeyB64: string): Promise<CryptoKey | null> {
  if (cachedKey && cachedKey.b64 === publicKeyB64) return cachedKey.key;
  try {
    const raw = b64urlToBytes(publicKeyB64);
    const key = await crypto.subtle.importKey('raw', raw as BufferSource, { name: 'Ed25519' }, false, ['verify']);
    cachedKey = { b64: publicKeyB64, key };
    return key;
  } catch {
    return null;
  }
}

/**
 * Weryfikuje zeskanowany kod offline na podstawie manifestu.
 * Zwraca { tid } gdy ważny, albo null.
 *
 * Kod bez podpisu można sprawdzić wyłącznie online.
 */
async function verifyOffline(
  code: string,
  manifest: GateManifest
): Promise<{ tid: string } | null> {
  if (!manifest.signing_enabled || !manifest.public_key || code.split('.').length !== 2) return null;
  const [message, sig] = code.split('.');
  const payload = decodeJsonPayload(message);
  if (!payload || payload.ev !== manifest.event_id || typeof payload.tid !== 'string'
      || typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
  const key = await importPublicKey(manifest.public_key);
  if (!key) return null;
  const ok = await crypto.subtle.verify(
    { name: 'Ed25519' }, key, b64urlToBytes(sig) as BufferSource,
    new TextEncoder().encode(message) as BufferSource
  );
  return ok && manifest.valid_hashes.includes(payload.tid) ? { tid: payload.tid } : null;
}

// ── Offline queue ─────────────────────────────────────────
export function getQueue(eventId: number): QueuedScan[] {
  if (typeof window === 'undefined') return [];
  const raw = localStorage.getItem(queueKey(eventId));
  if (!raw) return [];
  try {
    return JSON.parse(raw) as QueuedScan[];
  } catch {
    return [];
  }
}

function saveQueue(eventId: number, queue: QueuedScan[]): void {
  localStorage.setItem(queueKey(eventId), JSON.stringify(queue));
}

export function getQueueLength(eventId: number): number {
  return getQueue(eventId).length;
}

// Lokalny rejestr hashy użytych offline na TYM urządzeniu (anty-podwójne wejście)
const usedOfflineKey = (eventId: number) => `gate_used_offline_${eventId}`;

function localUses(eventId: number): string[] {
  const raw = localStorage.getItem(usedOfflineKey(eventId));
  return raw ? JSON.parse(raw) : [];
}

function rememberUse(eventId: number, tid: string): void {
  try {
    const used = localUses(eventId);
    if (!used.includes(tid)) localStorage.setItem(usedOfflineKey(eventId), JSON.stringify([...used, tid]));
  } catch {
    // Nie pozostawiaj starej listy z dostępnym biletem po potwierdzonym skanie.
    localStorage.removeItem(manifestKey(eventId));
  }
}

// ── Public API: scan ──────────────────────────────────────
export async function scan(
  eventId: number,
  code: string,
  opts: { online: boolean }
): Promise<GateScanOutcome> {
  const token = getDeviceToken(eventId);
  if (!token) {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: !opts.online, message: 'Brak tokenu bramki' };
  }

  code = code.trim();
  if (getQueue(eventId).some(item => item.code === code)) {
    return { result: 'already_used', admit: false, is_duplicate: true, offline: true,
      message: 'Bilet został już zeskanowany na tym urządzeniu i czeka na synchronizację.' };
  }
  const nonce = crypto.randomUUID();
  const scannedAt = new Date().toISOString();

  if (opts.online) {
    try {
      const res = await apiClient.post(
        '/tickets/gate/scan/',
        { code, scanned_at: scannedAt, mode: 'online', client_nonce: nonce },
        { headers: { 'X-Gate-Token': token }, timeout: 10_000 }
      );
      const outcome = res.data as GateScanOutcome;
      if (outcome.admit && outcome.ticket?.tid) rememberUse(eventId, outcome.ticket.tid);
      return { ...outcome, offline: false };
    } catch (err: unknown) {
      const e = err as { response?: { status?: number; data?: GateScanOutcome } };
      if (e.response) {
        const outcome = e.response.data;
        if (e.response.status === 401 || e.response.status === 403) revoke(eventId, token);
        if (outcome?.is_duplicate && outcome.ticket?.tid) rememberUse(eventId, outcome.ticket.tid);
        return { result: outcome?.result || 'invalid', admit: false, is_duplicate: !!outcome?.is_duplicate,
          message: outcome?.message || 'Nie udało się potwierdzić biletu.', ticket: outcome?.ticket, offline: false };
      }
      // Brak odpowiedzi — sieć padła; zejdź do trybu offline poniżej
    }
  }

  // ── OFFLINE ──
  const manifest = getCachedManifest(eventId);
  if (!manifest) {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: true, message: 'Brak podpisanej listy biletów. Połącz się z internetem i zsynchronizuj bramkę.' };
  }

  const at = Date.parse(scannedAt);
  if (!manifest.entry_closes_at || at < Date.parse(manifest.entry_opens_at)
      || Date.now() >= Date.parse(manifest.entry_closes_at)) {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: true,
      message: 'Wejście poza godzinami ważności biletu.' };
  }
  const verified = await verifyOffline(code, manifest).catch(() => null);
  if (!verified) {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: true, message: 'Nie udało się potwierdzić kodu QR offline. Sprawdź bilet online.' };
  }

  if (localUses(eventId).includes(verified.tid)) {
    return { result: 'already_used', admit: false, is_duplicate: true, offline: true, message: 'Bilet już zeskanowany na tej bramce (offline)' };
  }
  try {
    saveQueue(eventId, [...getQueue(eventId), { code, scanned_at: scannedAt, client_nonce: nonce }]);
  } catch {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: true,
      message: 'Nie udało się zapisać skanu. Sprawdź wolne miejsce lub połącz się z internetem.' };
  }
  rememberUse(eventId, verified.tid);
  return { result: 'admit', admit: true, is_duplicate: false, offline: true, message: 'Wpuszczono (offline — do potwierdzenia)' };
}

// ── Reconcile (po powrocie sieci) ─────────────────────────
interface SyncResult { synced: number; duplicates: number; rejected: number }
interface Acknowledgment { client_nonce: string; code: string; result: GateResult }

const pendingSync = new Map<number, Promise<SyncResult | null>>();

export function reconcile(eventId: number): Promise<SyncResult | null> {
  const current = pendingSync.get(eventId);
  if (current) return current;
  const task = flush(eventId).finally(() => pendingSync.delete(eventId));
  pendingSync.set(eventId, task);
  return task;
}

async function flush(eventId: number): Promise<SyncResult | null> {
  const token = getDeviceToken(eventId);
  const queue = getQueue(eventId);
  const summary = { synced: 0, duplicates: 0, rejected: 0 };
  if (!token || queue.length === 0) return summary;

  try {
    for (let i = 0; i < queue.length; i += 50) {
      const scans = queue.slice(i, i + 50);
      const res = await apiClient.post('/tickets/gate/reconcile/', { scans }, {
        headers: { 'X-Gate-Token': token },
        timeout: 30_000,
      });
      if (!Array.isArray(res.data?.results)) break;
      const accepted = new Set<string>();
      for (const row of res.data.results as Acknowledgment[]) {
        if (!scans.some(s => s.client_nonce === row.client_nonce && s.code === row.code)
            || accepted.has(row.client_nonce)) continue;
        if (row.result === 'duplicate' || row.result === 'already_used') summary.duplicates++;
        else if (['not_found', 'wrong_event', 'unpaid', 'invalid'].includes(row.result)) summary.rejected++;
        else if (row.result !== 'admit') continue;
        accepted.add(row.client_nonce);
      }
      // Podczas wysyłki mogły pojawić się nowe skany. Usuwamy tylko potwierdzone wpisy.
      saveQueue(eventId, getQueue(eventId).filter(item => !accepted.has(item.client_nonce)));
      summary.synced += accepted.size;
      if (accepted.size < scans.length) break;
    }
  } catch (error: unknown) {
    const status = (error as { response?: { status?: number } }).response?.status;
    if (status === 401 || status === 403) revoke(eventId, token);
    // Zapisane partie są już rozliczone, resztę prześlemy z tymi samymi identyfikatorami.
  }
  return summary.synced > 0 ? summary : null;
}
