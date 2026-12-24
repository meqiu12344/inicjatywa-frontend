const { test } = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto, createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const origin = 'https://portal.example';
const dashboard = origin + '/moja-inicjatywa';
const source = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const key = Buffer.from([4, ...Array(64).fill(11)]).toString('base64url');

function worker(windows = []) {
  const handlers = {};
  const calls = [];
  const self = {
    location: { origin },
    addEventListener: (name, handler) => { handlers[name] = handler; },
    clients: { matchAll: async () => windows, openWindow: url => calls.push(url) },
    registration: { showNotification: (title, options) => calls.push({ title, ...options }) },
  };
  vm.runInNewContext(source('public/initiative-push.js'), { self, URL });
  const dispatch = (name, event) => {
    let promise;
    handlers[name]({ ...event, waitUntil: p => { promise = p; } });
    return promise;
  };
  return { handlers, dispatch, calls };
}

test('push worker only displays title, body and tag from the message and ignores any destination', async () => {
  const { dispatch, calls, handlers } = worker();
  assert.equal(handlers.fetch, undefined);
  const payload = { title: 'Moja Inicjatywa', body: 'Przypomnienie', tag: 'notice', url: 'https://other.invalid' };
  await dispatch('push', { data: { json: () => payload } });
  assert.deepEqual(calls[0], {
    title: payload.title, body: payload.body, tag: payload.tag, icon: '/images/favicon.ico',
  });
  await dispatch('push', { data: { json() { throw Error('bad json'); } } });
  assert.match(calls[1].body, /przypomnienie/);
  await dispatch('notificationclick', { notification: { data: payload, close() {} } });
  assert.equal(calls[2], dashboard);
});

test('click focuses an existing dashboard without opening or redirecting other tabs', async () => {
  let focused = false;
  const { dispatch, calls } = worker([
    { url: origin + '/bilety/moje', focus: () => assert.fail('scanner') },
    { url: dashboard, focus: () => { focused = true; } },
  ]);
  await dispatch('notificationclick', { notification: { close() {} } });
  assert.ok(focused);
  assert.deepEqual(calls, []);
});

function load(file, dependencies, globals) {
  const js = ts.transpileModule(source(file), {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(js, {
    exports, URL, crypto: webcrypto, location: { origin }, TextEncoder, atob,
    require: name => dependencies[name] ?? assert.fail(name), ...globals,
  });
  return exports;
}

function browser({ scanner = false, switched = false, decline = false } = {}) {
  const requests = [];
  const events = [];
  const previous = {
    endpoint: 'https://push.example/device',
    unsubscribe: async () => {
      events.push('unsubscribe');
      if (decline) return false;
      local = null;
      return true;
    },
  };
  let local = previous;
  const hash = createHash('sha256').update(previous.endpoint).digest('hex');
  const registration = {
    scope: scanner ? origin + '/' : dashboard,
    active: { state: 'activated' },
    pushManager: {
      getSubscription: async () => local,
      subscribe: async () => {
        events.push('subscribe');
        return { endpoint: 'https://push.example/replacement' };
      },
    },
  };
  const globals = {
    navigator: { serviceWorker: {
      getRegistration: async () => registration,
      register: async () => registration,
    } },
    window: { PushManager: class {} },
    localStorage: { getItem: () => switched ? 'new-access' : null },
    fetch: async (url, options) => {
      requests.push({ url, ...options });
      return { ok: true, json: async () => ({
        devices: [{ id: 8, endpoint_hash: 'another-device' }, { id: 11, endpoint_hash: hash }],
      }) };
    },
  };
  const api = load('src/lib/initiativePush.ts', {
    '@/lib/env': { getPublicApiBaseUrl: () => 'https://api.example' },
  }, globals);
  return { api, events, requests };
}

test('new opt-in replaces an unrelated endpoint, never reusing an existing subscription', async () => {
  const { api, events } = browser();
  const result = await api.subscribePush(key, [], () => {});
  assert.deepEqual(events, ['unsubscribe', 'subscribe']);
  assert.equal(result.subscription.endpoint, 'https://push.example/replacement');
  const blocked = browser({ decline: true });
  await assert.rejects(blocked.api.subscribePush(key, [], () => {}));
  assert.deepEqual(blocked.events, ['unsubscribe']);
});

test('changing accounts during the permission prompt prevents any push registration or write', async () => {
  let user = { id: 8 };
  const tokens = { access: 'current' };
  const { useNotificationSettings } = load('src/lib/api/initiativeNotifications.ts', {
    '@/lib/api/client': { apiClient: { put: () => assert.fail('write') } },
    '@/stores/authStore': { useAuthStore: { getState: () => ({ user, tokens, isAuthenticated: true }) } },
    '@/lib/initiativePush': { subscribePush: () => assert.fail('registered') },
    '@tanstack/react-query': {
      useQueryClient: () => ({}), useQuery: () => ({ data: { vapid_public_key: key, devices: [] } }),
    },
  }, {
    localStorage: { getItem: () => tokens.access },
    Notification: {
      permission: 'default',
      requestPermission: async () => { user = { id: 12 }; return 'granted'; },
    },
  });
  await assert.rejects(useNotificationSettings(8).enablePush(), /Session changed/);
});

test('logout unlinks the current device using only the captured access token', async () => {
  const { api, requests, events } = browser();
  await api.detachPushOnLogout('old-access');
  assert.deepEqual(events, ['unsubscribe']);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].url, 'https://api.example/api/auth/initiative/notifications/push/11/');
  assert.equal(requests[1].headers['X-HTTP-Method-Override'], 'DELETE');
  for (const request of requests) {
    assert.equal(request.credentials, 'omit');
    assert.equal(request.headers.Authorization, 'Bearer old-access');
  }
});

