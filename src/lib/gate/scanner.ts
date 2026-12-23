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
  | 'document_required'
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
  received_at?: string;
  time_uncertain?: boolean;
  message?: string;
  ticket?: {
    code?: string;
    tid?: string;
    type?: string;
    required_document?: string;
    unit_price?: string;
    attendee?: string;
    used_at?: string | null;
  };
}

interface DocumentCheck {
  type: string;
  required_document: string;
  unit_price?: string;
}

export interface GateManifest {
  device_id?: number;
  gate_name: string;
  entry_opens_at: string;
  entry_closes_at: string | null;
  sync_until?: string | null;
  event_id: number;
  event_title: string;
  generated_at: string;
  public_key: string | null;
  signing_enabled: boolean;
  valid_count: number;
  valid_hashes: string[];
  // Tych identyfikatorów nie ma w valid_hashes. Stare skanery nie wpuszczą ich offline.
  document_checks?: Record<string, DocumentCheck>;
  clock?: { received: number; elapsed: number; monotonic?: number; origin?: number; invalidatedThrough?: number };
}

interface QueuedScan {
  code: string;
  scanned_at: string;
  client_nonce: string;
  device_id?: number;
  time_uncertain?: boolean;
  document_verified?: true;
}

// ── localStorage keys ─────────────────────────────────────
const tokenKey = (eventId: number) => `gate_token_${eventId}`;
const manifestKey = (eventId: number) => `gate_manifest_${eventId}`;
const invalidatedKey = (eventId: number) => `gate_invalidated_${eventId}`;
const accessKey = (eventId: number) => `gate_access_${eventId}`;
const queueKey = (eventId: number) => `gate_queue_${eventId}`;
// Nigdy nie wkładamy odmowy do kolejki wejść. Nawet starsza karta skanera
// nie może potraktować odmowy jako polecenia wykorzystania biletu.
const refusalKey = (eventId: number) => `gate_refusals_${eventId}`;
const conflictKey = (eventId: number) => `gate_conflicts_${eventId}`;

// ── Token management ──────────────────────────────────────
export function getDeviceToken(eventId: number): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(tokenKey(eventId));
}

export function setDeviceToken(eventId: number, token: string): void {
  localStorage.setItem(tokenKey(eventId), token.trim());
}

// Kod z QR jest jednorazowy. Sprawdź zapis przed jego wymianą, a po odpowiedzi
// ponownie upewnij się, że inna karta nie podłączyła bramki ani nie dodała skanów.
function checkPairingStorage(eventId: number, probe: boolean) {
  try {
    if (getDeviceToken(eventId)) return 'connected';
    const queue = JSON.parse(localStorage.getItem(queueKey(eventId)) ?? '[]');
    const refusals = JSON.parse(localStorage.getItem(refusalKey(eventId)) ?? '[]');
    if (!Array.isArray(queue) || queue.length || !Array.isArray(refusals) || refusals.length) return 'pending';
    if (probe) {
      const key = 'gate_storage_check_' + eventId;
      const value = '0'.repeat(43);
      localStorage.setItem(key, value);
      const saved = localStorage.getItem(key) === value;
      localStorage.removeItem(key);
      if (!saved) return 'storage';
    }
    return null;
  } catch {
    return 'storage';
  }
}

export async function pairDevice(eventId: number, code: string) {
  if (!Number.isSafeInteger(eventId) || eventId < 1 || !/^[A-Za-z0-9_:.~-]{20,400}$/.test(code)) {
    return { error: 'invalid' } as const;
  }
  const blocked = checkPairingStorage(eventId, true);
  if (blocked) return { error: blocked } as const;
  if (!navigator.onLine) return { error: 'network' } as const;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(apiClient.defaults.baseURL + '/api/tickets/gate/pair/', {
      method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
      referrerPolicy: 'no-referrer', signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_id: eventId, code }),
    });
    if (response.status === 400) return { error: 'invalid' } as const;
    if (!response.ok) return { error: 'network' } as const;
    const data = await response.json();
    if (data?.event_id !== eventId || !Number.isSafeInteger(data.device_id) || data.device_id < 1 ||
        typeof data.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.token)) {
      return { error: 'invalid' } as const;
    }
    const changed = checkPairingStorage(eventId, false);
    if (changed) return { error: changed } as const;
    try {
      // Nie korzystaj z listy poprzedniej bramki, nawet po utracie sieci.
      localStorage.removeItem(manifestKey(eventId));
      localStorage.removeItem(accessKey(eventId));
      if (data.entry_closes_at) saveDeadline(eventId, deadlineFromResponse(data));
      setDeviceToken(eventId, data.token);
      if (getDeviceToken(eventId) !== data.token) return { error: 'storage' } as const;
    } catch {
      return { error: 'storage' } as const;
    }
    return { token: data.token as string } as const;
  } catch {
    return { error: 'network' } as const;
  } finally {
    window.clearTimeout(timer);
  }
}

