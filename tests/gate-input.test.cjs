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
  const timeouts = [];
  let camera, reply, reject;
  const send = (method, ticket) => {
    calls.push([method, ticket]);
    return new Promise((resolve, fail) => { reply = resolve; reject = fail; });
  };
  const mocks = {
    react: { ...React, use: params => params },
    ...require('./scanner-hooks.cjs')(window),
    '@/components/QRScanner': props => { camera = props; return null; },
    'next/link': props => React.createElement('a', props),
    '@/lib/auth/store': { useHydration: () => true, useAuthStore: () => organizer },
    '@/lib/api/client': { apiClient: { post: (path, body, config) => {
      timeouts.push(config?.timeout);
      return send(path, body.code);
    } } },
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
  vm.runInNewContext(code, { window, document, navigator, crypto: require('node:crypto').webcrypto,
    exports, require: name => mocks[name] ?? require(name) });
  const main = document.querySelector('main');
  const root = createRoot(main);
  t.after(() => act(() => root.unmount()));
  await act(() => root.render(React.createElement(exports.default, { params: { eventId: '42' } })));
  return {
    main, calls, timeouts, get camera() { return camera; },
    manual: main.querySelector('[title="Wpisz kod ręcznie"]'),
    settings: main.querySelector('[title="Ustawienia bramki"]'),
    reply: data => act(() => reply(data)),
    disconnect: code => act(() => reject({ code })),
    fail: (status, message) => act(() => reject({ response: { status, data: { message } } })),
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

test('organizator widzi liczbę odmów wymagających sprawdzenia i przechodzi do ich historii', async t => {
  let pending = 1;
  const view = await scanner(t, true, {
    getQueueLength: () => pending,
    handoff: async () => { pending--; return { synced: 1, refusalConflicts: 1 }; },
  });
  const button = [...view.main.querySelectorAll('button')].find(el => el.textContent.includes('Przekaż do sprawdzenia'));
  await act(() => button.click());
  assert.match(view.main.textContent, /Odmowy wymagające uwagi \(1\).*Sprawdzenie skanów offline/);
  assert.ok(view.main.querySelector('a[href="/bilety/organizator/zarzadzaj/42/bramki/odmowy"]'));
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

for (const organizer of [false, true]) {
  for (const manual of [false, true]) {
    test((organizer ? 'organizator' : 'bramka') + (manual ? ' ręcznie' : ' QR') + ' pokazuje przyczynę zwrotu', async t => {
      const view = await scanner(t, organizer);
      if (organizer) assert.match(view.main.textContent, /Skaner organizatora/);
      const message = 'Bilet został zwrócony';
      if (manual) {
        await act(() => view.manual.click());
        const input = view.main.querySelector('input');
        await act(() => {
          Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'MANUAL');
          input.dispatchEvent(new window.Event('input', { bubbles: true }));
        });
        await act(() => input.nextElementSibling.click());
      } else {
        await act(() => { view.camera.onScan('QR-1'); });
      }
      if (organizer) await view.fail(400, message);
      else await view.reply({ result: 'invalid', admit: false, message });
      assert.match(view.main.querySelector('[role="alert"]').textContent, /Bilet został zwrócony/);
      assert.doesNotMatch(view.main.textContent, /nie zostało opłacone|SUKCES|Bilet został już wykorzystany/);
      assert.equal(view.calls.length, 1);
    });
  }
}

test('zwrot między sprawdzeniem i zapisem wejścia zachowuje powód odmowy z serwera', async t => {
  const view = await scanner(t, true);
  await act(() => { view.camera.onScan('QR-1'); });
  await view.reply({ data: { valid: true, success: true, ticket_code: 'XYZ' } });
  await view.fail(409, 'Bilet został zwrócony');
  assert.match(view.main.textContent, /Bilet został zwrócony/);
  assert.doesNotMatch(view.main.textContent, /QR-1|Bilet został już wykorzystany|SUKCES/);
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
  await view.reply({ admit: true, result: 'admit', ticket: { code: 'ABC' } });
  assert.doesNotMatch(view.main.textContent, /Zatrzymaj wynik/);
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

function automaticTimers(t) {
  const timers = new Map();
  const schedule = window.setTimeout, cancel = window.clearTimeout;
  let next = -1;
  window.setTimeout = (fn, delay, ...args) => {
    if (delay !== 2000) return schedule.call(window, fn, delay, ...args);
    timers.set(next, fn);
    return next--;
  };
  window.clearTimeout = id => {
    if (!timers.delete(id)) cancel.call(window, id);
  };
  t.after(() => {
    window.setTimeout = schedule;
    window.clearTimeout = cancel;
    window.localStorage.clear();
  });
  return { timers, advance: () => act(() => {
    for (const [id, fn] of [...timers]) {
      timers.delete(id);
      fn();
    }
  }) };
}

for (const stage of ['verify', 'mark']) {
  for (const problem of ['network', 'timeout', 408, 503, 'empty']) {
    test(`organizator · ${stage} · ${problem} nie przesądza o ważności biletu i nie ponawia skanu`, async t => {
      const view = await scanner(t, true);
      const { timers, advance } = automaticTimers(t);
      const expected = [['/tickets/verify/', 'QR-TEST']];
      await act(() => { view.camera.onScan('QR-TEST'); });
      if (stage === 'mark') {
        expected.push(['/tickets/mark-used/', 'NORMALNY']);
        await view.reply({ data: { valid: true, ticket_code: 'NORMALNY' } });
      }
      if (problem === 'empty') await view.reply({ data: {} });
      else if (typeof problem === 'number') await view.fail(problem, 'Niepoprawny bilet');
      else await view.disconnect(problem === 'timeout' ? 'ECONNABORTED' : 'ERR_NETWORK');

      const alert = view.main.querySelector('[role=alert]').textContent;
      const link = view.main.querySelector('a[href="/bilety/organizator/zarzadzaj/42/bramki/wejscia"]');
      assert.doesNotMatch(view.main.textContent, /Niepoprawny bilet|SUKCES|QR-TEST|NORMALNY|Bilet oznaczony/);
      if (stage === 'verify') {
        assert.match(alert, /Nie udało się sprawdzić biletu.*połączenie/);
        assert.equal(link, null);
      } else {
        assert.match(alert, /Wejście mogło zostać zapisane.*Nie wpuszczaj ponownie.*ostatnich wejść/);
        assert.equal(link.textContent.trim(), 'Sprawdź ostatnie wejścia');
      }
      assert.equal(timers.size, 0);
      await advance();
      await act(() => { view.camera.onScan('kolejna-klatka'); });
      assert.equal(view.camera.paused, true);
      assert.deepEqual(view.calls, expected);
      assert.deepEqual(view.timeouts, expected.map(() => 15000));
    });
  }
}

test('organizator ręcznie · utrata odpowiedzi po kontroli dokumentu zatrzymuje skaner bez powtórki', async t => {
  const view = await scanner(t, true);
  const { timers, advance } = automaticTimers(t);
  await act(() => view.manual.click());
  const input = view.main.querySelector('input');
  assert.match(view.main.querySelector('#' + input.getAttribute('aria-describedby')).textContent, /zapisze wejście.*dokument/);
  const submit = input.nextElementSibling;
  assert.equal(submit.textContent.trim(), 'Zarejestruj wejście');
  await act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'TEST');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await act(() => submit.click());
  const ticket = { data: { ticket_code: 'ULGOWY', ticket_type: 'Studencki', required_document: 'Legitymacja' } };
  await view.reply(ticket);
  assert.match(view.main.querySelector('[role=alertdialog]').textContent, /Legitymacja/);
  assert.deepEqual(view.calls, [['/tickets/verify/', 'TEST']]);
  const confirm = [...view.main.querySelectorAll('button')].find(btn => btn.textContent.includes('Potwierdź i wpuść'));
  await act(() => confirm.click());
  await view.reply(ticket);
  await view.disconnect('ERR_NETWORK');
  await advance();
  assert.equal(timers.size, 0);
  assert.equal(view.camera.paused, true);
  assert.equal(view.main.querySelector('[role=alertdialog]'), null);
  assert.match(view.main.querySelector('[role=alert]').textContent, /Niepewny zapis wejścia/);
  assert.deepEqual(view.calls, [
    ['/tickets/verify/', 'TEST'], ['/tickets/verify/', 'TEST'], ['/tickets/mark-used/', 'ULGOWY'],
  ]);
  await view.next();
  assert.equal(view.camera.paused, false);
  assert.equal(view.calls.length, 3);
});

test('organizator · prawidłowy skan automatyczny wznawia aparat dopiero po potwierdzonym zapisie', async t => {
  const view = await scanner(t, true);
  const { timers, advance } = automaticTimers(t);
  await act(() => { view.camera.onScan('QR'); });
  await view.reply({ data: { ticket_code: 'Zwykły' } });
  assert.equal(timers.size, 0);
  assert.equal(view.camera.paused, true);
  await view.reply({ data: { success: true } });
  assert.match(view.main.textContent, /SUKCES/);
  assert.equal(timers.size, 1);
  await advance();
  assert.equal(view.camera.paused, false);
  assert.equal(view.calls.length, 2);
});

test('tylko zatwierdzone wejście wznawia odczyt QR, błąd nadal wymaga kliknięcia', async t => {
  const view = await scanner(t);
  const { timers, advance } = automaticTimers(t);
  await act(() => { view.camera.onScan('A'); });
  assert.equal(timers.size, 0);
  await view.reply({ admit: true, result: 'admit', ticket: { code: 'A' } });
  assert.equal(view.camera.paused, true);
  assert.equal(timers.size, 1);
  await advance();
  assert.equal(view.camera.paused, false);
  assert.doesNotMatch(view.main.textContent, /SUKCES/);
  await act(() => { view.camera.onScan('B'); });
  await view.reply({ admit: false, result: 'already_used', message: 'Duplikat' });
  assert.equal(timers.size, 0);
  await advance();
  assert.equal(view.camera.paused, true);
  await act(() => { view.camera.onScan('C'); });
  assert.equal(view.calls.length, 2);
  await view.next();
  assert.equal(view.camera.paused, false);
});

test('zatrzymanie wyniku anuluje licznik, tak samo jak wcześniejsze ręczne wznowienie', async t => {
  const view = await scanner(t);
  const { timers, advance } = automaticTimers(t);
  const success = { admit: true, result: 'admit', offline: true, message: 'Zapisano' };
  await act(() => { view.camera.onScan('A'); });
  await view.reply(success);
  assert.equal(timers.size, 1);
  await act(() => [...view.main.querySelectorAll('button')].find(el => el.textContent === 'Zatrzymaj wynik').click());
  assert.equal(timers.size, 0);
  await advance();
  assert.equal(view.camera.paused, true);
  await view.next();
  await act(() => { view.camera.onScan('B'); });
  await view.reply(success);
  assert.equal(timers.size, 1);
  await view.next();
  assert.equal(timers.size, 0);
  await act(() => { view.camera.onScan('C'); });
  await view.reply({ ...success, time_uncertain: true });
  assert.equal(timers.size, 0);
  assert.equal(view.camera.paused, true);
});

test('kontrola dokumentu i odmowa nie wznawiają kamery, potwierdzony bilet ulgowy tak', async t => {
  const refusals = [];
  let resolveSave;
  const view = await scanner(t, false, {
    refuseEntry: (...args) => {
      refusals.push(args);
      return new Promise(resolve => { resolveSave = resolve; });
    },
  });
  const { timers, advance } = automaticTimers(t);
  const partial = { admit: false, result: 'document_required', ticket: { type: 'Ulgowy', tid: 'A', required_document: 'Legitymacja' } };
  const button = name => [...view.main.querySelectorAll('button')].find(el => el.textContent.includes(name));
  await act(() => { view.camera.onScan('A'); });
  await view.reply(partial);
  assert.equal(timers.size, 0);
  await act(() => button('Odmów wejścia').click());
  assert.equal(button('Zapisz odmowę').disabled, true);
  assert.equal(view.main.querySelector('[name=refusal]:checked'), null);
  await act(() => view.main.querySelector('[value=no_entitlement]').click());
  await act(() => button('Wróć do kontroli dokumentu').click());
  assert.equal(refusals.length, 0);
  await act(() => button('Odmów wejścia').click());
  assert.equal(button('Zapisz odmowę').disabled, true);
  await act(() => view.main.querySelector('[value=invalid_document]').click());
  const save = button('Zapisz odmowę');
  await act(() => { save.click(); save.click(); view.camera.onScan('B'); });
  assert.equal(refusals.length, 1);
  assert.equal(refusals[0][0], 42);
  assert.equal(refusals[0][1].code, 'A');
  assert.equal(refusals[0][2], 'invalid_document');
  assert.equal(button('Wróć do kontroli dokumentu').disabled, true);
  assert.ok(!button('Potwierdź i wpuść'));
  await act(() => resolveSave({ queued: false }));
  assert.match(view.main.textContent, /Nieważny dokument/);
  assert.match(view.main.textContent, /Zapisano odmowę w historii/);
  await advance();
  assert.equal(view.camera.paused, true);
  assert.equal(view.calls.length, 1);
  await view.next();
  await act(() => { view.camera.onScan('A'); });
  await view.reply(partial);
  await act(() => button('Potwierdź i wpuść').click());
  assert.equal(timers.size, 0);
  await view.reply({ admit: true, result: 'admit' });
  assert.equal(timers.size, 1);
  await advance();
  assert.equal(view.camera.paused, false);
});

test('niepewny zapis odmowy można ponowić bez zmiany decyzji i bez powielenia wpisu', async t => {
  const calls = [];
  const view = await scanner(t, false, {
    refuseEntry: async (_id, _prompt, reason, nonce) => {
      calls.push({ reason, nonce });
      if (calls.length === 1) throw new Error('test');
      return { queued: true };
    },
  });
  const button = name => [...view.main.querySelectorAll('button')].find(el => el.textContent.includes(name));
  await act(() => { view.camera.onScan('A'); });
  await view.reply({ admit: false, result: 'document_required', ticket: {
    type: 'Ulgowy', tid: 'A', required_document: 'Legitymacja',
  } });
  await act(() => button('Odmów wejścia').click());
  await act(() => view.main.querySelector('[value=no_entitlement]').click());
  await act(() => button('Zapisz odmowę').click());
  assert.ok(view.main.querySelector('[role=alert]'));
  assert.ok(view.main.querySelector('[name=refusal]').matches(':disabled'));
  assert.equal(view.camera.paused, true);
  assert.doesNotMatch(view.main.textContent, /Zapisano odmowę|Potwierdź i wpuść|SUKCES/);
  await act(() => button('Ponów zapis odmowy').click());
  assert.deepEqual(calls[0], calls[1]);
  assert.ok(calls[0].nonce);
  assert.equal(calls[0].reason, 'no_entitlement');
  assert.match(view.main.textContent, /Odmowa zapisana na telefonie/);
  assert.equal(view.calls.length, 1);
});

test('wyłączenie automatycznego powrotu pozostawia wynik do decyzji obsługi', async t => {
  const view = await scanner(t);
  const { timers } = automaticTimers(t);
  await act(() => view.settings.click());
  const auto = view.main.querySelector('[aria-label="Automatyczny powrót"]');
  assert.equal(auto.getAttribute('aria-checked'), 'true');
  await act(() => auto.click());
  assert.equal(window.localStorage.getItem('ik.scanner.autoNext'), 'off');
  await act(() => view.settings.click());
  await act(() => { view.camera.onScan('A'); });
  await view.reply({ admit: true, result: 'admit' });
  assert.equal(timers.size, 0);
  assert.equal(view.camera.paused, true);
  await view.next();
  assert.equal(view.camera.paused, false);
});

test('organizator wznawia odczyt dopiero po zapisie i po powrocie do karty', async t => {
  const view = await scanner(t, true);
  const { timers, advance } = automaticTimers(t);
  t.after(() => { delete document.hidden; });
  await act(() => { view.camera.onScan('A'); });
  await view.reply({ data: { ticket_code: 'A' } });
  assert.equal(timers.size, 0);
  await view.reply({ data: { success: true } });
  assert.equal(timers.size, 1);
  const hidden = value => act(() => {
    Object.defineProperty(document, 'hidden', { value, configurable: true });
    document.dispatchEvent(new window.Event('visibilitychange'));
  });
  await hidden(true);
  assert.equal(timers.size, 0);
  await advance();
  assert.equal(view.camera.paused, true);
  await hidden(false);
  assert.equal(timers.size, 1);
  await advance();
  assert.equal(view.camera.paused, false);
});
