const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');

test('formularz po utracie odpowiedzi najpierw sprawdza zamówienie, również po odświeżeniu i zajęciu ostatniego miejsca', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://test.inicjatywakatolicka.pl/' });
  const { window } = dom;
  const { document, sessionStorage } = window;
  Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true });
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const env = {
    NEXT_PUBLIC_APP_ENV: 'test', NEXT_PUBLIC_TICKET_SALES_ENABLED: 'true',
    NEXT_PUBLIC_SITE_URL: window.location.origin, NEXT_PUBLIC_API_BASE_URL: 'https://api-test.inicjatywakatolicka.pl',
  };
  function load(file, imports = {}) {
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } }).outputText;
    const exports = {};
    vm.runInNewContext(code, { exports, process: { env }, URL, window, document, sessionStorage,
      require: name => imports[name] ?? require(name) });
    return exports;
  }
  const sales = load('src/lib/ticketSales.ts', { '@/lib/env': load('src/lib/env.ts') });
  const account = { user: { id: 8, email: 'user@example.invalid', first_name: 'Jan', last_name: 'IK' },
    isAuthenticated: true, profile: { email_verified: true } };
  const catalog = { event: { id: 4, title: 'Test' }, checkout_mode: 'stripe_test', checkout_enabled: true,
    ticket_types: [{ id: 2, price: '10.00', name: 'Normalny', is_on_sale: true, is_sold_out: false,
      max_per_order: 2, quantity_available: 1 }] };
  const terms = {
    version: 'IK-B2', revision: 'a'.repeat(64), title: 'Warsztaty', support: 'portal@example.org',
    starts_at: '2030-10-10T12:00:00Z', ends_at: null, participation: 'Stacjonarne',
    refund_before: '2030-10-09T12:00:00Z', refund_open: true,
    sections: [{ heading: 'Zwroty', text: 'Warunki zwrotu' }],
    seller: { kind: 'business', registration: 'Rejestr', name: 'Firma', phone: '123456789',
      email: 'bilety@example.org', address: 'Adres', complaints_address: 'Adres', withdrawal: 'Odstąpienie' },
  };
  const router = { replace: url => { throw Error('Nieoczekiwany powrót do ' + url); } };
  const calls = [];
  let action = 'wait';
  const next = '885a82ff-250c-552f-b487-e25a29585a0a';
  const apiClient = { post: async (url, data) => {
    calls.push([url, data.checkout_key]);
    if (url.endsWith('recover/')) return { data: { action, checkout_key: next } };
    throw Error('offline');
  } };
  const Checkout = load('src/app/bilety/zakup/[eventId]/finalizuj/page.tsx', {
    '../../selection': load('src/app/bilety/zakup/selection.ts', { '@/lib/ticketSales': sales }),
    '@/app/bilety/TicketDocument': load('src/app/bilety/TicketDocument.tsx'),
    react: { ...React, use: params => params }, 'next/navigation': { useRouter: () => router },
    'next/link': props => React.createElement('a', props),
    '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: async () => {} }) },
    '../../../useTicketCatalog': { useTicketCatalog: () => ({ data: catalog }) },
    '@/lib/api/client': { apiClient, getErrorMessage: () => 'Brak sieci' },
    '@/stores/authStore': { useAuthStore: Object.assign(() => account, { getState: () => account }), useHydration: () => true },
    '@/lib/ticketSales': sales, '@/lib/ticketTime': { ticketStartLabel: () => 'Termin' },
    '@/lib/utils/polish': { formatPln: String }, '../../SalesPaused': {}, '../../../PurchaseTerms': { PurchaseTerms: ({ terms }) => terms.title },
    '../../../useTicketDeadlines': { useTicketDeadlines() {} },
  }).default;
  const key = sales.basketKey('4', account.user.id);
  const original = '07dd92db-1267-46a2-b092-6687bfc661f5';
  sessionStorage.setItem(key, JSON.stringify({ checkout_key: original, items: [{ ticket_type_id: 2, quantity: 1, price:'10.00' }] }));
  const node = document.getElementById('root');
  const root = createRoot(node);
  const render = key => React.act(async () => root.render(React.createElement(Checkout, { key, params: {eventId:'4'} })));
  const click = () => React.act(async () => node.querySelector('button').click());
  const accept = async () => {
    assert.equal(node.querySelector('button').disabled, true);
    await React.act(async () => node.querySelector('input[type="checkbox"]').click());
    assert.equal(node.querySelector('button').disabled, false);
  };
  try {
    const saved = sessionStorage.getItem(key);
    const originalType = catalog.ticket_types[0];
    for (const [lines, quantity, price, message] of [
      [51, 1, '10.00', /50 rodzajów/],
      [2, 1, '500000.00', /999 999,99 zł/],
      [1, 2, '10.00', /Normalny.*limit.*1/],
    ]) {
      catalog.ticket_types = Array.from({ length: lines }, (_, n) => ({ ...originalType, id: n + 2, price }));
      const items = catalog.ticket_types.map(t => ({ ticket_type_id: t.id, quantity, price }));
      sessionStorage.setItem(key, JSON.stringify({ checkout_key: original, items }));
      await render('invalid-' + lines);
      assert.match(node.textContent, message);
      assert.equal(node.querySelector('form'), null);
      assert.equal(calls.length, 0);
    }
    catalog.ticket_types = [originalType];
    sessionStorage.setItem(key, saved);
    await render('missing-terms');
    assert.equal(node.querySelector('button').disabled, true);
    assert.equal(node.querySelector('input[type="checkbox"]'), null);
    catalog.purchase_terms = terms;
    await render('first');
    await accept();
    await click();
    assert.equal(JSON.parse(sessionStorage.getItem(key)).attempted, true);
    catalog.remaining_capacity = 0;
    await render('reload');
    assert.match(node.textContent, /Sprawdź i wznów/);
    await click();
    assert.match(node.textContent, /Nie płać ponownie/);
    assert.equal(JSON.parse(sessionStorage.getItem(key)).checkout_key, original);
    catalog.remaining_capacity = 1;
    action = 'retry';
    await click();
    assert.equal(JSON.parse(sessionStorage.getItem(key)).checkout_key, next);
    assert.equal(calls.length, 3);
    await accept();
    await click();
    const url = '/tickets/event/4/checkout/';
    assert.deepEqual(calls, [[url, original], [url+'recover/', original], [url+'recover/', original], [url, next]]);
  } finally {
    await React.act(async () => root.unmount());
    window.close();
  }
});
