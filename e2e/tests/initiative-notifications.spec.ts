import { createHash } from 'node:crypto';
import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Powiadomienia sprawdzamy tylko w lokalnym środowisku E2E.');
test.use({ storageState: storageStateFor('user') });

const base = '/api/auth/initiative/notifications/';
const vapid = Buffer.from([4, ...Array(64).fill(7)]);
const subscription = {
  endpoint: 'https://push.example.invalid/initiative/test-device',
  expirationTime: null,
  keys: {
    auth: Buffer.alloc(16, 5).toString('base64url'),
    p256dh: Buffer.from([4, ...Array(64).fill(9)]).toString('base64url'),
  },
};
const device = (id: number, endpoint: string) => ({
  id, endpoint_hash: createHash('sha256').update(endpoint).digest('hex'),
  created_at: '2026-12-19T13:45:00+01:00',
});

async function notifications(page: Page, decision: 'granted' | 'denied', rejectFirstPush = false) {
  // Stan API utrzymuje się po przeładowaniu, niezależnie od symulowanej subskrypcji przeglądarki.
  const state = {
    email_enabled: false, email_available: true, vapid_public_key: vapid.toString('base64url'),
    devices: [device(17, 'https://push.example.invalid/initiative/other-device')],
  };
  const writes: { method: string; path: string; body?: unknown }[] = [];
  await page.route(url => url.pathname.startsWith(base), async route => {
    const request = route.request();
    const method = request.headers()['x-http-method-override'] || request.method();
    const path = new URL(request.url()).pathname.slice(base.length);
    const headers = {
      'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, content-type, x-http-method-override',
    };
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (method !== 'GET') {
      const body = request.postData() ? request.postDataJSON() : undefined;
      writes.push({ method, path, body });
      if (method === 'PATCH' && !path) state.email_enabled = body.email_enabled;
      else if (method === 'PUT' && path === 'push/') {
        if (rejectFirstPush) {
          rejectFirstPush = false;
          return route.fulfill({ status: 503, headers, json: { detail: 'Przerwa w działaniu usługi.' } });
        }
        state.devices.push(device(42, body.endpoint));
      } else if (method === 'DELETE') state.devices = state.devices.filter(d => path !== 'push/' + d.id + '/');
      else return route.fulfill({ status: 400, headers, json: {} });
    }
    await route.fulfill({ json: state, headers });
  });

  // Nie wywołujemy prawdziwego API powiadomień ani nie rejestrujemy service workera.
  await page.addInitScript(({ decision, subscription }) => {
    if (window !== window.top) return;
    const store = sessionStorage;
    Object.defineProperty(window, 'Notification', { value: class {
      static get permission() { return store.getItem('mockPermission') || 'default'; }
      static async requestPermission() {
        store.setItem('permissionRequests', String(Number(store.getItem('permissionRequests')) + 1));
        store.setItem('mockPermission', decision);
        return decision;
      }
    } });
    const localSubscription = {
      ...subscription,
      toJSON: () => subscription,
      unsubscribe: async () => { store.removeItem('mockSubscription'); return true; },
    };
    class PushManagerMock {
      async getSubscription() {
        return store.getItem('mockSubscription') ? localSubscription : null;
      }
      async subscribe(options: { applicationServerKey: Uint8Array; userVisibleOnly: boolean }) {
        if (Notification.permission !== 'granted') throw new Error('Brak zgody na push');
        store.setItem('mockSubscription', JSON.stringify({
          key: Array.from(new Uint8Array(options.applicationServerKey)), visible: options.userVisibleOnly,
        }));
        return localSubscription;
      }
    }
    Object.defineProperty(window, 'PushManager', { value: PushManagerMock });
    const scope = new URL('/moja-inicjatywa', location.origin).href;
    const registration = { scope, active: { state: 'activated' }, pushManager: new PushManagerMock() };
    Object.defineProperty(navigator, 'serviceWorker', { value: {
      getRegistration: async (target: string) =>
        store.getItem('mockRegistration') && new URL(target, location.origin).href === scope ? registration : undefined,
      register: async (script: string, options: { scope: string }) => {
        if (new URL(script, location.origin).pathname !== '/initiative-push.js'
            || new URL(options.scope, location.origin).href !== scope) throw new Error('Błędny zakres powiadomień');
        store.setItem('mockRegistration', 'yes');
        return registration;
      },
    } });
  }, { decision, subscription });

  await page.goto('/moja-inicjatywa');
  const panel = page.locator('[data-initiative-notifications]');
  const email = panel.getByRole('switch', { name: 'Przypomnienia e-mail' });
  const push = panel.getByRole('switch', { name: 'Powiadomienia push na tym urządzeniu' });
  const other = panel.locator('[data-notify-device="17"]');
  await expect(email).toBeEnabled();
  await expect(push).toBeEnabled();
  await expect(other).toBeVisible();
  expect(await page.evaluate(() => [sessionStorage.getItem('mockRegistration'), sessionStorage.getItem('permissionRequests')]))
    .toEqual([null, null]);
  expect(writes).toEqual([]);
  return { panel, email, push, other, writes };
}

