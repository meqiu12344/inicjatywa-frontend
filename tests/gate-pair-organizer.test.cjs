const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');
const React = require('react');

const origin = 'https://test.inicjatywakatolicka.pl';
const code = 'short-lived-pairing:example:signature';
const manual = 'private-test-manual-only';
const addPhone = 'Dodaj telefon obsługi';
const findButton = label => [...document.querySelectorAll('button')].find(el =>
  el.getAttribute('aria-label') === label || el.textContent.trim().startsWith(label));
const device = { id: 8, name: 'Wejście B', is_active: true, last_seen_at: null };
const folder = path.join(__dirname, '../src/app/bilety/organizator/zarzadzaj/[eventId]/bramki');
const compile = file => ts.transpileModule(fs.readFileSync(path.join(folder, file), 'utf8'), {
  fileName: file, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;
const page = compile('page.tsx');
const panel = compile('GatePairing.tsx');

async function setup(t) {
  const { window } = new JSDOM('<div id="root"></div>', { url: origin });
  const { document } = window;
  Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = require('react-dom/client');
  const root = createRoot(document.querySelector('#root'));
  t.after(() => { React.act(() => root.unmount()); window.close(); });
  let now = Date.now(), tick;
  window.setInterval = fn => { tick = fn; return 1; };
  window.clearInterval = () => { tick = undefined; };
  const state = {
    user: 5, devices: [], images: [], requests: [], reads: [],
    live: { title: 'Koncert kolęd', updated_at: new Date(now).toISOString(), entries: 7, unused: 3, tickets: 500, pending: 0 },
    invite: () => ({ device_id: device.id, expires_in: 180, code }),
  };
  const mocks = {
    react: { ...React, use: params => params },
    'next/link': { default: props => React.createElement('a', props) },
    'next/navigation': { useRouter: () => ({ push() {} }) },
    '@/stores/authStore': { useHydration: () => true, useAuthStore: () => ({ isAuthenticated: !!state.user, user: { id: state.user } }) },
    '@/lib/gate/entryWindow': { entryWindowLabel: () => '' },
    './GateReviews': { GateReviews: () => null },
    '@tanstack/react-query': {
      useQueryClient: () => ({ invalidateQueries() {} }),
      useMutation: () => ({}),
      useQuery(opts) {
        state.query = opts;
        state.interval = opts.refetchInterval();
        const data = {
          ...state.schedule, devices: state.devices, recent_scans: [], recent_conflicts: [],
          live: { event_id: Number(opts.queryKey[1]), ...state.live },
        };
        return {
          dataUpdatedAt: state.receivedAt, data,
          isError: !!state.error, error: state.error, isPaused: !!state.paused, refetch() {},
        };
      },
    },
    '@/lib/api/client': { apiClient: {
      async get(url, options) {
        state.reads.push([url, options]);
        return { data: { live: { event_id: 123, ...state.live } } };
      },
      async post(url, data, config) {
        state.requests.push([url, JSON.stringify(data)]);
        if (url.endsWith('pairing/')) return { data: await state.invite(config.signal) };
        if (state.waitForCreation) await state.waitForCreation;
        return { data: { ...device, name: data.name, token: manual } };
      },
    } },
    qrcode: { default: { async toCanvas(canvas, url) {
      canvas.style.width = '512px';
      state.images.push(url);
    } } },
  };
  function load(script) {
    const exports = {};
    vm.runInNewContext(script, {
      exports, window, document, AbortController, Date: class extends Date { static now() { return now; } },
      require: name => mocks[name] ?? require(name),
    });
    return exports;
  }
  mocks['@/lib/gate/useGateExpiry'] = load(compile(path.relative(folder, path.resolve('src/lib/gate/useGateExpiry.ts'))));
  mocks['./GatePairing'] = load(panel);
  const Page = load(page).default;
  state.render = (eventId = '123') => React.act(async () => root.render(React.createElement(Page, { params: { eventId } })));
  state.advance = ms => React.act(async () => { now += ms; tick?.(); });
  state.text = () => document.body.textContent;
  state.click = label => React.act(async () => {
    const button = findButton(label);
    assert.ok(button, label);
    button.click();
  });
  await state.render();
  return state;
}

test('panel pokazuje potwierdzone wejścia i wyłącznie sparowane telefony z dostępem', async t => {
  const s = await setup(t);
  const paired = { ...device, last_seen_at: '2026-02-01T11:00:00Z' };
  s.devices = [paired, { ...device, id: 9 }, { ...paired, id: 10, is_active: false }, { ...paired, id: 11, expired: true }];
  await s.render();
  await s.query.queryFn({ signal: new AbortController().signal });
  assert.equal(s.reads.length, 1);
  const [url, options] = s.reads[0];
  const endpoint = new URL(url, origin);
  assert.equal(endpoint.pathname, '/tickets/organizer/event/123/gates/');
  assert.equal(String(endpoint.searchParams.get('live') ?? options?.params?.live), '1');
  assert.equal(s.query.gcTime, 0);
  assert.equal(s.interval, 10000);
  assert.match(s.text(), /Koncert kolęd/);
  assert.ok(document.querySelector('a[href="/bilety/skaner/123"]'));
  assert.ok(document.querySelector('a[href="/bilety/organizator/zarzadzaj/123/bramki/wejscia"]'));
  const progress = document.querySelector('[role="progressbar"]');
  assert.equal(progress.getAttribute('aria-valuenow'), '7');
  assert.equal(progress.getAttribute('aria-valuemax'), '10');
  assert.equal(document.querySelector('[data-testid="paired-count"]').textContent, '1');
  s.live.entries = 8;
  s.live.unused = 2;
  await s.render();
  assert.equal(document.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'), '8');
});

test('jedno kliknięcie bez wpisywania nazwy pokazuje jeden kod również przy podwójnym dotknięciu', async t => {
  const s = await setup(t);
  let finish;
  s.waitForCreation = new Promise(resolve => { finish = resolve; });
  await React.act(async () => {
    const button = findButton(addPhone);
    button.click();
    button.click();
  });
  assert.deepEqual(s.requests, [['/tickets/organizer/event/123/gates/', '{"name":"Telefon 1"}']]);
  await React.act(async () => finish());
  assert.equal(s.images.length, 1);
  assert.ok(document.querySelector('canvas'));
  assert.ok(!findButton(addPhone) || findButton(addPhone).disabled);
  assert.equal(s.requests.length, 2);
  await s.click('Ukryj kod');
  assert.equal(document.querySelector('canvas'), null);
  assert.equal(findButton('Aktualizujemy listę').disabled, true);
  s.devices = [{ ...device, name: 'Telefon 1' }];
  await s.render();
  assert.equal(findButton(addPhone).disabled, false);
});

test('nazwy zachowują numerację także po wyłączeniu telefonu, a ponowienie dotyczy tej samej bramki', async t => {
  const s = await setup(t);
  s.devices = [
    { ...device, id: 1, name: 'Telefon 2' }, { ...device, id: 2, name: 'Telefon 10', is_active: false },
    { ...device, id: 3, name: 'Wejście 15' },
  ];
  await s.render();
  const invite = s.invite;
  s.invite = () => { throw new Error('offline'); };
  await s.click(addPhone);
  s.invite = invite;
  await s.click('Spróbuj ponownie');
  assert.deepEqual(s.requests, [
    ['/tickets/organizer/event/123/gates/', '{"name":"Telefon 11"}'],
    ['/tickets/organizer/event/123/gates/pairing/', '{"device_id":8}'],
    ['/tickets/organizer/event/123/gates/pairing/', '{"device_id":8}'],
  ]);
  assert.equal(s.images.length, 1);
});

test('odmowa dostępu lub inny identyfikator wydarzenia ukrywa panel, kod QR i dane bramki', async t => {
  const s = await setup(t);
  s.devices = [device];
  await s.render();
  await s.click('Połącz telefon');
  assert.ok(document.querySelector('canvas'));
  function assertHidden() {
    assert.doesNotMatch(s.text(), /Koncert kolęd|Wejście B/);
    assert.equal(document.querySelector('canvas, [role="progressbar"], a[href*="skaner"]'), null);
    assert.ok(!findButton(addPhone));
  }
  s.error = { response: { status: 403 } };
  await s.render();
  assertHidden();
  s.error = undefined;
  s.live.event_id = 124;
  await s.render();
  assertHidden();
});

test('przerwa w połączeniu blokuje parowanie i ukrywa wcześniejszy kod także po powrocie sieci', async t => {
  const s = await setup(t);
  s.devices = [device];
  await s.render();
  await s.click('Połącz telefon');
  assert.ok(document.querySelector('canvas'));
  s.paused = true;
  await s.render();
  assert.match(s.text(), /Dane mogą być nieaktualne/);
  assert.equal(document.querySelector('canvas'), null);
  assert.ok(!findButton(addPhone) && !findButton('Połącz telefon'));
  s.paused = false;
  await s.render();
  assert.ok(findButton(addPhone));
  assert.equal(document.querySelector('canvas'), null);
  assert.equal(s.requests.length, 1);
});

test('własna nazwa jest opcjonalna, a token nie trafia do QR, DOM ani pamięci przeglądarki', async t => {
  const s = await setup(t);
  await React.act(async () => {
    const input = document.querySelector('#gate-name');
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, device.name);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await s.click(addPhone);
  assert.deepEqual(s.requests, [
    ['/tickets/organizer/event/123/gates/', '{"name":"Wejście B"}'],
    ['/tickets/organizer/event/123/gates/pairing/', '{"device_id":8}'],
  ]);
  assert.deepEqual(s.images, [origin + '/bilety/skaner/123#pair=' + encodeURIComponent(code)]);
  assert.equal(document.querySelector('canvas').style.width, '100%');
  assert.equal(window.localStorage.length + window.sessionStorage.length, 0);
  assert.ok(!document.body.innerHTML.includes(manual) && !document.body.innerHTML.includes(code));
  assert.equal(s.interval, 5000);
  await s.click('Pokaż token ręczny');
  assert.ok(s.text().includes(manual));
  s.devices = [{ ...device, last_seen_at: '2026-02-01T11:00:00Z' }];
  await s.render();
  assert.match(s.text(), /Telefon połączony/);
  assert.equal(document.querySelector('canvas'), null);
  assert.ok(!s.text().includes(manual));
  assert.equal(s.interval, 10000);
});

test('kod tylko dla nieużywanej bramki znika po trzech minutach i przy zmianie użytkownika', async t => {
  const s = await setup(t);
  s.devices = [device, { ...device, id: 9, is_active: false }, { ...device, id: 10, last_seen_at: '2026-02-01' }];
  await s.render();
  assert.equal(s.text().match(/Połącz telefon/g).length, 1);
  await s.click('Połącz telefon');
  assert.match(s.text(), /3:00/);
  assert.ok(!s.text().includes('Pokaż token ręczny'));
  await s.advance(180000);
  assert.equal(document.querySelector('canvas'), null);
  await s.click('Wygeneruj nowy kod');
  assert.equal(s.images.length, 2);
  s.user = 6;
  await s.render();
  assert.equal(document.querySelector('canvas'), null);
});

test('czas serwera zamyka parowanie i tworzenie bramek, a potem kończy synchronizację', async t => {
  const s = await setup(t);
  s.devices = [device];
  s.receivedAt = Date.now();
  s.schedule = { entry_closes_at: '2030-07-12T10:01:00Z', server_time: '2030-07-12T10:00:00Z', sync_until: '2030-07-12T22:01:00Z' };
  await s.render();
  await s.click('Połącz telefon');
  assert.ok(document.querySelector('canvas'));
  await s.advance(61000);
  await s.render();
  assert.match(s.text(), /Dostęp do bramek wygasł/);
  assert.match(s.text(), /Zablokuj synchronizację/);
  assert.ok(!findButton('Połącz telefon') && !findButton(addPhone));
  assert.equal(document.querySelector('[data-testid="paired-count"]').textContent, '0');
  assert.equal(document.querySelector('canvas, a[href*="skaner"]'), null);
  await s.advance(12 * 3600000);
  await s.render();
  assert.doesNotMatch(s.text(), /Zablokuj synchronizację/);
});

test('obcy lub spóźniony kod nie trafia do QR po zmianie wydarzenia', async t => {
  const s = await setup(t);
  s.devices = [device];
  await s.render();
  s.invite = () => ({ code, device_id: 7, expires_in: 180 });
  await s.click('Połącz telefon');
  assert.match(s.text(), /Nie udało się przygotować kodu/);
  let finish;
  s.invite = () => new Promise(resolve => { finish = resolve; });
  await s.click('Spróbuj ponownie');
  await s.render('124');
  await React.act(async () => finish({ code, device_id: 8, expires_in: 180 }));
  assert.deepEqual(s.images, []);
  assert.equal(document.querySelector('canvas'), null);
});