export function clearDeviceToken(eventId: number): void {
  localStorage.removeItem(tokenKey(eventId));
  localStorage.removeItem(manifestKey(eventId));
  localStorage.removeItem(accessKey(eventId));
  dismissConflicts(eventId);
}

function revoke(eventId: number, token: string) {
  if (getDeviceToken(eventId) === token) clearDeviceToken(eventId);
}

// GateDevice.issue_token() koduje 32 bajty jako 43 znaki base64url.
// Rozpoznaj też token innej bramki, np. w linku lub po prefiksie TICKET:.
export function gateTokenWarning(code: string, token: string | null): string | null {
  if ((token && code.trim() === token) || /#pair=/i.test(code) || /(?:^|[^A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/.test(code)) {
    return 'To kod do połączenia bramki. Zeskanuj kod QR z biletu uczestnika.';
  }
  return null;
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
const LIST_LIFETIME = 30 * 60_000;
const UNCERTAIN_MS = 2_000;
const MAX_SKEW_MS = 5 * 60_000;

/** Recheck on tab resume even when the OS paused timers and missed network events. */
export function watchGateConnection(onChange: (online: boolean) => void): () => void {
  const check = () => onChange(navigator.onLine);
  const resume = () => {
    if (document.visibilityState === 'visible') check();
  };
  check();
  const timer = window.setInterval(check, 60_000);
  window.addEventListener('online', check);
  window.addEventListener('offline', check);
  window.addEventListener('pageshow', resume);
  document.addEventListener('visibilitychange', resume);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('online', check);
    window.removeEventListener('offline', check);
    window.removeEventListener('pageshow', resume);
    document.removeEventListener('visibilitychange', resume);
  };
}

export function usableUntil(manifest: GateManifest): number {
  return Math.min(
    Date.parse(manifest.generated_at) + LIST_LIFETIME,
    manifest.entry_closes_at ? Date.parse(manifest.entry_closes_at) : NaN
  );
}

// Serwer wystawił listę pomiędzy początkiem a końcem żądania. Dla otwarcia
// i zapisu skanu używamy dolnej granicy czasu, dla wygaśnięcia zawsze górnej.
function serverTime(manifest: Pick<GateManifest, 'clock' | 'generated_at'>, deadlineOnly = false) {
  const { clock } = manifest;
  if (!clock || !Number.isFinite(clock.elapsed) || clock.elapsed < 0 || clock.elapsed > 15_000) return null;
  const wall = Date.now() - clock.received;
  const running = typeof performance !== 'undefined' && clock.origin === performance.timeOrigin &&
    clock.monotonic !== undefined ? performance.now() - clock.monotonic : wall;
  if (!Number.isFinite(wall) || !Number.isFinite(running) || Math.max(wall, running) < 0) return null;
  const generated = Date.parse(manifest.generated_at);
  if (!Number.isFinite(generated)) return null;
  // Źle ustawiony zegar wyłącza potwierdzanie wejść offline, ale nie odliczanie
  // czasu do zamknięcia od ostatniej odpowiedzi serwera.
  if (!deadlineOnly && (Math.min(wall, running) < 0 || Math.abs(clock.received - generated) > MAX_SKEW_MS)) return null;
  const earliest = generated + Math.floor(Math.min(wall, running));
  const latest = generated + Math.ceil(Math.max(wall, running)) + clock.elapsed;
  return { earliest, latest, uncertain: latest - earliest > UNCERTAIN_MS };
}

export function remainingTime(manifest: GateManifest): number {
  const now = serverTime(manifest);
  return now ? Math.max(0, usableUntil(manifest) - now.latest) : 0;
}

function fresh(manifest: GateManifest) {
  return remainingTime(manifest) > 0 && !!manifest.entry_closes_at &&
    Date.parse(manifest.entry_opens_at) < Date.parse(manifest.entry_closes_at);
}

// Ręczne odświeżenie i powrót sieci mogą się nałożyć. Wolniejsza odpowiedź
// nie może przywrócić starszej listy ani dostępu po odłączeniu urządzenia.
const latestFetch = new Map<number, symbol>();
export class SupersededRefresh extends Error {}

