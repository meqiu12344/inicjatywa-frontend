import { getPublicApiBaseUrl } from '@/lib/env';

export const notificationsPath = '/auth/initiative/notifications/';
const scope = '/moja-inicjatywa';
export type PushDevice = { id: number; endpoint_hash: string; created_at: string };

export function pushSupport() {
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (appleMobile && !window.matchMedia('(display-mode: standalone)').matches
      && !(navigator as Navigator & { standalone?: boolean }).standalone) return 'home-screen';
  if (!window.isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window)
      || !('Notification' in window) || !window.crypto?.subtle) return 'unavailable';
  return Notification.permission;
}

function hasPushScope(registration?: ServiceWorkerRegistration) {
  return registration?.scope === new URL(scope, location.origin).href;
}

export async function localPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const registration = await navigator.serviceWorker.getRegistration(scope);
  // A root registration (ticket scanner) can also match this URL.
  if (!registration || !hasPushScope(registration)) return null;
  return registration.pushManager.getSubscription();
}

export async function endpointHash(subscription: PushSubscription) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(subscription.endpoint));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function serverKey(encoded: string) {
  const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), c => c.charCodeAt(0));
  if (bytes.length !== 65 || bytes[0] !== 4) throw new Error('Invalid public key');
  return bytes;
}

async function activated(registration: ServiceWorkerRegistration) {
  if (!hasPushScope(registration)) throw new Error('Unexpected service worker scope');
  // navigator.serviceWorker.ready can resolve to the scanner instead.
  if (registration.active?.state === 'activated') return;
  const worker = registration.installing || registration.waiting || registration.active;
  if (!worker) throw new Error('Missing service worker');
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(false), 15000);
    function finish(ok: boolean) {
      window.clearTimeout(timeout);
      worker!.removeEventListener('statechange', check);
      if (ok) resolve();
      else reject(new Error('Service worker activation failed'));
    }
    function check() {
      if (worker!.state === 'activated') finish(true);
      else if (worker!.state === 'redundant') finish(false);
    }
    worker.addEventListener('statechange', check);
    check();
  });
}

// Called exclusively after an explicit opt-in and permission grant. Never send
// another account's endpoint or keys to the API, even after changing accounts.
export async function subscribePush(key: string, devices: PushDevice[], checkOwner: () => void) {
  const applicationServerKey = serverKey(key);
  const registration = await navigator.serviceWorker.register('/initiative-push.js', { scope });
  await activated(registration);
  const manager = registration.pushManager;
  const previous = await manager.getSubscription();
  let previousEndpoint: string | undefined;
  if (previous) {
    const hash = await endpointHash(previous);
    checkOwner();
    if (devices.some(device => device.endpoint_hash === hash)) return { subscription: previous, created: false };
    previousEndpoint = previous.endpoint;
    if (!await previous.unsubscribe() || await manager.getSubscription()) throw new Error('Subscription in use');
  }
  checkOwner();
  const subscription = await manager.subscribe({ userVisibleOnly: true, applicationServerKey });
  if (subscription.endpoint === previousEndpoint) {
    await subscription.unsubscribe();
    throw new Error('Subscription not replaced');
  }
  return { subscription, created: true };
}

// Explicit logout clears the auth store immediately. Use only its captured
// access token, never refresh it or obtain credentials from a later session.
export async function detachPushOnLogout(access?: string) {
  const subscription = await localPush();
  if (!subscription || localStorage.getItem('access_token')) return;
  await subscription.unsubscribe().catch(() => false);
  if (!access) return;
  const url = getPublicApiBaseUrl() + '/api' + notificationsPath;
  const headers = { Authorization: 'Bearer ' + access };
  const options = { keepalive: true, credentials: 'omit', cache: 'no-store' } as const;
  const response = await fetch(url, { ...options, headers });
  if (!response.ok) return;
  const { devices } = await response.json() as { devices: PushDevice[] };
  const hash = await endpointHash(subscription);
  const current = devices.find(item => item.endpoint_hash === hash);
  if (current) await fetch(url + 'push/' + current.id + '/', {
    ...options, method: 'POST', headers: { ...headers, 'X-HTTP-Method-Override': 'DELETE' },
  });
}
