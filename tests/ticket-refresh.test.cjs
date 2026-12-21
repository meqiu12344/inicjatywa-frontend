const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// QueryObserver uses a browser timer and visibilitychange only when window exists at import.
global.window = new EventTarget();
global.document = { visibilityState: 'visible', hidden: false };
const { QueryClient, QueryObserver } = require('@tanstack/react-query');

function load(file, dependencies) {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(js, {
    Date, window, document, exports, require: name => dependencies[name],
    process: { env: { NEXT_PUBLIC_TICKET_SALES_ENABLED: 'true' } },
  });
  return exports;
}

const start = Date.parse('2027-01-03T18:00:00+01:00');
const iso = time => new Date(time).toISOString();
const ticket = { id: 8, max_per_order: 3, price: '10.00', sales_start: iso(start), sales_end: iso(start + 60_000) };
const catalog = {
  event: { id: 9, entry_closes_at: iso(start + 120_000) },
  checkout_mode: 'simulation', checkout_enabled: true, server_time: iso(start - 3000),
  ticket_types: [{ ...ticket, is_on_sale: false, quantity_available: 0 }],
};
const flush = () => new Promise(resolve => setImmediate(resolve));

function setup(t, enabled = true) {
  const site = 'https://test.inicjatywakatolicka.pl';
  window.location = { origin: site };
  const sales = load('lib/ticketSales.ts', {
    '@/lib/env': { getSiteUrl: () => site, getPublicApiBaseUrl: () => 'https://api-test.inicjatywakatolicka.pl',
      IS_TEST_ENV: enabled },
  });
  let options;
  let next = catalog;
  let calls = 0;
  let cleanup;
  const hooks = load('app/bilety/useTicketCatalog.ts', {
    '@/lib/ticketSales': sales,
    '@/lib/api/client': { apiClient: { get: async url => {
      assert.equal(url, '/tickets/event/9/types/');
      calls++;
      return { data: next };
    } } },
    '@tanstack/react-query': { useQuery: config => {
      options = config;
      return { dataUpdatedAt: Date.now(), refetch: opts => observer.refetch(opts) };
    } },
    react: { useEffect: effect => { cleanup = effect(); } },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  client.mount();
  hooks.useTicketCatalog(9, true);
  const observer = new QueryObserver(client, options);
  const unsubscribe = observer.subscribe(() => {});
  t.after(() => {
    cleanup?.();
    unsubscribe();
    client.unmount();
    client.clear();
    document.visibilityState = 'visible';
    document.hidden = false;
  });
  return {
    ...hooks, sales, calls: () => calls, data: () => observer.getCurrentResult().data,
    update: data => { next = data; },
  };
}

test('open page follows server time, stock released during sale and exact closing boundary', async t => {
  // Phone clock is one hour ahead. No reload or manual refresh.
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: start + 3600000 - 3000 });
  const screen = setup(t);
  await flush();
  assert.equal(screen.calls(), 1);
  assert.equal(screen.sales.ticketLimit(screen.data().ticket_types[0]), 0);
  assert.equal(screen.catalogTime(screen.data(), Date.now()), start - 3000);
  const open = { ...catalog, server_time: iso(start),
    ticket_types: [{ ...ticket, is_on_sale: true, quantity_available: 3 }] };
  screen.update(open);
  t.mock.timers.tick(2999);
  await flush();
  assert.equal(screen.calls(), 1);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(screen.sales.ticketLimit(screen.data().ticket_types[0]), 3);
  assert.equal(screen.sales.checkoutBlock(screen.data(), true), null);

  screen.update({ ...open, server_time: iso(start + 5000), checkout_enabled: false,
    ticket_types: [{ ...ticket, is_on_sale: false, is_sold_out: true, quantity_available: 0 }] });
  t.mock.timers.tick(5000);
  window.dispatchEvent(new Event('focus'));
  await flush();
  assert.equal(screen.sales.ticketLimit(screen.data().ticket_types[0]), 0);
  screen.update({ ...open, server_time: iso(start + 35000) });
  t.mock.timers.tick(30000);
  await flush();
  assert.equal(screen.sales.ticketLimit(screen.data().ticket_types[0]), 3);

  screen.update({ ...catalog, server_time: iso(start + 60000), checkout_enabled: false });
  t.mock.timers.tick(25000);
  await flush();
  assert.ok(screen.sales.checkoutBlock(screen.data(), true));
  assert.equal(screen.calls(), 5);
  t.mock.timers.tick(90000);
  await flush();
  assert.equal(screen.calls(), 5);
});

test('hidden tab waits for visibility, refresh invalidates old price and stale basket', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: start - 3000 });
  const screen = setup(t);
  await flush();
  const open = { ...catalog, server_time: iso(start), ticket_types: [{ ...ticket, is_on_sale: true, quantity_available: 3 }] };
  const basket = { checkout_key: 'test', items: [{ ticket_type_id: ticket.id, quantity: 1, price: ticket.price }] };
  assert.ok(screen.sales.validBasket(basket, open));
  document.hidden = true;
  document.visibilityState = 'hidden';
  window.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(6000);
  await flush();
  assert.equal(screen.calls(), 1);
  screen.update({ ...open, server_time: iso(start + 3000), ticket_types: [{ ...open.ticket_types[0], price: '12.00' }] });
  document.hidden = false;
  document.visibilityState = 'visible';
  window.dispatchEvent(new Event('visibilitychange'));
  await flush();
  assert.equal(screen.calls(), 2);
  assert.equal(screen.sales.validBasket(basket, screen.data()), false);
  assert.equal(screen.sales.checkoutQuote(basket).expected_total_cents, 1000);
  const now = Date.now();
  assert.equal(screen.catalogRefreshAfter({ ...open, event: { entry_closes_at: iso(start + 5000) } }, now), 5000);
  assert.equal(screen.catalogRefreshAfter({ ...open, checkout_mode: 'disabled' }, now), false);
});

test('disabled build never schedules sales calls or unlocks checkout on tab return', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: start - 3000 });
  const screen = setup(t, false);
  await flush();
  t.mock.timers.tick(60000);
  window.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('focus'));
  await flush();
  assert.equal(screen.calls(), 1);
  assert.ok(screen.sales.checkoutBlock(screen.data(), true));
});
