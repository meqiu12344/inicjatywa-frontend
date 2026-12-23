const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');
const React = require('react');

const file = path.join(__dirname, '../src/app/bilety/organizator/zarzadzaj/[eventId]/bramki/wejscia/page.tsx');
const page = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  fileName: 'page.tsx',
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;

function snapshot() {
  const now = new Date().toISOString();
  const gate = { id: 8, entries: 3, offline_entries: 1, duplicates: 2, rejected: 1, pending: 1, last_entry_at: now };
  return {
    devices: [
      { id: 8, name: 'Foyer', is_active: true, created_at: now, last_seen_at: now },
      { id: 9, name: 'Ogród', is_active: true, created_at: now, last_seen_at: null },
    ],
    recent_scans: [{
      id: 33, gate: 'Foyer', result: 'already_used', mode: 'online', label: 'Już wykorzystany',
      scanned_at: now, received_at: now, scanned_code: 'secret-ticket-code',
    }],
    recent_conflicts: [],
    live: {
      // One of the five tickets is on hold for a refund and cannot be scanned.
      event_id: 123, title: 'Koncert kolęd', updated_at: now, entries: 3, unused: 1, tickets: 5,
      duplicates: 2, rejected: 1, pending: 1, offline_entries: 1, gates: [gate],
    },
  };
}

function setup(t) {
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://site.test/', pretendToBeVisual: true });
  const { document } = window;
  Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true });
  const root = require('react-dom/client').createRoot(document.querySelector('#root'));
  t.after(() => { React.act(() => root.unmount()); window.close(); });
  const s = {
    hydrated: true, user: 5, requests: [], refreshes: 0,
    result: { data: snapshot(), dataUpdatedAt: Date.now(), isFetching: false, isError: false, isLoading: false },
    text: () => document.body.textContent,
  };
  const mocks = {
    react: { ...React, use: params => params },
    'next/link': { default: props => React.createElement('a', props) },
    'next/navigation': { useRouter: () => ({ push() {}, replace() {} }) },
    '@/stores/authStore': {
      useHydration: () => s.hydrated,
      useAuthStore: () => ({ isAuthenticated: !!s.user, user: s.user ? { id: s.user } : null }),
    },
    '@tanstack/react-query': { useQuery(options) {
      s.query = options;
      return { ...s.result, refetch: async () => { s.refreshes++; } };
    } },
    '@/lib/gate/useGateExpiry': { useGateExpiry: data => ({ expired: !!data?.gates_expired, canSync: true }) },
    '@/lib/api/client': { apiClient: { async get(url, options) {
      s.requests.push({ url, options });
      return { data: s.result.data };
    } } },
  };
  const exports = {};
  vm.runInNewContext(page, {
    exports, window, document, navigator: window.navigator, AbortController,
    require: name => mocks[name] ?? require(name),
  });
  s.render = (eventId = '123') => React.act(async () => {
    s.query = undefined;
    root.render(React.createElement(exports.default, { params: { eventId } }));
  });
  s.click = pattern => React.act(async () => {
    const button = [...document.querySelectorAll('button')].find(el => pattern.test(el.textContent));
    assert.ok(button, String(pattern));
    button.click();
  });
  return s;
}

test('skaner organizatora ma osobną nazwę i potwierdzenie dokumentu, starsze dane pozostają bez przypisania', async t => {
  const s = setup(t);
  const report = s.result.data;
  const organizer = { ...report.live.gates[0], id: null, name: 'Skaner organizatora' };
  report.live.gates = [organizer];
  report.recent_scans[0] = { ...report.recent_scans[0], gate: organizer.name, result: 'admit', label: 'Wejście', document_verified: true };
  await s.render();
  assert.equal(s.text().match(/Skaner organizatora/g)?.length, 2);
  assert.match(s.text(), /Dokument sprawdzony/);
  organizer.name = 'Wejścia bez przypisanej bramki';
  report.recent_scans[0].gate = '—';
  report.recent_scans[0].document_verified = false;
  await s.render();
  assert.match(s.text(), /Wejścia bez przypisanej bramki/);
  assert.doesNotMatch(s.text(), /Skaner organizatora|Dokument sprawdzony/);
});