// Odpowiedź mogła przyjść w innej karcie lub w trakcie odświeżenia listy.
// Zachowaj tylko granicę czasu serwera, bez danych biletu czy bramki.
function invalidatedThrough(eventId: number) {
  return Number(localStorage.getItem(invalidatedKey(eventId)) || 0);
}

function invalidateManifest(eventId: number, token: string, receivedAt?: string) {
  if (getDeviceToken(eventId) !== token) return;
  const cached = getCachedManifest(eventId);
  const cutoff = Math.max(invalidatedThrough(eventId) + 1,
    Date.parse(cached?.generated_at || '') || 0, Date.parse(receivedAt || '') || 0);
  latestFetch.delete(eventId);
  localStorage.removeItem(manifestKey(eventId));
  localStorage.setItem(invalidatedKey(eventId), String(cutoff));
}

// Sam termin działa również bez listy offline i po jej 30-minutowej ważności.
// Po wygaśnięciu nie zachowujemy w nim żadnych danych biletów ani tokenu.
type Deadline = Pick<GateManifest, 'entry_closes_at' | 'sync_until' | 'generated_at' | 'clock'> & {
  expired?: boolean;
};
type AccessResponse = { entry_closes_at: string; sync_until: string; server_time: string; code?: string };

function deadlineFromResponse(data: AccessResponse): Deadline {
  return {
    entry_closes_at: data.entry_closes_at, sync_until: data.sync_until,
    generated_at: data.server_time, clock: { received: Date.now(), elapsed: 0,
      monotonic: typeof performance !== 'undefined' ? performance.now() : undefined,
      origin: typeof performance !== 'undefined' ? performance.timeOrigin : undefined },
  };
}

function saveDeadline(eventId: number, { entry_closes_at, sync_until, generated_at, clock, expired }: Deadline) {
  const raw = JSON.stringify({ entry_closes_at, sync_until, generated_at, clock, expired });
  try {
    localStorage.setItem(accessKey(eventId), raw);
  } catch {
    // Najpierw zwolnij miejsce po liście. Nigdy nie usuwaj oczekujących skanów.
    localStorage.removeItem(manifestKey(eventId));
    localStorage.setItem(accessKey(eventId), raw);
  }
}

export function checkGateAccess(eventId: number): { expired: boolean; nextCheck: number | null } {
  const active = { expired: false, nextCheck: null };
  const token = getDeviceToken(eventId);
  // Obsłuż również listy zapisane na telefonach przed aktualizacją.
  const raw = localStorage.getItem(accessKey(eventId)) || (token && localStorage.getItem(manifestKey(eventId)));
  if (!raw) return active;
  let deadline: Deadline;
  try { deadline = JSON.parse(raw); } catch { return active; }
  const close = Date.parse(deadline?.entry_closes_at || '');
  if (!Number.isFinite(close) && !deadline?.expired) return active;
  const now = serverTime(deadline, true)?.latest ?? Date.now();
  if (!deadline.expired && now < close) return { expired: false, nextCheck: close - now };
  // Zamknięcie jest trwałe, nawet po cofnięciu zegara lub przeładowaniu karty.
  if (!deadline.expired) saveDeadline(eventId, { ...deadline, expired: true });
  if (!token) return { expired: true, nextCheck: null };
  latestFetch.delete(eventId);
  localStorage.removeItem(manifestKey(eventId));
  const until = deadline.sync_until ? Date.parse(deadline.sync_until) : close + 12 * 60 * 60_000;
  if (getQueueLength(eventId) > 0 && now < until) return { expired: true, nextCheck: until - now };
  localStorage.removeItem(tokenKey(eventId));
  return { expired: true, nextCheck: null };
}

function recordClosure(eventId: number, token: string, data: AccessResponse, syncClosed = false) {
  if (getDeviceToken(eventId) !== token) return;
  saveDeadline(eventId, { ...deadlineFromResponse(data), expired: true });
  checkGateAccess(eventId);
  if (syncClosed && getDeviceToken(eventId) === token) localStorage.removeItem(tokenKey(eventId));
}

function handleGateError(eventId: number, token: string, error: unknown, sync = false) {
  const response = (error as { response?: { status?: number; data?: AccessResponse } }).response;
  if (response?.status === 401 || response?.status === 403) revoke(eventId, token);
  if (response?.status === 410 && response.data?.code === 'gate_expired') {
    recordClosure(eventId, token, response.data, sync);
  }
}

