// Prawdziwy widok wyboru i pamięć karty bez połączenia z API lub Stripe.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');

test('koszyk po powrocie i odświeżeniu sprawdza konto, wydarzenie, cenę, pulę i nierozstrzygnięte próby', async t => {
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://test.inicjatywakatolicka.pl/' });
  const { document, sessionStorage } = window;
  Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true });
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const env = {
    NEXT_PUBLIC_APP_ENV: 'test', NEXT_PUBLIC_TICKET_SALES_ENABLED: 'true',
    NEXT_PUBLIC_SITE_URL: window.location.origin, NEXT_PUBLIC_API_BASE_URL: 'https://api-test.inicjatywakatolicka.pl',
  };
  function load(file, imports = {}) {
    const code = ts.transpileModule(fs.readFileSync('src/' + file, 'utf8'), { fileName: file, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } }).outputText;
    const exports = {};
    vm.runInNewContext(code, { exports, process: { env }, URL, window, document, sessionStorage, crypto: require('node:crypto').webcrypto,
      require: name => imports[name] ?? require(name) });
    return exports;
  }

  const sales = load('lib/ticketSales.ts', { '@/lib/env': load('lib/env.ts') });
  const cart = load('app/bilety/zakup/selection.ts', { '@/lib/ticketSales': sales });
  const account = { user: { id: 8 }, isAuthenticated: true, profile: { email_verified: true } };
  const offer = { id: 2, price: '10.00', name: 'Normalny', is_on_sale: true, is_sold_out: false,
    max_per_order: 4, quantity_available: 4 };
  const catalog = { checkout_mode: 'stripe_test', checkout_enabled: true, remaining_capacity: 4, ticket_types: [offer] };
  const routes = [];
  const page = load('app/bilety/zakup/[eventId]/page.tsx', {
    '@/app/bilety/TicketDocument': load('app/bilety/TicketDocument.tsx'),
    react: { ...React, use: params => params }, 'next/navigation': { useRouter: () => ({push: url => routes.push(url)}) },
    'next/link': props => React.createElement('a', props),
    '../../useTicketCatalog': { useTicketCatalog: id => ({ data: { ...catalog, event: {id, title: 'Test'} } }), catalogTime: Date.now },
    '@/stores/authStore': { useAuthStore: () => account, useHydration: () => true },
    '@/lib/ticketSales': sales, '@/lib/ticketTime': { ticketStartLabel: () => 'Termin' }, '../selection': cart,
    '@/lib/utils/polish': load('lib/utils/polish.ts'), '../SalesPaused': {}, '../../PurchaseTerms': {},
    'react-hot-toast': { error: assert.fail },
  }).default;
  const node = document.getElementById('root');
  const root = createRoot(node);
  t.after(async () => { await React.act(async () => root.unmount()); window.close(); });
  const render = (key = 'same', eventId = '4') => React.act(async () => root.render(React.createElement(page, {key, params: {eventId}})));
  const input = () => node.querySelector('input[type="number"]');
  const proceed = () => [...node.querySelectorAll('button')].find(el => el.textContent.includes('Przejdź do podsumowania'));
  const storageKey = sales.basketKey('4', account.user.id);
  await render();
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input(), '2');
    input().dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const saved = cart.readSelection(storageKey);
  assert.equal(saved.items[0].quantity, 2);
  await React.act(async () => proceed().click());
  assert.deepEqual(routes, ['/bilety/zakup/4/finalizuj']);
  await render('back');
  assert.equal(input().value, '2');
  await render('reload');
  assert.equal(input().value, '2');
  assert.equal(cart.readSelection(storageKey).checkout_key, saved.checkout_key);
  account.user = {id: 9};
  await render();
  assert.equal(input().value, '0');
  account.user = {id: 8};
  await render('same', '5');
  assert.equal(input().value, '0');
  await render();
  assert.equal(input().value, '2');
  offer.price = '15.00';
  await render('new-price');
  assert.match(node.textContent, /Cena biletu się zmieniła/);
  assert.equal(proceed().disabled, true);
  assert.equal(cart.readSelection(storageKey).items[0].price, '10.00');
  offer.price = '10.00';
  offer.quantity_available = 1;
  await render();
  assert.match(node.textContent, /limit na zamówienie wynosi 1/);
  assert.equal(proceed().disabled, true);
  offer.quantity_available = 4;
  catalog.remaining_capacity = 1;
  await render();
  assert.match(node.textContent, /więcej biletów niż jest wolnych miejsc/);
  assert.equal(proceed().disabled, true);
  catalog.remaining_capacity = 4;
  await render();
  assert.equal(proceed().disabled, false);
  // W historii została dostępna wcześniejsza strona wyboru. Nie może nadpisać próby.
  sessionStorage.setItem(storageKey, JSON.stringify({...saved, attempted:true}));
  await React.act(async () => proceed().click());
  assert.equal(routes.length, 1);
  assert.equal(cart.readSelection(storageKey).attempted, true);
  catalog.remaining_capacity = 0;
  await render('reload-pending');
  assert.equal(input(), null);
  assert.ok(node.querySelector('a[href="/bilety/zakup/4/finalizuj"]'));
  const order = { order_number:'TKT-TEST-A', event:{id:4}, status:'paid' };
  cart.linkAttempt(storageKey, saved, order.order_number);
  for (const patch of [{status:'processing'}, {status:'pending'}, {payment_review:true}, {order_number:'TKT-OTHER'}, {event:{id:5}}]) {
    cart.closeAttempt(8, {...order,...patch});
    assert.equal(cart.readSelection(storageKey).attempted, true);
  }
  cart.closeAttempt(9, order);
  assert.equal(cart.readSelection(storageKey).attempted, true);
  cart.closeAttempt(8, order);
  assert.equal(cart.readSelection(storageKey), null);
  sessionStorage.setItem(storageKey, '{');
  await render('invalid');
  assert.match(node.textContent, /Nie udało się odczytać zapisanego wyboru/);
  assert.equal(proceed(), undefined);
});
