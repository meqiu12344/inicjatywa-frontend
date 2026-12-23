// Telefon wymienia zaproszenie tylko po decyzji obsługi. Bez sieci ani kamery.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');
const { window } = new JSDOM('<div></div>', { url: 'https://example.invalid/' });
const { document, navigator, localStorage } = window;
Object.assign(globalThis, { document, window, IS_REACT_ACT_ENVIRONMENT: true });
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
after(() => window.close());

function compile(fileName) {
  const script = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), { fileName, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  return (mocks, fetch) => {
    const exports = {};
    vm.runInNewContext(script, { exports, document, navigator, localStorage, window, fetch, AbortController,
      require: name => mocks[name] ?? require(name) });
    return exports;
  };
}

const loadPage = compile('src/app/bilety/skaner/[eventId]/page.tsx');
const loadGate = compile('src/lib/gate/scanner.ts');
const token = 'D'.repeat(43);
const code = 'pair:42:one-time-test-code';
const ok = { ok: true, status: 200, json: async () => ({ event_id: 42, device_id: 8, token }) };

async function phone(t, setup = {}) {
  localStorage.clear();
  setup.before?.();
  let invitation = setup.code ?? code;
  const calls = [];
  let refreshes = 0;
  const mocks = {
    react: { ...React, use: params => params },
    'react-hot-toast': { success() {} },
    ...require('./scanner-hooks.cjs')(window),
    '@/components/QRScanner': () => React.createElement('span', null, 'Aparat'),
    'next/link': props => React.createElement('a', props),
    '@/lib/auth/store': { useHydration: () => true, useAuthStore: () => false },
    '@/lib/gate/pairing': { takeGatePairing: () => { const result = invitation; invitation = null; return result; } },
    '@/lib/api/client': { apiClient: { defaults: { baseURL: 'https://api.example.invalid' },
      get: async () => { refreshes++; throw Error('manifest offline'); } } },
    '@/lib/gate/entryWindow': { entryWindowLabel: () => '' },
    '@/lib/utils/polish': {},
  };
  const gate = loadGate(mocks, async (url, opts) => {
    calls.push({ url, opts });
    return setup.response ? setup.response() : ok;
  });
  const Page = loadPage({ ...mocks, '@/lib/gate/scanner': gate }).default;
  const main = document.querySelector('div');
  const root = createRoot(main);
  t.after(() => act(() => root.unmount()));
  await act(() => root.render(React.createElement(React.StrictMode, null,
    React.createElement(Page, { params: { eventId: '42' } }))));
  return {
    calls, gate, main,
    get refreshes() { return refreshes; },
    button: text => [...main.querySelectorAll('button')].find(el => el.textContent === text),
    offer: value => act(() => { invitation = value; window.dispatchEvent(new window.Event('ik:gate-pairing')); }),
  };
}

test('skan QR wymaga kliknięcia, a awaria pobierania listy nie gubi podłączonego urządzenia', async t => {
  const p = await phone(t);
  assert.match(p.main.textContent, /Połącz telefon z bramką/);
  assert.doesNotMatch(p.main.textContent, /Aparat/);
  assert.equal(p.calls.length, 0);
  const connect = p.button('Połącz bramkę');
  await act(() => { connect.click(); connect.click(); });
  assert.equal(p.calls.length, 1);
  const [{ url, opts }] = p.calls;
  assert.equal(url, 'https://api.example.invalid/api/tickets/gate/pair/');
  assert.equal(opts.method, 'POST');
  assert.equal(opts.credentials, 'omit');
  assert.equal(opts.redirect, 'error');
  assert.equal(opts.cache, 'no-store');
  assert.deepEqual(JSON.parse(opts.body), { event_id: 42, code });
  assert.equal(p.gate.getDeviceToken(42), token);
  assert.equal(p.gate.gateTokenWarning('https://example.invalid/#pair=' + code, null) !== null, true);
  assert.ok(p.refreshes > 0);
  assert.match(p.main.textContent, /Aparat/);
  assert.ok(!JSON.stringify(localStorage).includes(code));
  assert.ok(!p.main.textContent.includes(token));
});

test('po anulowaniu działa ręczne parowanie, po błędnym lub użytym kodzie brak połączenia', async t => {
  const p = await phone(t, { response: () => ({ ok: false, status: 400 }) });
  await act(() => p.button('Anuluj').click());
  assert.equal(p.main.querySelector('input').type, 'password');
  await p.offer('invalid');
  assert.equal(p.button('Połącz bramkę'), undefined);
  assert.equal(p.calls.length, 0);
  await p.offer(code);
  await act(() => p.button('Połącz bramkę').click());
  assert.match(p.main.textContent, /wygasł/);
  assert.equal(p.calls.length, 1);
  assert.equal(p.gate.getDeviceToken(42), null);
});

test('brak miejsca, skany w kolejce lub połączenie z drugiej karty blokują wymianę przed wysyłką', async t => {
  const p = await phone(t);
  localStorage.setItem('gate_queue_42', '[{"code":"pending"}]');
  assert.equal((await p.gate.pairDevice(42, code)).error, 'pending');
  assert.equal(p.gate.getQueueLength(42), 1);
  localStorage.clear();
  const storage = Object.getPrototypeOf(localStorage);
  const write = storage.setItem;
  try {
    storage.setItem = () => { throw Error('quota'); };
    assert.equal((await p.gate.pairDevice(42, code)).error, 'storage');
  } finally { storage.setItem = write; }
  p.gate.setDeviceToken(42, 'existing');
  await act(() => p.button('Połącz bramkę').click());
  assert.match(p.main.textContent, /już połączony/);
  assert.equal(p.calls.length, 0);
  assert.equal(p.gate.getDeviceToken(42), 'existing');
});

test('inna bramka podłączona w trakcie wymiany nie traci tokenu', async t => {
  const p = await phone(t, { response: () => { localStorage.setItem('gate_token_42', 'other'); return ok; } });
  await act(() => p.button('Połącz bramkę').click());
  assert.equal(p.gate.getDeviceToken(42), 'other');
  assert.equal(p.calls.length, 1);
  assert.match(p.main.textContent, /już połączony/);
});