export async function fetchManifest(eventId: number, token: string): Promise<GateManifest> {
  const previous = getDeviceToken(eventId);
  const cutoff = invalidatedThrough(eventId);
  const request = Symbol();
  latestFetch.set(eventId, request);
  const start = Date.now();
  const before = typeof performance !== 'undefined' ? performance.now() : undefined;
  const res = await apiClient.get('/tickets/gate/manifest/', {
    headers: { 'X-Gate-Token': token },
    params: { refresh: start },
    timeout: 15_000,
  }).catch((error: unknown) => {
    const superseded = latestFetch.get(eventId) !== request;
    handleGateError(eventId, token, error);
    if (superseded) throw new SupersededRefresh();
    throw error;
  });
  const received = Date.now();
  const monotonic = typeof performance !== 'undefined' ? performance.now() : undefined;
  const elapsed = Math.ceil(Math.max(received - start, before !== undefined && monotonic !== undefined
    ? monotonic - before : received - start));
  const manifest: GateManifest = { ...res.data, clock: {
    received, elapsed, monotonic, origin: typeof performance !== 'undefined' ? performance.timeOrigin : undefined,
    invalidatedThrough: cutoff,
  } };
  if (manifest.event_id !== eventId) throw new Error('Token bramki nie pasuje do tego wydarzenia.');
  const ready = manifest.signing_enabled === true && fresh(manifest) && !!manifest.public_key && Array.isArray(manifest.valid_hashes)
    && !!(await importPublicKey(manifest.public_key));
  if (latestFetch.get(eventId) !== request || getDeviceToken(eventId) !== previous ||
      cutoff !== invalidatedThrough(eventId) || Date.parse(manifest.generated_at) <= cutoff) {
    throw new SupersededRefresh('Zmieniono połączenie z bramką.');
  }
  const cached = getCachedManifest(eventId);
  if (cached && previous === token && Date.parse(cached.generated_at) === Date.parse(manifest.generated_at) && ready) {
    return cached;
  }
  if (cached && previous === token && Date.parse(cached.generated_at) > Date.parse(manifest.generated_at)) {
    throw new Error('Otrzymano starszą listę biletów.');
  }
  saveDeadline(eventId, manifest);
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
    if ((manifest.clock?.invalidatedThrough ?? 0) !== invalidatedThrough(eventId)) return null;
    return manifest.event_id === eventId && fresh(manifest) && manifest.signing_enabled === true && manifest.public_key &&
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

/** Niejasny, niepełny albo sprzeczny wpis nigdy nie zezwala na wejście. */
function admissionRule(manifest: GateManifest, tid: string): DocumentCheck | 'standard' | null {
  const checks = manifest.document_checks;
  const standard = manifest.valid_hashes.includes(tid);
  if (checks !== undefined && (!checks || typeof checks !== 'object' || Array.isArray(checks))) return null;
  if (!checks || !Object.prototype.hasOwnProperty.call(checks, tid)) return standard ? 'standard' : null;
  const entry = checks[tid];
  if (standard || typeof entry?.type !== 'string' || !entry.type.trim() ||
      typeof entry.required_document !== 'string' || !entry.required_document.trim()) return null;
  return entry;
}

/** Podpis sprawdzamy ponownie po decyzji obsługi, zanim zapiszemy skan. */
async function verifyOffline(
  code: string,
  manifest: GateManifest,
  latest: number
): Promise<{ tid: string; exp: number } | null> {
  if (!manifest.signing_enabled || !manifest.public_key || code.split('.').length !== 2) return null;
  const [message, sig] = code.split('.');
  const payload = decodeJsonPayload(message);
  if (!payload || payload.ev !== manifest.event_id || typeof payload.tid !== 'string'
      || typeof payload.exp !== 'number' || payload.exp < Math.floor(latest / 1000)) return null;
  const key = await importPublicKey(manifest.public_key);
  if (!key) return null;
  const ok = await crypto.subtle.verify(
    { name: 'Ed25519' }, key, b64urlToBytes(sig) as BufferSource,
    new TextEncoder().encode(message) as BufferSource
  );
  return ok && admissionRule(manifest, payload.tid) ? { tid: payload.tid, exp: payload.exp } : null;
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
  const entries = getQueue(eventId).length;
  // Nie odłączaj bramki ani nie nadpisuj nieczytelnej kolejki.
  return entries + (getRefusals(eventId)?.length ?? 1);
}

type RefusalReason = 'missing_document' | 'invalid_document' | 'no_entitlement';
interface Refusal {
  event_id: number;
  device_id?: number;
  code: string;
  client_nonce: string;
  scanned_at: string;
  reason: RefusalReason;
  mode: 'online' | 'offline';
}

function getRefusals(eventId: number): Refusal[] | null {
  if (typeof window === 'undefined') return [];
  try {
    const rows = JSON.parse(localStorage.getItem(refusalKey(eventId)) ?? '[]');
    return Array.isArray(rows) ? rows : null;
  } catch { return null; }
}

function saveRefusals(eventId: number, rows: Refusal[]) {
  if (!rows.length) localStorage.removeItem(refusalKey(eventId));
  else localStorage.setItem(refusalKey(eventId), JSON.stringify(rows));
}

function validRefusal(row: Refusal, eventId: number, token: string | null) {
  return row?.event_id === eventId && typeof row.code === 'string' && !!row.code.trim() && row.code.length <= 255 &&
    typeof row.client_nonce === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(row.client_nonce) &&
    !gateTokenWarning(row.code, token) && !gateTokenWarning(row.client_nonce, token) &&
    ['missing_document', 'invalid_document', 'no_entitlement'].includes(row.reason) &&
    typeof row.scanned_at === 'string' && Number.isFinite(Date.parse(row.scanned_at)) &&
    (row.mode === 'online' || (row.mode === 'offline' && Number.isSafeInteger(row.device_id) && row.device_id! > 0));
}

async function postRefusal(row: Refusal, token: string | null) {
  const route = token ? '/tickets/gate/refuse/' : `/tickets/organizer/event/${row.event_id}/gates/refuse/`;
  const { event_id, device_id, code, client_nonce, scanned_at, reason, mode } = row;
  const { data } = await apiClient.post(route, { event_id, device_id, code, client_nonce, scanned_at, reason, mode }, {
    headers: token ? { 'X-Gate-Token': token } : undefined, timeout: 10_000,
  });
  if (data?.recorded !== true || data.result !== reason || data.client_nonce !== client_nonce) return null;
  if (data.conflict === true) return mode === 'offline' ? 'conflict' : null;
  return data.conflict === undefined || data.conflict === false ? 'recorded' : null;
}

export async function refuseEntry(
  eventId: number, decision: { code: string; token: string | null; tid: string; offline: boolean },
  reason: RefusalReason, nonce: string,
): Promise<{ queued: boolean }> {
  const { code, token, tid } = decision;
  const manifest = token ? getCachedManifest(eventId) : null;
  const clock = manifest && serverTime(manifest);
  const item: Refusal = { event_id: eventId, code, reason, client_nonce: nonce, mode: 'online',
    scanned_at: new Date(clock?.earliest ?? Date.now()).toISOString() };
  const failed = 'Nie zapisano odmowy. Sprawdź połączenie z bramką i ponów próbę.';
  if (token !== getDeviceToken(eventId) || checkGateAccess(eventId).expired || !validRefusal(item, eventId, token)) {
    throw new Error(failed);
  }
  if (navigator.onLine && !decision.offline) {
    let acknowledged = false;
    try {
      acknowledged = (await postRefusal(item, token)) === 'recorded';
    } catch (error) {
      const response = (error as { response?: { status?: number } })?.response;
      if (response) {
        if (token) handleGateError(eventId, token, error);
        // Po sprawdzeniu dokumentu bilet mógł już zostać użyty na innej bramce.
        if (token && response.status === 409) invalidateManifest(eventId, token);
        throw new Error(failed);
      }
      // Po utracie odpowiedzi ponawiamy wyłącznie z tym samym identyfikatorem.
    }
    if (acknowledged) return { queued: false };
  }
  if (!token || !manifest?.device_id || !clock || clock.earliest < Date.parse(manifest.entry_opens_at) ||
      (await verifyOffline(code, manifest, clock.latest).catch(() => null))?.tid !== tid) {
    throw new Error(failed);
  }
  const latest = getCachedManifest(eventId);
  const rule = latest && admissionRule(latest, tid);
  if (!rule || rule === 'standard' || latest?.device_id !== manifest.device_id || latest.public_key !== manifest.public_key ||
      token !== getDeviceToken(eventId) || checkGateAccess(eventId).expired) throw new Error(failed);
  const queue = getRefusals(eventId);
  if (!queue) throw new Error('Nie można odczytać zapisanych odmów. Połącz się z internetem i ponów próbę.');
  const earlier = queue.find(r => r.client_nonce === nonce);
  if (earlier && (earlier.reason !== reason || earlier.code !== code)) throw new Error(failed);
  if (!earlier) {
    try {
      saveRefusals(eventId, [...queue, { ...item, mode: 'offline', device_id: manifest.device_id }]);
    } catch { throw new Error('Brak zapisu odmowy na telefonie. Sprawdź wolne miejsce i połączenie.'); }
  }
  return { queued: true };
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

function applyOnlineDecision(eventId: number, token: string, outcome?: GateScanOutcome) {
  if (!outcome || getDeviceToken(eventId) !== token || outcome.result === 'document_required') return;
  if ((outcome.admit || outcome.is_duplicate) && outcome.ticket?.tid) {
    rememberUse(eventId, outcome.ticket.tid);
  } else if (['unpaid', 'invalid', 'not_found', 'wrong_event', 'already_used', 'duplicate'].includes(outcome.result)) {
    // Przy zwrocie serwer nie musi zwracać identyfikatora QR. Ręczne wpisanie
    // numeru też musi zablokować wpuszczenie z wcześniejszej listy.
    invalidateManifest(eventId, token, outcome.received_at);
  }
}

// ── Public API: scan ──────────────────────────────────────
export async function scan(
  eventId: number,
  code: string,
  opts: { online: boolean; confirmation?: DocumentCheck & { tid: string; code: string } }
): Promise<GateScanOutcome> {
  if (checkGateAccess(eventId).expired) {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: !opts.online,
      message: 'Dostęp do bramki wygasł.' };
  }
  const token = getDeviceToken(eventId);
  if (!token) {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: !opts.online, message: 'Brak tokenu bramki' };
  }

  code = code.trim();
  const warning = gateTokenWarning(code, token);
  if (warning) {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: !opts.online, message: warning };
  }
  const confirmation = opts.confirmation;
  if (confirmation && (confirmation.code !== code || !confirmation.tid || !confirmation.required_document.trim())) {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: !opts.online,
      message: 'Zeskanuj bilet ponownie i sprawdź dokument.' };
  }
  if (getQueue(eventId).some(item => item.code === code)) {
    return { result: 'already_used', admit: false, is_duplicate: true, offline: true,
      message: 'Bilet został już zeskanowany na tym urządzeniu i czeka na synchronizację.' };
  }
  const nonce = crypto.randomUUID();
  const manifest = getCachedManifest(eventId);
  const clock = manifest && serverTime(manifest);
  const scannedAt = new Date(clock?.earliest ?? Date.now()).toISOString();

  if (opts.online) {
    try {
      const res = await apiClient.post(
        '/tickets/gate/scan/',
        { code, scanned_at: scannedAt, mode: 'online', client_nonce: nonce,
          ...(confirmation && { document_verified: true }) },
        { headers: { 'X-Gate-Token': token }, timeout: 10_000 }
      );
      const outcome = res.data as GateScanOutcome;
      applyOnlineDecision(eventId, token, outcome);
      return { ...outcome, offline: false };
    } catch (err: unknown) {
      const e = err as { response?: { status?: number; data?: GateScanOutcome } };
      if (e.response) {
        const outcome = e.response.data;
        handleGateError(eventId, token, err);
        applyOnlineDecision(eventId, token, outcome);
        return { result: outcome?.result || 'invalid', admit: false, is_duplicate: !!outcome?.is_duplicate,
          message: outcome?.message || 'Nie udało się potwierdzić biletu.', ticket: outcome?.ticket, offline: false };
      }
      // Brak odpowiedzi — sieć padła; zejdź do trybu offline poniżej
    }
  }

  // ── OFFLINE ──
  if (!manifest || !clock) {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: true, message: 'Brak podpisanej listy biletów. Połącz się z internetem i zsynchronizuj bramkę.' };
  }

  const at = clock.earliest;
  if (!manifest.entry_closes_at || at < Date.parse(manifest.entry_opens_at)
      || clock.latest >= Date.parse(manifest.entry_closes_at)) {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: true,
      message: 'Wejście poza godzinami ważności biletu.' };
  }
  const verified = await verifyOffline(code, manifest, clock.latest).catch(() => null);
  if (!verified) {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: true, message: 'Nie udało się potwierdzić kodu QR offline. Sprawdź bilet online.' };
  }

  // Podczas weryfikacji mogła nadejść lista po zwrocie lub minąć czas ważności.
  const latest = getCachedManifest(eventId);
  const checkedAt = latest && serverTime(latest);
  const rule = latest && admissionRule(latest, verified.tid);
  const previous = admissionRule(manifest, verified.tid);
  if (getDeviceToken(eventId) !== token || !latest || !checkedAt || latest.public_key !== manifest.public_key ||
      verified.exp < Math.floor(checkedAt.latest / 1000) ||
      at < Date.parse(latest.entry_opens_at) || !rule || latest.device_id !== manifest.device_id ||
      (rule === 'standard' && previous !== 'standard') ||
      (confirmation && (rule === 'standard' || confirmation.tid !== verified.tid ||
        confirmation.type !== rule.type || confirmation.required_document !== rule.required_document))) {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: true,
      message: 'Lista biletów zmieniła się lub wygasła. Sprawdź bilet online.' };
  }
  if (localUses(eventId).includes(verified.tid)) {
    return { result: 'already_used', admit: false, is_duplicate: true, offline: true, message: 'Bilet już zeskanowany na tej bramce (offline)' };
  }
  if (rule !== 'standard' && !confirmation) {
    return { result: 'document_required', admit: false, is_duplicate: false, offline: true,
      ticket: { tid: verified.tid, type: rule.type, required_document: rule.required_document, unit_price: rule.unit_price } };
  }
  try {
    saveQueue(eventId, [...getQueue(eventId), {
      code, scanned_at: scannedAt, client_nonce: nonce, device_id: manifest.device_id,
      time_uncertain: clock.uncertain || checkedAt.uncertain,
      ...(confirmation && { document_verified: true }),
    }]);
  } catch {
    return { result: 'invalid', admit: false, is_duplicate: false, offline: true,
      message: 'Nie udało się zapisać skanu. Sprawdź wolne miejsce lub połącz się z internetem.' };
  }
  rememberUse(eventId, verified.tid);
  return { result: 'admit', admit: true, is_duplicate: false, offline: true,
    time_uncertain: clock.uncertain || checkedAt.uncertain,
    ...(confirmation && { ticket: { tid: verified.tid, type: confirmation.type } }),
    message: clock.uncertain || checkedAt.uncertain
      ? 'Niepewny czas skanu. Po synchronizacji organizator musi sprawdzić to wejście.'
      : 'Skan zapisany offline. Czeka na potwierdzenie serwera.' };
}

