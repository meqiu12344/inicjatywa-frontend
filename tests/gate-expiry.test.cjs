// Telefon i rzeczywista strona skanera z kontrolowanym zegarem, bez sieci i kamery.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const crypto = require('node:crypto');
const { JSDOM } = require('jsdom');
const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true, url: 'https://example.invalid/' });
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
  return (mocks, Date) => {
    const exports = {};
    vm.runInNewContext(script, { exports, document, navigator, localStorage, window, Date,
      crypto: crypto.webcrypto, require: name => mocks[name] ?? require(name) });
    return exports;
  };
}

const loadPage = compile('src/app/bilety/skaner/[eventId]/page.tsx');
const loadPicker = compile('src/app/bilety/skaner/page.tsx');
const loadGate = compile('src/lib/gate/scanner.ts');
const start = Date.parse('2027-01-03T17:00:00Z');
const iso = when => new Date(when).toISOString();
const grace = 12 * 60 * 60_000;
const queued = { code: 'offline-ticket', client_nonce: 'nonce', scanned_at: iso(start), device_id: 7 };

async function phone(t, { pending = false, close = start + 5_000, skew = 0 } = {}) {
  localStorage.clear();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  const time = { now: start + skew };
  class Clock extends Date { static now() { return time.now; } }
  const server = { entry_closes_at: iso(close), sync_until: iso(close + grace), server_time: iso(close) };
  const manifest = { ...server, generated_at: iso(start), event_id: 42, signing_enabled: false };
  const gone = { response: { status: 410, data: { ...server, code: 'gate_expired' } } };
  const calls = [];
  const apiClient = {
    get: async () => ({ data: manifest }),
    post: async (path, body) => {
      calls.push(path);
      if (body.scans) return { data: { ...server, gate_expired: true,
        results: body.scans.map(item => ({ ...item, result: 'admit' })) } };
      return { data: { result: 'document_required', ticket: {
        type: 'Ulgowy', required_document: 'Legitymacja', tid: '123',
      } } };
    },
  };
  let scan;
  const mocks = {
    react: { ...React, use: params => params },
    'react-hot-toast': { success() {}, error() {} },
    ...require('./scanner-hooks.cjs')(window),
    '@/components/QRScanner': props => { scan = props.onScan; return React.createElement('span', null, 'Aparat'); },
    'next/link': props => React.createElement('a', props),
    '@/lib/auth/store': { useHydration: () => true, useAuthStore: () => true },
    '@/lib/gate/pairing': { takeGatePairing: () => null },
    '@/lib/api/client': { apiClient },
    '@/lib/gate/entryWindow': { entryWindowLabel: () => '' },
    '@/lib/utils/polish': {},
  };
  const open = () => loadGate(mocks, Clock);
  const gate = open();
  gate.setDeviceToken(42, 'fixture');
  await gate.fetchManifest(42, 'fixture');
  if (pending) localStorage.setItem('gate_queue_42', JSON.stringify([queued]));
  const main = document.querySelector('main');
  const mount = async (load = loadPage) => {
    const Page = load({ ...mocks, '@/lib/gate/scanner': gate }, Clock).default;
    const root = createRoot(main);
    t.after(() => act(() => root.unmount()));
    await act(() => root.render(React.createElement(Page, { params: { eventId: '42' } })));
  };
  const online = () => Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  return { gate, time, open, close, apiClient, gone, calls, online, mount, main, scan: () => scan('ticket') };
}

test('zamknięcie według czasu serwera działa offline bez listy i bez kliknięcia', async t => {
  const p = await phone(t, { skew: -600_000 });
  const callbacks = [];
  const original = window.setTimeout;
  window.setTimeout = (callback, delay) => { if (delay === 5000) callbacks.push(callback); return 1; };
  t.after(() => { window.setTimeout = original; });
  await p.mount();
  assert.match(p.main.textContent, /Aparat/);
  assert.ok(callbacks.length);
  p.time.now += 5000;
  await act(() => callbacks.at(-1)());
  assert.match(p.main.textContent, /Dostęp do bramki wygasł/);
  assert.doesNotMatch(p.main.textContent, /Aparat/);
  assert.equal(p.gate.getDeviceToken(42), null);
  await act(() => p.scan());
  assert.deepEqual(p.calls, []);
  p.time.now -= 6000;
  assert.ok(p.open().checkGateAccess(42).expired);
});

