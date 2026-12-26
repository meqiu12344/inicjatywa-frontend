export type Consent = Readonly<{ analytics: boolean; marketing: boolean }>;
type Choice = Consent & { expiresAt: number };

const key = 'ik-consent-v1';
const settingsEvent = 'ik-open-consent';
const lifetime = 180 * 24 * 60 * 60 * 1000;
const listeners = new Set<() => void>();
let memoryOnly: Choice | null = null;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;

function current(): Choice | null {
  if (typeof window === 'undefined') return null;
  try {
    const data = memoryOnly ?? JSON.parse(window.localStorage.getItem(key) ?? 'null');
    const now = Date.now();
    if (typeof data?.analytics !== 'boolean' || typeof data?.marketing !== 'boolean'
      || !Number.isSafeInteger(data.expiresAt) || data.expiresAt <= now || data.expiresAt > now + lifetime) return null;
    return data;
  } catch {
    return null;
  }
}

export function readConsent(): Consent | null {
  const data = current();
  return data && { analytics: data.analytics, marketing: data.marketing };
}

function scheduleExpiry() {
  clearTimeout(expiryTimer);
  const choice = current();
  if (!choice || !listeners.size) return;
  // Browser timers have a signed 32-bit delay. Recheck long lifetimes in smaller steps.
  const remaining = choice.expiresAt - Date.now();
  expiryTimer = setTimeout(() => {
    if (current()) scheduleExpiry();
    else notify();
  }, Math.min(remaining, 2_000_000_000));
}

function notify() {
  scheduleExpiry();
  for (const listener of listeners) listener();
}

function storageChanged(event: StorageEvent) {
  if (event.key !== key && event.key !== null) return;
  memoryOnly = null;
  notify();
}

export function saveConsent(choice: Consent): void {
  if (typeof window === 'undefined') return;
  const data = {
    analytics: choice.analytics === true, marketing: choice.marketing === true,
    expiresAt: Date.now() + lifetime,
  };
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
    memoryOnly = null;
  } catch {
    // Don't leave an older grant in storage if a replacement failed (e.g. quota).
    try { window.localStorage.removeItem(key); } catch { /* Storage is unavailable. */ }
    memoryOnly = data;
  }
  notify();
}

export function subscribeConsent(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener('storage', storageChanged);
    window.addEventListener('pageshow', notify);
    document.addEventListener('visibilitychange', notify);
    scheduleExpiry();
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener('storage', storageChanged);
      window.removeEventListener('pageshow', notify);
      document.removeEventListener('visibilitychange', notify);
      clearTimeout(expiryTimer);
    }
  };
}

export function openConsentSettings() {
  window.dispatchEvent(new Event(settingsEvent));
}

export function onConsentSettings(callback: () => void) {
  window.addEventListener(settingsEvent, callback);
  return () => window.removeEventListener(settingsEvent, callback);
}
