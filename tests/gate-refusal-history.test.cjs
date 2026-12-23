const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');
const React = require('react');

const file = path.join(__dirname, '../src/app/bilety/organizator/zarzadzaj/[eventId]/bramki/odmowy/page.tsx');
const page = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  fileName: 'page.tsx',
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;

function setup(t) {
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://site.test/' });
  const { document } = window;
  Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true });
  const root = require('react-dom/client').createRoot(document.querySelector('#root'));
  t.after(() => { React.act(() => root.unmount()); window.close(); });
  const s = {
    userId: 7, requests: [], refreshes: 0,
    result: { data: {
      event_id: 111, title: 'Wieczór muzyki', count: 21, pages: 2, page: 1, results: [
        { id: 8, gate: 'Sala A', result: 'missing_document', mode: 'offline', label: 'Brak dokumentu',
          scanned_at: '2026-07-26T23:59:59Z', received_at: '2026-07-27T00:01:02Z',
          ticket: 'secret-ticket', token: 'private-token', attendee: 'secret-name' },
        { id: 9, gate: '—', result: 'already_used', mode: 'online', label: 'Już wykorzystany',
          scanned_at: '2026-12-01T10:01:59Z', received_at: '2026-12-01T10:02:00Z' },
      ],
    } },
    text: () => document.body.textContent,
  };
  const mocks = {
    react: { ...React, use: params => params },
    'next/link': { default: props => React.createElement('a', props) },
    'next/navigation': { useRouter: () => ({ replace() {} }) },
    '@/stores/authStore': {
      useHydration: () => true,
      useAuthStore: () => ({ isAuthenticated: !!s.userId, user: { id: s.userId } }),
    },
    '@tanstack/react-query': { useQuery(options) {
      s.query = options;
      return { ...s.result, refetch: async () => { s.refreshes++; } };
    } },
    '@/lib/api/client': { apiClient: { async get(url, options) {
      s.requests.push({ url, options });
      return { data: s.result.data };
    } } },
  };
  const exports = {};
  vm.runInNewContext(page, { exports, window, document, require: name => mocks[name] ?? require(name) });
  s.render = (eventId = '111') => React.act(async () => {
    s.query = null;
    root.render(React.createElement(exports.default, { params: { eventId } }));
  });
  s.click = pattern => React.act(async () => {
    const button = [...document.querySelectorAll('button')].find(el => pattern.test(el.textContent));
    assert.ok(button && !button.disabled, String(pattern));
    button.click();
  });
  return s;
}

test('powód, bramka i oba czasy offline w Polsce, bez danych biletu ani osoby', async t => {
  const s = setup(t);
  await s.render();
  assert.match(s.text(), /Wieczór muzyki/);
  assert.match(s.text(), /Brak dokumentu/);
  assert.match(s.text(), /Kontrola dokumentu/);
  assert.match(s.text(), /Sala AOffline/);
  assert.match(s.text(), /27 lip 2026.*01:59:59/);
  assert.match(s.text(), /Odebrano .*02:01:02/);
  assert.match(s.text(), /Bez przypisanej bramkiOnline/);
  assert.match(s.text(), /Już wykorzystanyDuplikat/);
  assert.match(s.text(), /11:01:59/);
  assert.doesNotMatch(document.body.innerHTML, /secret-|private-token/);
  assert.ok(document.querySelector('a[href$="/111/bramki"]'));
  assert.ok(document.querySelector('a[href$="/111/bramki/wejscia"]'));
});

test('historia jest stronicowana i pobierana osobno dla każdego wydarzenia i konta', async t => {
  const s = setup(t);
  await s.render();
  const { signal } = new AbortController();
  assert.deepEqual([...s.query.queryKey], ['gate-refusals', '111', 7, 1]);
  assert.equal(s.query.gcTime, 0);
  await s.query.queryFn({ signal });
  assert.equal(s.requests[0].url, '/tickets/organizer/event/111/gates/?refusals=1&page=1');
  assert.equal(s.requests[0].options.signal, signal);
  await s.click(/Odśwież/);
  assert.equal(s.refreshes, 1);
  await s.click(/Następna/);
  assert.doesNotMatch(s.text(), /Brak dokumentu/);
  await s.query.queryFn({ signal });
  assert.equal(s.requests[1].url, '/tickets/organizer/event/111/gates/?refusals=1&page=2');
  s.result.data.page = 2;
  s.result.data.results = [{ ...s.result.data.results[0], result: 'rejected', label: 'Odrzucono skan' }];
  await s.render();
  assert.match(s.text(), /Strona 2 z 2/);
  assert.match(s.text(), /Odrzucono skanDecyzja organizatora/);
  s.userId = 8;
  await s.render('112');
  assert.deepEqual([...s.query.queryKey], ['gate-refusals', '112', 8, 1]);
  assert.doesNotMatch(s.text(), /Wieczór muzyki|Sala A/);
});

test('utrata dostępu ukrywa historię, brak danych nie udaje odmowy', async t => {
  const s = setup(t);
  await s.render();
  s.result.isError = true;
  s.result.error = { response: { status: 503 } };
  await s.render();
  assert.match(s.text(), /nieaktualne/);
  for (const status of [401, 403, 404]) {
    s.result.error = { response: { status } };
    await s.render();
    assert.equal(s.query.enabled({ state: s.result }), false);
    assert.doesNotMatch(s.text(), /Sala A|Wieczór muzyki|Odśwież/);
    assert.match(s.text(), /Nie masz dostępu/);
  }
  Object.assign(s.result.data, { count: 0, pages: 1, results: [] });
  s.result.isError = false;
  s.result.error = null;
  await s.render();
  assert.match(s.text(), /Brak odmów wejścia/);
  assert.doesNotMatch(s.text(), /Następna/);
  await s.render('0');
  assert.equal(s.query, null);
  s.userId = null;
  await s.render();
  assert.equal(s.query, null);
  assert.equal(s.text(), '');
});