test('po uśpieniu telefonu nie można zatwierdzić dokumentu ani przejść do skanera właściciela', async t => {
  const p = await phone(t);
  p.online();
  await p.mount();
  await act(() => p.scan());
  assert.match(p.main.textContent, /Potwierdź i wpuść/);
  p.time.now = p.close;
  await act(() => window.dispatchEvent(new window.Event('pageshow')));
  assert.match(p.main.textContent, /Dostęp do bramki wygasł/);
  assert.doesNotMatch(p.main.textContent, /Potwierdź i wpuść|Aparat/);
  await act(() => p.scan());
  assert.deepEqual(p.calls, ['/tickets/gate/scan/']);
});

test('wygaśnięcie bramki blokuje odmowę przy otwartym wyborze powodu', async t => {
  const p = await phone(t);
  p.online();
  await p.mount();
  await act(() => p.scan());
  const button = name => [...p.main.querySelectorAll('button')].find(el => el.textContent.includes(name));
  await act(() => button('Odmów wejścia').click());
  await act(() => p.main.querySelector('[value=invalid_document]').click());
  p.time.now = p.close;
  await act(() => button('Zapisz odmowę').click());
  assert.match(p.main.textContent, /Dostęp do bramki wygasł/);
  assert.doesNotMatch(p.main.textContent, /Powód odmowy|Zapisano odmowę/);
  assert.deepEqual(p.calls, ['/tickets/gate/scan/']);
});

test('po 30 minutach lista może wygasnąć wcześniej niż sam dostęp do bramki', async t => {
  const p = await phone(t, { close: start + 3600000 });
  p.time.now += 1800000;
  assert.equal(p.open().checkGateAccess(42).nextCheck, 1800000);
  assert.equal(p.gate.getDeviceToken(42), 'fixture');
});

test('wybór wydarzenia po wygaśnięciu prowadzi do kolejki, a po 12h do przekazania', async t => {
  const p = await phone(t, { pending: true });
  localStorage.setItem('gate_queue_55', '[]');
  await p.mount(loadPicker);
  const links = () => p.main.querySelectorAll('a');
  assert.equal(links().length, 1);
  assert.equal(links()[0].getAttribute('href'), '/bilety/skaner/42');
  assert.match(links()[0].textContent, /Otwórz skaner/);
  p.time.now = p.close;
  await act(() => window.dispatchEvent(new window.Event('pageshow')));
  assert.match(links()[0].textContent, /Wyślij wcześniejsze skany/);
  p.time.now += grace;
  await act(() => document.dispatchEvent(new window.Event('visibilitychange')));
  assert.equal(p.gate.getDeviceToken(42), null);
  assert.match(links()[0].textContent, /Przekaż skany do sprawdzenia/);
  assert.equal(p.gate.getQueueLength(42), 1);
  localStorage.setItem('gate_queue_42', '[]');
  await act(() => window.dispatchEvent(new window.Event('storage')));
  assert.equal(links().length, 0);
});

test('wybór wydarzenia odłącza przeterminowaną bramkę bez niewysłanych skanów', async t => {
  const p = await phone(t);
  p.time.now = p.close;
  await p.mount(loadPicker);
  assert.equal(p.gate.getDeviceToken(42), null);
  assert.equal(p.main.querySelector('a'), null);
  assert.match(p.main.textContent, /Numer wydarzenia/);
});

test('powrót sieci po końcu wydarzenia wysyła tylko kolejkę i odłącza telefon', async t => {
  const p = await phone(t, { pending: true });
  p.time.now = p.close;
  localStorage.setItem('gate_manifest_42', '{}');
  await p.mount();
  assert.match(p.main.textContent, /Niewysłane skany \(1\)/);
  assert.equal(localStorage.getItem('gate_manifest_42'), null);
  assert.equal(p.gate.getDeviceToken(42), 'fixture');
  assert.equal((await p.gate.scan(42, 'other', { online: true })).admit, false);
  p.online();
  await act(() => window.dispatchEvent(new window.Event('online')));
  assert.deepEqual(p.calls, ['/tickets/gate/reconcile/']);
  assert.equal(p.gate.getDeviceToken(42), null);
  assert.equal(p.gate.getQueueLength(42), 0);
  assert.match(p.main.textContent, /Telefon został odłączony/);
});

test('po 12 godzinach token znika, a niepotwierdzone skany czekają na organizatora', async t => {
  const p = await phone(t, { pending: true });
  p.time.now = p.close + grace;
  await p.mount();
  assert.match(p.main.textContent, /Przekaż do sprawdzenia/);
  assert.equal(p.gate.getDeviceToken(42), null);
  assert.equal(p.gate.getQueueLength(42), 1);
  assert.equal((await p.gate.handoff(42)).synced, 1);
  assert.deepEqual(p.calls, ['/tickets/organizer/event/42/scan-reviews/']);
});