test('prywatny podgląd odświeża tylko właściwe konto i wydarzenie', async t => {
  const s = setup(t);
  s.hydrated = false;
  await s.render();
  assert.ok(!s.query || s.query.enabled === false);
  assert.doesNotMatch(s.text(), /Koncert kolęd/);
  s.hydrated = true;
  await s.render();
  const back = [...document.querySelectorAll('a')].find(link => link.textContent.includes('Obsługa wejść'));
  assert.equal(back?.getAttribute('href'), '/bilety/organizator/zarzadzaj/123/bramki');
  assert.deepEqual([...s.query.queryKey], ['gate-devices', '123', 5, 'live']);
  assert.equal(s.query.gcTime, 0);
  assert.notEqual(s.query.refetchIntervalInBackground, true);
  assert.equal(s.query.refetchInterval, 10_000);
  const { signal } = new AbortController();
  await s.query.queryFn({ signal });
  assert.equal(s.requests[0].url, '/tickets/organizer/event/123/gates/?live=1');
  assert.equal(s.requests[0].options.signal, signal);
  await s.click(/Odśwież/);
  assert.equal(s.refreshes, 1);
  await s.click(/Wstrzymaj/);
  assert.equal(s.query.refetchInterval, false);
  assert.equal(s.query.enabled({ state: {} }), false);
  await s.click(/Wznów/);
  assert.equal(s.query.refetchInterval, 10_000);
  assert.equal(s.query.enabled({ state: {} }), true);
  s.user = 6;
  s.result = { isLoading: true };
  await s.render('124');
  assert.deepEqual([...s.query.queryKey], ['gate-devices', '124', 6, 'live']);
  assert.doesNotMatch(s.text(), /Koncert kolęd|Foyer/);
  s.user = null;
  await s.render();
  assert.ok(!s.query || s.query.enabled === false);
});

test('duplikaty i oczekujące decyzje nie zwiększają liczby wejść, także po odświeżeniu', async t => {
  const s = setup(t);
  await s.render();
  assert.match(s.text(), /Koncert kolęd/);
  assert.match(s.text(), /Foyer/);
  assert.match(s.text(), /Ogród/);
  assert.match(s.text(), /75\s*%/);
  assert.doesNotMatch(s.text(), /secret-ticket-code/);
  const { live } = s.result.data;
  live.duplicates += 31;
  live.gates[0].duplicates += 31;
  await s.render();
  assert.match(s.text(), /75\s*%/);
  live.entries++;
  live.gates[0].entries++;
  live.unused--;
  await s.render();
  assert.match(s.text(), /100\s*%/);
});

test('ostatni niewykorzystany bilet nie daje pozornego 100%', async t => {
  const s = setup(t);
  Object.assign(s.result.data.live, { entries: 999, unused: 1, tickets: 1000 });
  await s.render();
  assert.match(s.text(), />99%/);
  assert.doesNotMatch(s.text(), /100%/);
});

test('odmowa dostępu i dane z innego wydarzenia ukrywają poprzedni podgląd', async t => {
  const s = setup(t);
  await s.render();
  assert.match(s.text(), /Koncert kolęd/);
  for (const status of [401, 403, 404]) {
    s.result.isError = true;
    s.result.error = { response: { status } };
    await s.render();
    assert.equal(s.query.enabled({ state: s.result }), false);
    assert.doesNotMatch(s.text(), /Koncert kolęd|Foyer|Ogród/);
  }
  s.result.isError = false;
  s.result.error = null;
  await s.render('124');
  assert.doesNotMatch(s.text(), /Koncert kolęd|Foyer|Ogród/);
});

test('przerwa w połączeniu oznacza stare dane, filtr ukrywa wejścia tylko na liście skanów', async t => {
  const s = setup(t);
  const { recent_scans } = s.result.data;
  recent_scans.push({ ...recent_scans[0], id: 32, result: 'admit', mode: 'offline', label: 'Wpuszczono' });
  await s.render();
  assert.match(s.text(), /Wpuszczono/);
  assert.ok(document.querySelector('a[href$="#sprawdzenie"]'));
  await React.act(async () => document.querySelector('input[type="checkbox"]').click());
  assert.doesNotMatch(s.text(), /Wpuszczono/);
  assert.match(s.text(), /Już wykorzystany/);
  assert.match(s.text(), /75\s*%/);
  s.result.isError = true;
  s.result.error = { response: { status: 503 } };
  await s.render();
  assert.match(s.text(), /ostatnie dostępne dane|nieaktualne/);
  assert.match(s.text(), /Koncert kolęd/);
  assert.equal(s.query.enabled({ state: s.result }), true);
});

test('po zamknięciu bramek organizator zachowuje podgląd zgłoszonych wejść', async t => {
  const s = setup(t);
  s.result.data.gates_expired = true;
  await s.render();
  assert.match(s.text(), /Dostęp do bramek wygasł/);
  assert.match(s.text(), /wcześniejszych skanów offline/);
  assert.match(s.text(), /FoyerDostęp wygasł/);
  assert.match(s.text(), /Wejścia według bramek/);
});

test('wydarzenie bez biletów, bramek i skanów nie wyświetla nieprawidłowych wartości', async t => {
  const s = setup(t);
  const data = s.result.data;
  data.devices = [];
  data.recent_scans = [];
  Object.assign(data.live, { entries: 0, unused: 0, tickets: 0, duplicates: 0, rejected: 0, pending: 0, offline_entries: 0, gates: [] });
  await s.render();
  assert.match(s.text(), /Koncert kolęd/);
  assert.match(s.text(), /Brak biletów/);
  assert.doesNotMatch(s.text(), /NaN|Infinity|undefined|Invalid Date|100\s*%/);
});