// ── Reconcile (po powrocie sieci) ─────────────────────────
interface SyncResult { synced: number; duplicates: number; rejected: number; review: number; refusalConflicts: number }
interface Acknowledgment { client_nonce: string; code: string; result: GateResult | 'review' }

// Po ponownym otwarciu pokaż nierozpatrzone konflikty. Zachowujemy wyłącznie
// liczniki na tym urządzeniu, bez kodów biletów i bez danych uczestników.
export function conflicts(eventId: number): { duplicates: number; rejected: number; review?: number; refusalConflicts?: number } {
  try {
    const raw = localStorage.getItem(conflictKey(eventId));
    if (raw) {
      const { duplicates, rejected, review, refusalConflicts } = JSON.parse(raw);
      if (Number.isSafeInteger(duplicates) && duplicates >= 0 && Number.isSafeInteger(rejected) && rejected >= 0) {
        return { duplicates: Number(duplicates), rejected: Number(rejected),
          ...(Number.isSafeInteger(review) && review > 0 ? { review: Number(review) } : {}),
          ...(Number.isSafeInteger(refusalConflicts) && refusalConflicts > 0 ? { refusalConflicts } : {}) };
      }
    }
  } catch { /* Pamięć lokalna może być niedostępna. */ }
  return { duplicates: 0, rejected: 0 };
}