test('Przypomnienia e-mail i push działają niezależnie po odświeżeniu i można je wyłączyć', async ({ page }) => {
  const { email, push, other, writes } = await notifications(page, 'granted');
  await expect(email).toHaveAttribute('aria-checked', 'false');
  await expect(push).toHaveAttribute('aria-checked', 'false');
  await email.click();
  await expect(email).toHaveAttribute('aria-checked', 'true');
  await expect(push).toHaveAttribute('aria-checked', 'false');
  await push.click();
  await expect(push).toHaveAttribute('aria-checked', 'true');
  expect(writes).toEqual([
    { method: 'PATCH', path: '', body: { email_enabled: true } },
    { method: 'PUT', path: 'push/', body: subscription },
  ]);
  expect(await page.evaluate(() => JSON.parse(sessionStorage.mockSubscription)))
    .toEqual({ key: [...vapid], visible: true });

  await page.reload();
  await expect(email).toHaveAttribute('aria-checked', 'true');
  await expect(push).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => sessionStorage.permissionRequests)).toBe('1');
  await push.click();
  await expect(push).toHaveAttribute('aria-checked', 'false');
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('mockSubscription'))).toBeNull();
  await expect(other).toBeVisible();
  await expect(email).toHaveAttribute('aria-checked', 'true');
  await email.click();
  await expect(email).toHaveAttribute('aria-checked', 'false');
  expect(writes.slice(2)).toEqual([
    { method: 'DELETE', path: 'push/42/' },
    { method: 'PATCH', path: '', body: { email_enabled: false } },
  ]);
  await page.reload();
  await expect(email).toBeEnabled();
  await expect(push).toBeEnabled();
  await expect(email).toHaveAttribute('aria-checked', 'false');
  await expect(push).toHaveAttribute('aria-checked', 'false');
  await other.getByRole('button', { name: /Usuń urządzenie/ }).click();
  await expect(other).toHaveCount(0);
  expect(writes.at(-1)).toMatchObject({ method: 'DELETE', path: 'push/17/' });
});

test('Odmowa powiadomień przeglądarki nie tworzy subskrypcji i nie blokuje e-maila', async ({ page }) => {
  const { panel, push, email, other, writes } = await notifications(page, 'denied');
  const blocked = panel.getByText('Powiadomienia są zablokowane w ustawieniach przeglądarki.');
  await push.click();
  await expect(blocked).toBeVisible();
  await expect(push).toBeDisabled();
  await expect(push).toHaveAttribute('aria-checked', 'false');
  await email.click();
  await expect(email).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(blocked).toBeVisible();
  await expect(push).toBeDisabled();
  await expect(push).toHaveAttribute('aria-checked', 'false');
  await expect(email).toHaveAttribute('aria-checked', 'true');
  await expect(other).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.permissionRequests)).toBe('1');
  expect(await page.evaluate(() => sessionStorage.getItem('mockSubscription'))).toBeNull();
  expect(writes).toEqual([{ method: 'PATCH', path: '', body: { email_enabled: true } }]);
});

test('Błąd zapisu push wycofuje nową subskrypcję i pozwala ponowić próbę', async ({ page }) => {
  const { panel, push, other, writes } = await notifications(page, 'granted', true);
  await push.click();
  await expect.poll(() => writes.length).toBe(1);
  await expect(panel.getByText(/Nie udało się zapisać ustawienia/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('mockSubscription'))).toBeNull();
  await expect(push).toBeEnabled();
  await expect(push).toHaveAttribute('aria-checked', 'false');
  await expect(other).toBeVisible();
  await push.click();
  await expect(push).toHaveAttribute('aria-checked', 'true');
  expect(writes.map(item => item.method)).toEqual(['PUT', 'PUT']);
  expect(await page.evaluate(() => sessionStorage.permissionRequests)).toBe('1');
});