test('serwer może zamknąć dostęp wcześniej podczas skanu lub pobierania listy', async t => {
  for (const stage of ['get', 'post']) {
    const p = await phone(t);
    p.apiClient[stage] = async () => { throw p.gone; };
    if (stage === 'get') await assert.rejects(p.gate.fetchManifest(42, 'fixture'));
    else assert.equal((await p.gate.scan(42, 'ticket', { online: true })).admit, false);
    assert.ok(p.gate.checkGateAccess(42).expired);
    assert.equal(p.gate.getDeviceToken(42), null);
  }
});

test('odpowiedź 410 na synchronizację nie usuwa skanów, także przy błędnym zegarze telefonu', async t => {
  const p = await phone(t, { pending: true });
  p.apiClient.post = async () => { throw p.gone; };
  await p.gate.reconcile(42);
  assert.equal(p.gate.getQueueLength(42), 1);
  assert.equal(p.gate.getDeviceToken(42), null);
});

test('po 410 sama odmowa pozostaje w wyborze wydarzenia i trafia do organizatora bez tokenu', async t => {
  const p = await phone(t);
  const refusal = { ...queued, mode: 'offline', event_id: 42, reason: 'missing_document' };
  const saved = JSON.stringify([refusal]);
  localStorage.setItem('gate_refusals_42', saved);
  p.apiClient.post = async () => { throw p.gone; };
  await p.gate.reconcile(42);
  assert.equal(p.gate.getDeviceToken(42), null);
  assert.equal(localStorage.getItem('gate_refusals_42'), saved);
  assert.equal(localStorage.getItem('gate_queue_42'), null);
  await p.mount(loadPicker);
  assert.match(p.main.textContent, /Przekaż skany do sprawdzenia/);
  assert.equal(p.main.querySelector('a').getAttribute('href'), '/bilety/skaner/42');
  const reopened = p.open();
  p.apiClient.post = async (path, body, config) => {
    assert.equal(path, '/tickets/organizer/event/42/gates/refuse/');
    assert.equal(config.headers, undefined);
    assert.equal(body.client_nonce, refusal.client_nonce);
    return { data: { recorded: true, conflict: true, result: body.reason, client_nonce: body.client_nonce } };
  };
  assert.equal((await reopened.handoff(42)).refusalConflicts, 1);
  await act(() => window.dispatchEvent(new window.Event('storage')));
  assert.equal(p.main.querySelectorAll('a').length, 0);
  assert.equal(reopened.getQueueLength(42), 0);
});

test('końcowe potwierdzenie serwera zamyka bramkę nawet przed odświeżeniem listy', async t => {
  const p = await phone(t, { pending: true });
  assert.equal((await p.gate.reconcile(42)).synced, 1);
  assert.equal(p.gate.getDeviceToken(42), null);
  assert.ok(p.open().checkGateAccess(42).expired);
});

test('spóźniona odmowa starej bramki nie rozłącza innego urządzenia', async t => {
  const p = await phone(t);
  p.apiClient.post = async () => { p.gate.setDeviceToken(42, 'new'); throw p.gone; };
  assert.equal((await p.gate.scan(42, 'ticket', { online: true })).admit, false);
  assert.equal(p.gate.getDeviceToken(42), 'new');
  assert.equal(p.gate.checkGateAccess(42).expired, false);
});

test('niepełne potwierdzenia po zamknięciu zachowują token do rozliczenia ostatniego skanu', async t => {
  const p = await phone(t);
  const queue = Array.from({ length: 51 }, (_, n) => ({ ...queued, client_nonce: 'nonce' + n, code: 'ticket' + n }));
  localStorage.setItem('gate_queue_42', JSON.stringify(queue));
  p.time.now = p.close + 100;
  const send = p.apiClient.post;
  p.apiClient.post = async (path, body) => body.scans.length === 1 ? { data: { results: [] } } : send(path, body);
  assert.equal((await p.gate.reconcile(42)).synced, 50);
  assert.equal(p.gate.getQueueLength(42), 1);
  assert.equal(p.gate.getDeviceToken(42), 'fixture');
  p.apiClient.post = send;
  assert.equal((await p.gate.reconcile(42)).synced, 1);
  assert.equal(p.gate.getDeviceToken(42), null);
});