test('logout leaves the scanner and a subsequent user session intact', async () => {
  for (const options of [{ scanner: true }, { switched: true }]) {
    const { api, requests, events } = browser(options);
    await api.detachPushOnLogout('old-access');
    assert.deepEqual(events, []);
    assert.deepEqual(requests, []);
  }
});

test('iOS only offers push when the dashboard was opened as a Home Screen app', () => {
  const navigator = { platform: 'MacIntel', userAgent: 'iPad', maxTouchPoints: 5, serviceWorker: {} };
  const { pushSupport } = load('src/lib/initiativePush.ts', { '@/lib/env': {} }, {
    navigator, Notification: { permission: 'default' },
    window: {
      matchMedia: () => ({ matches: false }), PushManager: class {}, Notification: class {},
      isSecureContext: true, crypto: webcrypto,
    },
  });
  assert.equal(pushSupport(), 'home-screen');
  navigator.standalone = true;
  assert.equal(pushSupport(), 'default');
});

test('missing backend hides notification preferences without accessing browser subscriptions', async () => {
  const { useNotificationSettings } = load('src/lib/api/initiativeNotifications.ts', {
    '@/lib/api/client': { apiClient: { get: async (url, options) => {
      assert.equal(options.validateStatus(404), true);
      assert.equal(options.validateStatus(503), false);
      return { status: 404 };
    } } },
    '@/stores/authStore': { useAuthStore: { getState: () => ({
      isAuthenticated: true, user: { id: 8 }, tokens: { access: 'current' },
    }) } },
    '@/lib/initiativePush': { notificationsPath: '/auth/initiative/notifications/' },
    '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: config => config },
  }, { localStorage: { getItem: () => 'current' } });
  const { settings, browser } = useNotificationSettings(8);
  assert.equal(await settings.queryFn({}), null);
  assert.equal(browser.enabled, false);
});

test('podpowiedź kanałów rozróżnia konto, inne urządzenie i zgodę w przeglądarce bez uruchamiania wysyłki', () => {
  const { reminderChannels } = load('src/components/initiative/NotificationSettings.tsx', {
    react: require('react'), 'react/jsx-runtime': require('react/jsx-runtime'), 'lucide-react': {},
    './NotificationSettings.module.css': {}, './InitiativeDashboard.module.css': {},
  });
  const current = { id: 1 }, other = { id: 2 };
  const prefs = { email_available: true, email_enabled: false, devices: [], vapid_public_key: 'demo' };
  const channels = (data, device, support = 'granted', browser = {}) => reminderChannels({
    settings: {data: { ...prefs, ...data }}, browser: {data: { support }, ...browser}, current: device,
  });
  assert.equal(channels({}).text, 'Tylko w portalu');
  assert.equal(channels({email_enabled:true}).text, 'W portalu · E-mail');
  assert.equal(channels({email_enabled:true, email_available:false}).text, 'Tylko w portalu');
  assert.equal(channels({devices:[other]}).text, 'W portalu · Push na innych urządzeniach');
  assert.equal(channels({devices:[other,current], email_enabled:true}, current).text,
    'W portalu · E-mail · Push na tym urządzeniu · Push na innych urządzeniach');
  assert.match(channels({devices:[current]}, current, 'denied').text, /Tylko w portalu.*zablokowany/);
  assert.match(channels({devices:[current]}, current, 'home-screen').text, /ekranu początkowego/);
  assert.match(channels({devices:[current]}, current, 'granted', {isError:true}).text, /Nie udało się sprawdzić/);
  assert.match(channels({vapid_public_key:'', devices:[current]}, current).text, /niedostępny/);
  assert.equal(reminderChannels({ settings: { data:null } }).link, false);
  assert.equal(reminderChannels({ settings: { isPending:true } }).link, false);
  assert.equal(reminderChannels({ settings: { isError:true } }).link, true);
});
