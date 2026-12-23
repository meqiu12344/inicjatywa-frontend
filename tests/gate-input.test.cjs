// Prawdziwy widok React, opóźniona odpowiedź serwera i callback z ostatniej klatki.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');

const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true, url: 'https://example.invalid/' });
const { document, navigator } = window;
Object.assign(globalThis, { document, window, IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: navigator });
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
after(() => window.close());

const fileName = 'src/app/bilety/skaner/[eventId]/page.tsx';
const code = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), { fileName, compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
} }).outputText;

async function scanner(t, organizer = false, overrides = {}) {
  const calls = [];
  let camera, reply;
  const send = (method, ticket) => {
    calls.push([method, ticket]);
    return new Promise(resolve => { reply = resolve; });
  };
  const mocks = {
    react: { ...React, use: params => params },
    '@/components/QRScanner': props => { camera = props; return null; },
    'next/link': props => React.createElement('a', props),
    '@/lib/auth/store': { useHydration: () => true, useAuthStore: () => organizer },
    '@/lib/api/client': { apiClient: { post: (path, body) => send(path, body.code) } },
    '@/lib/gate/scanner': {
      getDeviceToken: () => organizer ? null : 'fixture',
      checkGateAccess: () => ({ expired: false, nextCheck: null }),
      gateTokenWarning: () => null,
      getQueueLength: () => 0, getCachedManifest: () => null, conflicts: () => ({}),
      watchGateConnection: () => () => {},
      scan: (_, ticket) => send('gate', ticket), ...overrides,
    },
    '@/lib/gate/pairing': { takeGatePairing: () => null },
    '@/lib/gate/entryWindow': {}, '@/lib/utils/polish': {},
  };
  const exports = {};
  vm.runInNewContext(code, { window, document, navigator, exports, require: name => mocks[name] ?? require(name) });
  const main = document.querySelector('main');
  const root = createRoot(main);
  t.after(() => act(() => root.unmount()));
  await act(() => root.render(React.createElement(exports.default, { params: { eventId: '42' } })));
  return {
    main, calls, get camera() { return camera; },
    manual: main.querySelector('[title="Wpisz kod ręcznie"]'),
    settings: main.querySelector('[title="Ustawienia bramki"]'),
    reply: data => act(() => reply(data)),
    next: () => act(() => [...main.querySelectorAll('button')].find(b => b.textContent.includes('Skanuj kolejny')).click()),
  };
}

test('wycofana bramka z kolejką kieruje na logowanie bez tokenu i blokuje podmianę urządzenia', async t => {
  const view = await scanner(t, false, { getDeviceToken: () => null, getQueueLength: () => 1 });
  assert.match(view.main.textContent, /Niewysłane skany \(1\)/);
  assert.equal(view.main.querySelector('input'), null);
  assert.equal(view.main.querySelector('a').getAttribute('href'), '/logowanie?redirect=%2Fbilety%2Fskaner%2F42');
  assert.equal(view.camera, undefined);
});

test('organizator wznawia przekazanie, a nowa bramka jest dostępna po ostatnim potwierdzeniu', async t => {
  let pending = 2;
  const view = await scanner(t, true, {
    getQueueLength: () => pending,
    handoff: async () => { pending--; return { synced: 1 }; },
  });
  const button = text => [...view.main.querySelectorAll('button')].find(el => el.textContent.includes(text));
  assert.equal(view.camera, undefined);
  await act(() => button('Przekaż do sprawdzenia').click());
  assert.match(view.main.textContent, /Niewysłane skany \(1\)/);
  assert.equal(view.main.querySelector('input'), null);
  await act(() => button('Przekaż do sprawdzenia').click());
  assert.match(view.main.textContent, /Skany przekazane/);
  assert.equal(view.main.querySelector('a').getAttribute('href'), '/bilety/organizator/zarzadzaj/42/bramki#sprawdzenie');
  await act(() => button('Ustaw nową bramkę').click());
  assert.equal(view.main.querySelector('input').type, 'password');
  assert.equal(view.camera.paused, true);
});