export function dismissConflicts(eventId: number) {
  localStorage.removeItem(conflictKey(eventId));
}

const pendingSync = new Map<number, Promise<SyncResult | null>>();

export function reconcile(eventId: number): Promise<SyncResult | null> {
  const current = pendingSync.get(eventId);
  if (current) return current;
  const task = flush(eventId, false).finally(() => pendingSync.delete(eventId));
  pendingSync.set(eventId, task);
  return task;
}

// Po wycofaniu tokenu wyłącznie właściciel wydarzenia lub administracja
// może przekazać kolejkę do rozpatrzenia. Nie używamy tokenu nowej bramki.
export async function handoff(eventId: number): Promise<SyncResult | null> {
  const current = pendingSync.get(eventId);
  if (current) await current;
  if (getDeviceToken(eventId) || pendingSync.has(eventId)) return null;
  const task = flush(eventId, true).finally(() => pendingSync.delete(eventId));
  pendingSync.set(eventId, task);
  return task;
}

export function reviewPath(eventId: number) {
  return `/tickets/organizer/event/${eventId}/scan-reviews/`;
}

async function flush(eventId: number, transfer: boolean): Promise<SyncResult | null> {
  if (!transfer) checkGateAccess(eventId);
  const token = getDeviceToken(eventId);
  const pending = getQueue(eventId);
  const summary = { synced: 0, duplicates: 0, rejected: 0, review: 0, refusalConflicts: 0 };
  const refusals = getRefusals(eventId) ?? [];
  if ((transfer ? !!token : !token) || (!pending.length && !refusals.length)) return summary;

  try {
    // Kolejka powinna zawierać tylko podpisane bilety. Nigdy nie przesyłaj
    // tokenu jako skanu, również przy przekazaniu kolejki organizatorowi.
    const tickets = pending.filter(item => !gateTokenWarning(item.code, token));
    if (tickets.length !== pending.length) saveQueue(eventId, tickets);
    // Nie usuwaj biletu ani nie nadawaj nowego identyfikatora, gdy błędny
    // jest sam nonce. Pozostałe skany mogą zostać bezpiecznie rozliczone.
    const queue = tickets.filter(item => !gateTokenWarning(item.client_nonce, token));
    for (let i = 0; i < queue.length; i += 50) {
      if (getDeviceToken(eventId) !== token) break;
      const scans = queue.slice(i, i + 50);
      const res = await apiClient.post(transfer ? reviewPath(eventId) : '/tickets/gate/reconcile/', { scans }, {
        headers: token ? { 'X-Gate-Token': token } : undefined,
        timeout: 30_000,
      });
      if (token && res.data?.gate_expired === true) recordClosure(eventId, token, res.data);
      if (!Array.isArray(res.data?.results)) break;
      const accepted = new Set<string>();
      for (const row of res.data.results as Acknowledgment[]) {
        if (!scans.some(s => s.client_nonce === row.client_nonce && s.code === row.code)
            || accepted.has(row.client_nonce)) continue;
        if (row.result === 'review') summary.review++;
        else if (row.result === 'duplicate' || row.result === 'already_used') summary.duplicates++;
        else if (['not_found', 'wrong_event', 'unpaid', 'invalid', 'document_required'].includes(row.result)) summary.rejected++;
        else if (row.result !== 'admit') continue;
        accepted.add(row.client_nonce);
      }
      // Podczas wysyłki mogły pojawić się nowe skany. Usuwamy tylko potwierdzone wpisy.
      saveQueue(eventId, getQueue(eventId).filter(item => !accepted.has(item.client_nonce) ||
        !scans.some(s => s.client_nonce === item.client_nonce && s.code === item.code)));
      summary.synced += accepted.size;
      if (accepted.size < scans.length) break;
    }
  } catch (error: unknown) {
    if (token) handleGateError(eventId, token, error, true);
    // Zapisane partie są już rozliczone, resztę prześlemy z tymi samymi identyfikatorami.
  }
  for (const row of refusals) {
    if (getDeviceToken(eventId) !== token) break;
    if (!validRefusal(row, eventId, token) || row.mode !== 'offline') continue;
    try {
      const ack = await postRefusal(row, token);
      if (!ack) continue;
      if (ack === 'conflict' && token) invalidateManifest(eventId, token);
      const current = getRefusals(eventId);
      if (!current) break;
      const next = current.filter(item =>
        item?.client_nonce !== row.client_nonce || item.code !== row.code || item.reason !== row.reason);
      if (current.length === next.length) continue;
      saveRefusals(eventId, next);
      if (ack === 'conflict') summary.refusalConflicts++;
      summary.synced++;
    } catch (error) {
      if (token) handleGateError(eventId, token, error, true);
      if (!(error as { response?: unknown })?.response) break;
    }
  }
  if ((summary.duplicates || summary.rejected || summary.review || summary.refusalConflicts) && getDeviceToken(eventId) === token) {
    const previous = conflicts(eventId);
    const review = (previous.review || 0) + summary.review;
    const refusalConflicts = (previous.refusalConflicts || 0) + summary.refusalConflicts;
    try {
      localStorage.setItem(conflictKey(eventId), JSON.stringify({
        duplicates: previous.duplicates + summary.duplicates,
        rejected: previous.rejected + summary.rejected,
        ...(review ? { review } : {}),
        ...(refusalConflicts ? { refusalConflicts } : {}),
      }));
    } catch { /* Ekran pokaże wynik bieżącej synchronizacji. */ }
  }
  if (token && getDeviceToken(eventId) === token) checkGateAccess(eventId);
  return summary.synced > 0 ? summary : null;
}