test('panel wymaga decyzji organizatora, pokazuje ograniczenie i historię potwierdzeń', async t => {
  const fileName = 'src/app/bilety/organizator/zarzadzaj/[eventId]/bramki/GateReviews.tsx';
  const module = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), { fileName, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const main = document.querySelector('main');
  const root = createRoot(main);
  const calls = [];
  const row = { gate: 'A', id: 8, scanned_at: '2027-01-03T17:00:00Z', received_at: '2027-01-03T17:00:45Z',
    ticket: '…TEST', reason: 'clock', decision: 'pending', can_confirm: true };
  const data = {
    pending_count: 2, history_count: 1,
    pending: [row, { ...row, id: 9, can_confirm: false, blocked_reason: 'Nieprawidłowa godzina' }],
    history: [{ ...row, id: 10, decision: 'rejected', decided_by: 'Organizator', decided_at: row.received_at }],
  };
  const mocks = {
    '@/lib/gate/scanner': { reviewPath: id => '/event/' + id },
    '@/lib/api/client': { apiClient: { post: async (path, body) => {
      calls.push([path, body.review_id, body.decision]);
      return { data: { id: body.review_id, decision: body.decision } };
    } } },
    '@tanstack/react-query': {
      useQueryClient: () => ({}), useQuery: () => ({ data }),
      useMutation: options => ({ mutate: options.mutationFn, reset() {} }),
    },
  };
  const exports = {};
  vm.runInNewContext(module, { window, exports, require: name => mocks[name] ?? require(name) });
  const original = window.confirm;
  t.after(() => { window.confirm = original; return act(() => root.unmount()); });
  await act(() => root.render(React.createElement(exports.GateReviews, { eventId: 42, userId: 5 })));
  const buttons = text => [...main.querySelectorAll('button')].filter(el => el.textContent.includes(text));
  assert.equal(buttons('Potwierdź wejście').length, 1);
  assert.match(main.textContent, /Nieprawidłowa godzina/);
  window.confirm = () => false;
  await act(() => buttons('Potwierdź wejście')[0].click());
  assert.deepEqual(calls, []);
  window.confirm = () => true;
  await act(() => buttons('Potwierdź wejście')[0].click());
  await act(() => buttons('Odrzuć skan')[1].click());
  assert.deepEqual(calls, [['/event/42', 8, 'confirmed'], ['/event/42', 9, 'rejected']]);
  await act(() => buttons('Historia decyzji')[0].click());
  assert.match(main.textContent, /Odrzucono skan/);
  assert.match(main.textContent, /Organizator/);
  assert.equal(buttons('Potwierdź wejście').length, 0);
});

test('bramka akceptuje tylko kod ręczny pomimo klatki z kamery, podwójnego Enter i kliknięcia', async t => {
  const view = await scanner(t);
  const oldFrame = view.camera.onScan;
  await act(() => { view.manual.click(); oldFrame('QR-1'); });
  assert.equal(view.camera.paused, true);
  assert.deepEqual(view.calls, []);
  const input = view.main.querySelector('input');
  await act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, '  ABC  ');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const check = input.nextElementSibling;
  await act(() => {
    oldFrame('QR-2');
    input.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
    input.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
    check.click();
    oldFrame('QR-3');
  });
  assert.deepEqual(view.calls, [['gate', 'ABC']]);
  assert.equal(view.manual.disabled, true);
  assert.equal(view.settings.disabled, true);
  await view.reply({ admit: true, ticket: { code: 'ABC' } });
  assert.match(view.main.textContent, /SUKCES/);
  await act(() => { view.manual.click(); oldFrame('QR-4'); });
  assert.deepEqual(view.calls, [['gate', 'ABC']]);
  await view.next();
  assert.equal(view.camera.paused, false);
  await act(() => { view.camera.onScan('QR-5'); view.camera.onScan('QR-6'); });
  assert.deepEqual(view.calls, [['gate', 'ABC'], ['gate', 'QR-5']]);
  await view.reply({ admit: false, message: 'Bilet wykorzystany' });
  assert.match(view.main.textContent, /Bilet wykorzystany/);
  assert.equal(view.manual.disabled, true);
  await view.next();
  assert.equal(view.camera.paused, false);
});

test('organizator wstrzymuje aparat w ustawieniach i blokuje skan przez całą weryfikację i zapis', async t => {
  const view = await scanner(t, true);
  await act(() => { view.settings.click(); view.camera.onScan('QR-0'); });
  assert.equal(view.camera.paused, true);
  assert.deepEqual(view.calls, []);
  await act(() => view.settings.click());
  await act(() => { view.camera.onScan('QR-1'); view.manual.click(); view.camera.onScan('QR-2'); });
  assert.deepEqual(view.calls, [['/tickets/verify/', 'QR-1']]);
  assert.equal(view.main.querySelector('input'), null);
  await view.reply({ data: { ticket_code: 'XYZ' } });
  await act(() => { view.manual.click(); view.camera.onScan('QR-3'); });
  await view.reply({ data: { success: true } });
  assert.match(view.main.textContent, /SUKCES/);
  assert.deepEqual(view.calls, [['/tickets/verify/', 'QR-1'], ['/tickets/mark-used/', 'XYZ']]);
});
