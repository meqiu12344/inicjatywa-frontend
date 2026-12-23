const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const ts = require('typescript');

function transpile(file) {
  const source = fs.readFileSync(path.join(__dirname, '../src/lib', file), 'utf8');
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
}

const config = transpile('env.ts');
const code = transpile('ticketSales.ts');
function sales(site = 'https://test.inicjatywakatolicka.pl', app = 'test', flag = 'true', vars = {}, browserOrigin) {
  const env = {
    NEXT_PUBLIC_SITE_URL: site, NEXT_PUBLIC_APP_ENV: app, NEXT_PUBLIC_TICKET_SALES_ENABLED: flag,
    NEXT_PUBLIC_API_BASE_URL: site.startsWith('http:') ? 'http://127.0.0.1:8000' : 'https://api-test.inicjatywakatolicka.pl',
    ...vars,
  };
  const window = browserOrigin ? { location: { origin: browserOrigin } } : undefined;
  const settings = {};
  vm.runInNewContext(config, { exports: settings, process: { env } });
  const api = {};
  vm.runInNewContext(code, { exports: api, URL, window, process: { env }, require: id => {
    assert.equal(id, '@/lib/env');
    return settings;
  } });
  return api;
}

const tt = { id: 2, price: '30.00', max_per_order: 3, is_on_sale: true, is_sold_out: false, quantity_available: 5 };
const catalog = { checkout_enabled: true, checkout_mode: 'simulation', ticket_types: [tt] };

test('utrata odpowiedzi nie zmienia klucza koszyka bez potwierdzonego odrzucenia', () => {
  const { recoverCheckout } = sales();
  const basket = { checkout_key: crypto.randomUUID(), attempted: true, items: [{ ticket_type_id: 1, quantity: 1, price: '10.00' }] };
  const pending = { action: 'wait', order_number: 'TKT-123' };
  for (const result of [pending, null, {}, { action: 'retry' }, { action: 'retry', checkout_key: 'bad' },
    { action: 'retry', checkout_key: basket.checkout_key }, { action: 'order', order_number: '//outside/' }]) {
    assert.equal(recoverCheckout(basket, result).kind, 'wait');
  }
  const same = recoverCheckout(basket, { action: 'same_key' });
  assert.equal(same.kind, 'confirm');
  assert.equal(same.basket.checkout_key, basket.checkout_key);
  const key = crypto.randomUUID();
  const retry = recoverCheckout(basket, { action: 'retry', checkout_key: key });
  assert.equal(retry.basket.checkout_key, key);
  assert.equal(retry.basket.items, basket.items);
  assert.ok(!retry.basket.attempted);
  assert.equal(basket.attempted, true);
});

test('powrót po przerwie sprawdza istniejący adres Stripe, tryb i numer zamówienia', () => {
  const { recoverCheckout } = sales();
  const entry = { action: 'resume', order_number: 'TKT-777', checkout_mode: 'stripe_test',
    checkout_url: 'https://checkout.stripe.com/g/pay/cs_test_123#test' };
  assert.equal(recoverCheckout({}, entry).url, entry.checkout_url);
  assert.equal(recoverCheckout({}, { ...entry, checkout_mode: 'stripe_live' }).kind, 'wait');
  assert.equal(recoverCheckout({}, { ...entry, checkout_url: 'https://example.invalid' }).kind, 'wait');
  assert.equal(recoverCheckout({}, { ...entry, action: 'order' }).url, '/bilety/zamowienie/TKT-777');
});
const item = { ticket_type_id: 2, quantity: 3, price: '30.00' };
const order = 'TKT-20261218-ABCDEFG';
const simulation = '/bilety/zakup/symulacja?order_number=' + order;
const stripe = 'https://checkout.stripe.com/c/pay/cs_test_example123#test';

test('bank refusal replaces pending and refunded labels, retries need server permission', () => {
  const { refundState, isRefundPending, canRefundOrder } = sales();
  const order = { status: 'paid', can_refund: true, refund_deadline: new Date(Date.now() + 86400000).toISOString() };
  const withStatus = status => ({ ...order, refund_summary: { status, amount_cents: 0, pending_cents: 0 } });
  assert.equal(isRefundPending(withStatus('processing')), true);
  assert.equal(isRefundPending(withStatus('failed')), false);
  assert.equal(canRefundOrder(withStatus('failed')), true);
  assert.equal(canRefundOrder({ ...withStatus('failed'), can_refund: false }), false);
  for (const state of ['processing', 'review', 'partial', 'completed']) {
    assert.equal(refundState({ ...withStatus(state), status: 'refunded' }), state);
    assert.equal(canRefundOrder(withStatus(state)), false);
  }
  assert.equal(refundState({ status: 'refunded', refund_summary: null }), null);
  assert.equal(refundState({ status: 'paid' }), null);
});

test('only explicit test builds at approved sites with the flag enabled can simulate sales', () => {
  for (const api of [sales('', 'test'), sales('https://inicjatywakatolicka.pl'), sales('https://test.inicjatywakatolicka.pl.example.org'),
    sales('http://localhost:3000', 'production'), sales('http://localhost:3000', 'test', 'false')]) {
    assert.ok(api.checkoutBlock(catalog, true));
    assert.equal(api.checkoutDestination('simulation', order, simulation), null);
    assert.equal(api.checkoutDestination('stripe_test', order, stripe), null);
  }
  for (const api of [sales(), sales('http://localhost:3000'), sales('http://127.0.0.1:3100')]) {
    assert.equal(api.checkoutBlock(catalog, true), null);
    assert.ok(api.checkoutBlock(catalog, false));
    assert.ok(api.checkoutBlock({ ...catalog, checkout_enabled: false }, true));
    assert.ok(api.checkoutBlock({ ...catalog, checkout_mode: 'disabled' }, true));
    assert.ok(api.checkoutBlock({ ...catalog, ticket_types: [] }, true));
  }
});

const prodSite = 'https://inicjatywakatolicka.pl';
const prodApi = 'https://api.inicjatywakatolicka.pl';
const liveConfig = { NEXT_PUBLIC_TICKET_SALES_LIVE_ENABLED: 'true', NEXT_PUBLIC_API_BASE_URL: prodApi };
const liveCatalog = { ...catalog, checkout_mode: 'stripe_live' };
test('Stripe TEST and LIVE always require checkout terms, simulation does not', () => {
  const { requiresTicketTerms } = sales();
  for (const checkout_mode of ['stripe_test', 'stripe_live']) {
    for (const purchase_terms of [undefined, null, {}, { version: 'IK-B2' }]) {
      assert.equal(requiresTicketTerms({ checkout_mode, purchase_terms }), true);
    }
  }
  assert.equal(requiresTicketTerms({ checkout_mode: 'simulation' }), false);
  assert.equal(requiresTicketTerms(undefined), false);
});

test('checkout only accepts a complete seller and the current refund window', () => {
  const { currentTicketTerms } = sales();
  const terms = {
    version: 'IK-B2', participation: 'Stacjonarne', ends_at: null, revision: 'a'.repeat(64), title: 'Warsztaty', support: 'portal@example.org',
    starts_at: new Date(Date.now() + 129600000).toISOString(),
    refund_before: new Date(Date.now() + 43200000).toISOString(), refund_open: true,
    sections: [{ heading: 'Zwroty', text: 'Warunki zwrotu' }],
    seller: { kind: 'business', registration: 'Rejestr', name: 'Firma', phone: '123456789',
      email: 'bilety@example.org', address: 'Adres', withdrawal: 'Odstąpienie' },
  };
  assert.equal(currentTicketTerms(terms), true);
  assert.equal(currentTicketTerms({ ...terms, version: 'IK-B1' }), false);
  assert.equal(currentTicketTerms({ ...terms, ends_at: 'unknown' }), false);
  assert.equal(currentTicketTerms({ ...terms, participation: '' }), false);
  assert.equal(currentTicketTerms(null), false);
  for (const patch of [
    { revision: null }, { revision: 'old' }, { seller: null }, { sections: [] },
    { seller: { ...terms.seller, registration: '' } }, { seller: { ...terms.seller, withdrawal: '' } },
    { refund_before: new Date(Date.now() - 1).toISOString() }, { refund_open: undefined },
  ]) assert.equal(currentTicketTerms({ ...terms, ...patch }), false);
  assert.equal(currentTicketTerms({ ...terms, refund_open: false,
    seller: { ...terms.seller, kind: 'private', registration: '' } }), true);
});
const liveSetup = { checkout_mode: 'stripe_live', stripe_available: true, payout_account: null };
const liveCheckout = 'https://checkout.stripe.com/g/pay/cs_live_123abc#fragment';
const pilotSetup = { ...liveSetup, checkout_mode: 'disabled', connect_mode: 'stripe_live' };

test('configuration requires the exact event invitation and does not switch checkout on', () => {
  for (const active of [false, true]) {
    const api = sales(prodSite, 'production', 'false', {
      ...liveConfig, NEXT_PUBLIC_TICKET_SALES_LIVE_ENABLED: String(active),
    }, prodSite);
    const grant = { checkout_mode: active ? 'stripe_live' : 'disabled', can_configure_tickets: true };
    assert.equal(api.canConfigureTickets(grant), true);
    assert.equal(api.canConfigureTickets(), false);
    assert.equal(api.canConfigureTickets({ ...grant, can_configure_tickets: false }), false);
    assert.equal(api.canConfigureTickets({ ...grant, has_signups: true }), false);
    assert.equal(api.canConfigureTickets({ ...grant, checkout_mode: 'stripe_test' }), false);
    assert.equal(api.TICKET_SALES_ENABLED, active);
  }
});
const liveConnect = 'https://connect.stripe.com/setup/s/abc';

test('an invited organizer can finish Connect on the production portal while checkout stays closed', () => {
  const api = sales(prodSite, 'production', 'false', { NEXT_PUBLIC_API_BASE_URL: prodApi }, prodSite);
  assert.equal(api.isPayoutPilot(pilotSetup), true);
  assert.equal(api.payoutState(pilotSetup), 'new');
  assert.equal(api.connectDestination(pilotSetup, liveConnect), liveConnect);
  const data = { ...pilotSetup, payout_account: { connected: true, is_ready: false, details_submitted: false } };
  assert.equal(api.payoutState(data), 'incomplete');
  data.payout_account.details_submitted = true;
  assert.equal(api.payoutState(data), 'pending');
  assert.equal(api.connectDestination(data, liveConnect), liveConnect);
  Object.assign(data.payout_account, { is_ready: true, charges_enabled: true, payouts_enabled: true });
  assert.equal(api.payoutState(data), 'ready');
  assert.equal(api.connectDestination(data, liveConnect), null);
  assert.equal(api.TICKET_LIVE_ENABLED, false);
  assert.equal(api.TICKET_SALES_ENABLED, false);
  assert.equal(api.supportsTicketMode('stripe_live'), false);
  assert.ok(api.checkoutBlock(liveCatalog, true));
  assert.equal(api.checkoutDestination('stripe_live', order, liveCheckout), null);
});

test('closed sales never imply a Connect invitation, and pilot credentials cannot cross environments', () => {
  const prod = { NEXT_PUBLIC_API_BASE_URL: prodApi };
  const api = sales(prodSite, 'production', 'false', prod, prodSite);
  for (const change of [
    { connect_mode: undefined }, { connect_mode: 'disabled' }, { connect_mode: 'stripe_test' },
    { stripe_available: false }, { stripe_available: 'true' }, { stripe_available: undefined },
    { checkout_mode: undefined }, { checkout_mode: 'simulation' }, { checkout_mode: 'stripe_test' },
    { checkout_mode: 'stripe_live' },
  ]) {
    const data = { ...pilotSetup, ...change };
    assert.equal(api.isPayoutPilot(data), false);
    assert.equal(api.payoutState(data), 'disabled');
    assert.equal(api.connectDestination(data, liveConnect), null);
  }
  for (const invalid of ['https://connect.stripe.com/setup/s/test', 'https://accounts.stripe.com/test_/abc',
    'https://connect.stripe.com.example.org/setup/s/abc', liveCheckout, 'http://connect.stripe.com/setup/s/abc']) {
    assert.equal(api.connectDestination(pilotSetup, invalid), null);
  }
  for (const wrongOrigin of [
    sales(), sales('http://127.0.0.1:3100'), sales(prodSite, 'test', 'false', prod),
    sales(prodSite, 'production', 'false', prod, 'https://test.inicjatywakatolicka.pl'),
    sales(prodSite, 'production', 'false', { NEXT_PUBLIC_API_BASE_URL: prodApi + '.example.org' }),
    sales(prodSite, 'production', 'false', { NEXT_PUBLIC_API_BASE_URL: undefined }),
    sales(prodSite, 'production', 'true', prod),
  ]) {
    assert.equal(wrongOrigin.isPayoutPilot(pilotSetup), false);
    assert.equal(wrongOrigin.connectDestination(pilotSetup, liveConnect), null);
  }
  assert.equal(sales().payoutState({ ...pilotSetup, checkout_mode: 'stripe_test' }), 'disabled');
  assert.equal(sales(prodSite, 'production', 'false', liveConfig, prodSite)
    .payoutState({ ...liveSetup, connect_mode: 'disabled' }), 'disabled');
});

test('production is disabled by default and fails closed on mixed hosts, mode or build flags', () => {
  for (const api of [
    sales(prodSite, 'production', 'true', { NEXT_PUBLIC_API_BASE_URL: prodApi }),
    sales(prodSite, 'production', 'false', { ...liveConfig, NEXT_PUBLIC_TICKET_SALES_LIVE_ENABLED: '1' }),
    sales(prodSite, 'production', 'false', { ...liveConfig, NEXT_PUBLIC_API_BASE_URL: undefined }),
    sales(prodSite, 'production', 'false', { ...liveConfig, NEXT_PUBLIC_SITE_URL: undefined }),
    sales(prodSite, 'production', 'false', { ...liveConfig, NEXT_PUBLIC_API_BASE_URL: prodApi + '.example.org' }),
    sales(prodSite, '', 'false', liveConfig), sales(prodSite, 'test', 'true', liveConfig),
    sales(prodSite + '.example.org', 'production', 'false', liveConfig),
    sales(prodSite, 'production', 'false', liveConfig, 'https://test.inicjatywakatolicka.pl'),
    sales('http://127.0.0.1:3100', 'production', 'false', liveConfig),
    sales('https://test.inicjatywakatolicka.pl', 'test', 'true', {}, prodSite),
    sales('https://test.inicjatywakatolicka.pl', 'test', 'true', { NEXT_PUBLIC_API_BASE_URL: prodApi }),
  ]) {
    assert.equal(api.TICKET_SALES_ENABLED, false);
    assert.ok(api.checkoutBlock(liveCatalog, true));
    assert.equal(api.checkoutDestination('stripe_live', order, liveCheckout), null);
    assert.equal(api.checkoutDestination('simulation', order, simulation), null);
    assert.equal(api.payoutState(liveSetup), 'disabled');
    assert.equal(api.connectDestination(liveSetup, 'https://connect.stripe.com/setup/s/abc'), null);
    assert.equal(api.canRefundOrder({ status: 'paid', can_refund: true, refund_deadline: new Date(Date.now() + 86400000).toISOString() }), true);
  }
});

test('future live checkout additionally needs backend approval, a verified user and the exact payment mode', () => {
  const api = sales(prodSite, 'production', 'false', liveConfig, prodSite);
  assert.equal(api.TICKET_LIVE_ENABLED, true);
  assert.equal(api.TICKET_TEST_ENABLED, false);
  assert.equal(api.checkoutBlock(liveCatalog, true), null);
  assert.ok(api.checkoutBlock(liveCatalog, false));
  assert.ok(api.checkoutBlock(catalog, true));
  assert.ok(api.checkoutBlock({ ...catalog, checkout_mode: 'stripe_test' }, true));
  for (const checkout_enabled of [false, undefined, 'true', 1]) {
    assert.ok(api.checkoutBlock({ ...liveCatalog, checkout_enabled }, true));
  }
  assert.equal(api.checkoutDestination('simulation', order, simulation), null);
  assert.equal(api.checkoutDestination('stripe_test', order, stripe), null);
  assert.equal(api.checkoutDestination('stripe_live', order, liveCheckout), liveCheckout);
  const cPath = liveCheckout.replace('/g/', '/c/');
  assert.equal(api.checkoutDestination('stripe_live', order, cPath), cPath);
  for (const url of [null, stripe, simulation, cPath.replace('https:', 'http:'), cPath.replace('/c/', '/s/'),
    cPath.replace('.com', '.com.attacker.com'), cPath.replace('123abc', ''), cPath + '\n', cPath + '\\',
    cPath.replace('123abc', '123abc/redirect'), cPath.replace('.com', '.com@example.org')]) {
    assert.equal(api.checkoutDestination('stripe_live', order, url), null);
  }
  assert.equal(api.checkoutDestination('stripe_live', 'TKT-000#x', liveCheckout), null);
  assert.equal(sales().checkoutDestination('stripe_live', order, liveCheckout), null);
  assert.equal(api.payoutState(liveSetup), 'new');
  assert.equal(api.payoutState({ ...liveSetup, checkout_mode: 'stripe_test' }), 'disabled');
  const connectUrl = 'https://connect.stripe.com/setup/s/abc';
  assert.equal(api.connectDestination(liveSetup, connectUrl), connectUrl);
  assert.equal(api.connectDestination(liveSetup, connectUrl.replace('abc', 'test')), null);
  assert.doesNotMatch(api.paymentNotice('stripe_live'), /testow|symul/i);
});

test('each payment mode restricts the checkout destination', () => {
  const { checkoutDestination } = sales();
  assert.equal(checkoutDestination('simulation', order, simulation), simulation);
  assert.equal(checkoutDestination('stripe_test', order, stripe), stripe);
  const alternate = 'https://checkout.stripe.com/g/pay/cs_test_a123B#fidkdWxOYHwnPyd1blpxYHZx';
  assert.equal(checkoutDestination('stripe_test', order, alternate), alternate);
  for (const invalid of [
    alternate.replace('cs_test_', 'cs_live_'), alternate.replace('/g/', '/s/'),
    alternate.replace('.com/', '.com.example.org/'), alternate.replace('https:', 'http:'),
    alternate.replace('a123B#', 'a123B/other#'), alternate.replace('cs_test_a123B', 'cs_test_'),
  ]) {
    assert.equal(checkoutDestination('stripe_test', order, invalid), null);
  }
  for (const url of [stripe, simulation + 'x', simulation + '&extra=1', 'https://example.org' + simulation]) {
    assert.equal(checkoutDestination('simulation', order, url), null);
  }
  for (const url of [simulation, stripe.replace('test_', 'live_'), stripe.replace('.com', '.com.example.org'), stripe.replace('https:', 'http:')]) {
    assert.equal(checkoutDestination('stripe_test', order, url), null);
  }
});

test('Stripe orders require a combined total of at least two zlotys', () => {
  const { basketTotal, minimumOrderMessage } = sales();
  const small = { ...item, price: '0.50' };
  const other = { ...item, ticket_type_id: 3, price: '0.50', quantity: 1 };
  assert.equal(basketTotal([small, other]), 2);
  assert.ok(minimumOrderMessage('stripe_test', basketTotal([small])));
  assert.ok(minimumOrderMessage('stripe_test', 1.99));
  assert.ok(minimumOrderMessage('stripe_live', 1.99));
  assert.equal(minimumOrderMessage('stripe_live', 2), null);
  assert.equal(minimumOrderMessage('stripe_test', basketTotal([small, other])), null);
  assert.equal(minimumOrderMessage('simulation', basketTotal([small])), null);
});

test('Stripe Connect accepts only the two exact onboarding hosts on an available test backend and build', () => {
  const { payoutState, connectDestination } = sales();
  const setup = { checkout_mode: 'stripe_test', stripe_available: true, payout_account: null };
  const url = 'https://connect.stripe.com/setup/s/test';
  const accounts = 'https://accounts.stripe.com/setup/s/test?locale=pl';
  assert.equal(payoutState(setup), 'new');
  assert.equal(connectDestination(setup, url), url);
  assert.equal(connectDestination(setup, accounts), accounts);
  for (const bad of [null, '', 'http://connect.stripe.com/setup', 'https://connect.stripe.com.example.org/',
    'https://accounts.stripe.com.example.org/', 'https://sub.accounts.stripe.com/', 'https://accounts.stripe.com@example.org/',
    'http://accounts.stripe.com/', 'https://accounts.stripe.com:8443/', 'https://accounts.stripe.com\\@example.org/',
    'https://accounts.stripe.com//example.org/', 'https://accounts.stripe.com/\nexample.org/', 'https://accounts.stripe.com%2F.example.org/',
    'https://connect.stripe.com@example.org/', 'https://checkout.stripe.com/', '//connect.stripe.com/']) {
    assert.equal(connectDestination(setup, bad), null);
  }
  for (const changed of [{ checkout_mode: 'disabled' }, { checkout_mode: 'simulation' }, { stripe_available: false }]) {
    assert.equal(connectDestination({ ...setup, ...changed }, url), null);
  }
  const prod = sales('https://inicjatywakatolicka.pl');
  assert.equal(prod.payoutState(setup), 'disabled');
  assert.equal(prod.connectDestination(setup, url), null);
  assert.equal(prod.connectDestination(setup, accounts), null);
  assert.equal(payoutState({ ...setup, checkout_mode: 'simulation' }), 'simulation');
  const connected = { ...setup, payout_account: { connected: true, is_ready: false, details_submitted: false } };
  assert.equal(payoutState(connected), 'incomplete');
  assert.equal(connectDestination(connected, url), url);
  connected.payout_account.details_submitted = true;
  assert.equal(payoutState(connected), 'pending');
  Object.assign(connected.payout_account, { is_ready: true, charges_enabled: true, payouts_enabled: true });
  assert.equal(payoutState(connected), 'ready');
  assert.equal(connectDestination(connected, url), null);
});

test('Stripe onboarding errors show fixed messages and never echo the backend response', () => {
  const { connectErrorMessage } = sales();
  assert.match(connectErrorMessage('stripe_platform_setup_required'), /konfigurację Stripe Connect/);
  assert.match(connectErrorMessage('stripe_access_denied'), /wymaganych uprawnień/);
  const generic = connectErrorMessage('stripe_onboarding_unavailable');
  assert.match(generic, /Nie udało się otworzyć formularza Stripe/);
  for (const code of [undefined, null, 'raw backend error', { message: 'raw backend error' }]) {
    assert.equal(connectErrorMessage(code), generic);
  }
});

test('a checkout cannot proceed with an empty, stale, oversized or duplicate selection', () => {
  const { ticketLimit, validBasket } = sales();
  const basket = { checkout_key: 'key', items: [item] };
  assert.ok(validBasket(basket, catalog));
  assert.equal(ticketLimit(tt), 3);
  assert.equal(ticketLimit({ ...tt, quantity_available: 1 }), 1);
  for (const items of [[], [item, item], [null], [{ ...item, ticket_type_id: 7 }], [{ ...item, price: '29.90' }],
    [{ ...item, quantity: 4 }], [{ ...item, quantity: 1.5 }], [{ ...item, quantity: 0 }]]) {
    assert.equal(validBasket({ ...basket, items }, catalog), false);
  }
  for (const state of [{ is_on_sale: false }, { is_sold_out: true }, { quantity_available: 2 }]) {
    assert.equal(validBasket(basket, { ...catalog, ticket_types: [{ ...tt, ...state }] }), false);
  }
});

test('koszyk ogranicza liczbę rodzajów osobno od liczby sztuk i wspólnej puli', () => {
  const { validBasket, basketProblem, selectionLimit, ticketLimit } = sales();
  const kinds = Array.from({ length: 51 }, (_, i) => ({ ...tt, id: i + 1, name: 'Typ ' + (i + 1), max_per_order: 55, quantity_available: 55 }));
  const offer = { ...catalog, ticket_types: kinds };
  const lines = kinds.map(t => ({ ticket_type_id: t.id, quantity: 2, price: t.price }));
  const accepted = lines.slice(0, 50);
  const check = items => validBasket({ checkout_key: 'key', items }, offer);
  assert.equal(check(accepted), true);
  assert.equal(check(lines), false);
  assert.match(basketProblem(lines, offer), /50 rodzajów/);
  assert.equal(selectionLimit(kinds[50], null, accepted), 0);
  assert.equal(selectionLimit(kinds[0], null, accepted), 50);
  assert.equal(ticketLimit(kinds[0]), 50);
  assert.equal(check([{ ...lines[0], quantity: 50 }]), true);
  assert.equal(check([{ ...lines[0], quantity: 51 }]), false);
  assert.match(basketProblem([{ ...lines[0], quantity: 51 }], offer), /Typ 1.*50/);
  assert.match(basketProblem(accepted, { ...offer, remaining_capacity: 99 }), /wolnych miejsc/);
  assert.equal(ticketLimit({ ...tt, quantity_available: NaN }), 0);
  assert.equal(ticketLimit({ ...tt, price: '1.999' }), 0);
  assert.equal(ticketLimit({ ...tt, price: '1000000.00' }), 0);
});

test('koszyk akceptuje 99 999 999 groszy i zatrzymuje zamówienie o grosz większe', () => {
  const { validBasket, basketProblem, selectionLimit, checkoutQuote } = sales();
  for (const [price, allowed] of [['499999.99', true], ['500000.00', false]]) {
    const kinds = [{ ...tt, price: '500000.00' }, { ...tt, id: 3, price }];
    const offer = { ...catalog, checkout_mode: 'stripe_test', ticket_types: kinds };
    const items = kinds.map(t => ({ ticket_type_id: t.id, quantity: 1, price: t.price }));
    const basket = { checkout_key: 'key', items };
    assert.equal(validBasket(basket, offer), allowed);
    assert.equal(selectionLimit(kinds[1], null, items), allowed ? 1 : 0);
    if (allowed) assert.equal(checkoutQuote(basket).expected_total_cents, 99_999_999);
    else assert.match(basketProblem(items, offer), /999 999,99 zł/);
  }
});

test('checkout sends the accepted quote in grosze including each price even if the total would stay the same', () => {
  const { checkoutQuote, basketTotal, validBasket } = sales();
  const basket = { checkout_key: 'confirmed', items: [
    { ...item, price: '10.29' },
    { ...item, ticket_type_id: 3, price: '2.01', quantity: 1 },
  ] };
  assert.equal(basketTotal(basket.items), 32.88);
  assert.deepEqual(JSON.parse(JSON.stringify(checkoutQuote(basket))), {
    checkout_key: 'confirmed', expected_total_cents: 3288, items: [
      { ticket_type_id: 2, quantity: 3, expected_unit_price_cents: 1029 },
      { ticket_type_id: 3, quantity: 1, expected_unit_price_cents: 201 },
    ],
  });
  assert.equal(validBasket(basket, { ...catalog, ticket_types: [
    { ...tt, price: '10.28' }, { ...tt, id: 3, price: '2.04' },
  ] }), false);
});

test('multiple ticket types share available seats and a stale basket must fit the current capacity', () => {
  const { selectionLimit, checkoutBlock, validBasket } = sales();
  const second = { ...tt, id: 3 };
  const basket = { checkout_key: 'chosen', items: [item, { ...item, ticket_type_id: 3, quantity: 1 }] };
  const inventory = { ...catalog, ticket_types: [tt, second] };
  assert.equal(selectionLimit(second, 4, basket.items), 1);
  assert.equal(selectionLimit(second, 2, basket.items), 0);
  assert.equal(selectionLimit(second, null, basket.items), 3);
  assert.equal(selectionLimit(tt, 4, basket.items), 3);
  assert.equal(validBasket(basket, { ...inventory, remaining_capacity: 4 }), true);
  assert.equal(validBasket(basket, { ...inventory, remaining_capacity: null }), true);
  assert.equal(validBasket(basket, { ...inventory, remaining_capacity: 3 }), false);
  assert.ok(checkoutBlock({ ...inventory, remaining_capacity: 0 }, true));
});

test('only an existing approved session can be resumed after a pause on the matching production host', () => {
  const paused = sales(prodSite, 'production', 'false', { NEXT_PUBLIC_API_BASE_URL: prodApi }, prodSite);
  const existing = { order_number: order, checkout_mode: 'stripe_live', can_resume: true, status: 'pending', expires_at: new Date(Date.now() + 100000).toISOString() };
  const session = { order_number: order, checkout_mode: 'stripe_live', checkout_url: liveCheckout };
  assert.equal(paused.TICKET_SALES_ENABLED, false);
  assert.equal(paused.checkoutDestination('stripe_live', order, liveCheckout), null);
  assert.equal(paused.resumeDestination(existing, session), liveCheckout);
  for (const change of [{ order_number: 'TKT-OTHER' }, { checkout_url: stripe }, { checkout_mode: 'stripe_test' },
    { checkout_url: liveCheckout.replace('stripe.com', 'stripe.com.example.org') }]) {
    assert.equal(paused.resumeDestination(existing, { ...session, ...change }), null);
  }
  for (const change of [{ status: 'processing' }, { status: 'paid' }, { payment_pending: true }, { payment_review: true },
    { email_changed: true }, { can_resume: false }, { can_resume: 'true' }, { expires_at: null }, { expires_at: '2120-01-01T12:00:00' }, { expires_at: '2000-01-01T12:00:00Z' }]) {
    assert.equal(paused.resumeDestination({ ...existing, ...change }, session), null);
  }
  assert.equal(sales().resumeDestination(existing, session), null);
  assert.equal(sales(prodSite, 'production', 'false', { NEXT_PUBLIC_API_BASE_URL: prodApi }, 'http://localhost').resumeDestination(existing, session), null);
});

test('confirmed late payments stay separate from ordinary expired reservations and cannot be resumed', () => {
  for (const api of [sales(prodSite, 'production', 'false', liveConfig, prodSite),
    sales(prodSite, 'production', 'false', { NEXT_PUBLIC_API_BASE_URL: prodApi }, prodSite)]) {
    assert.equal(api.latePaymentState(undefined), null);
    assert.equal(api.latePaymentState({ payment_review: true }), null);
    for (const status of ['expired', 'failed', 'cancelled', 'pending']) {
      const base = { status, order_number: order, can_resume: true, checkout_mode: 'stripe_live',
        expires_at: new Date(Date.now() + 100000).toISOString() };
      assert.equal(api.latePaymentState(base), null);
      for (const [flags, state] of [
        [{ late_payment_review: true }, 'open'],
        [{ late_payment_resolved: true }, 'resolved'],
        [{ late_payment_review: true, late_payment_resolved: true }, 'open'],
      ]) {
        assert.equal(api.latePaymentState({ ...base, ...flags }), state);
        assert.equal(api.canResumePayment({ ...base, ...flags }), false);
      }
    }
  }
});

test('refunds require explicit approval and an unexpired, unambiguous deadline from the server', () => {
  const { canRefundOrder } = sales();
  const orderAt = (hours, status = 'paid') => ({ status, can_refund: true, refund_deadline: new Date(Date.now() + (hours - 24) * 3600000).toISOString() });
  assert.equal(canRefundOrder(orderAt(25)), true);
  assert.equal(canRefundOrder({ ...orderAt(25), tickets: [{ status: 'valid' }] }), true);
  assert.equal(canRefundOrder({ ...orderAt(25), tickets: [{ status: 'valid' }, { status: 'used' }] }), false);
  assert.equal(canRefundOrder({ ...orderAt(25), tickets: [] }), false);
  for (const order of [orderAt(24), orderAt(-1), orderAt(48, 'refunded'), orderAt(48, 'pending'),
    { ...orderAt(28), can_refund: false }, { ...orderAt(28), can_refund: 'true' },
    { ...orderAt(28), refund_deadline: '2120-01-01T12:00:00' }, { ...orderAt(28), refund_deadline: null }]) {
    assert.equal(canRefundOrder(order), false);
  }
  assert.equal(sales().offsetTime('2027-03-28T03:30:00+02:00'), Date.parse('2027-03-28T01:30:00Z'));
});

test('an order stays paid while its refund is pending but cannot be returned again or used for entry', () => {
  const { canRefundOrder, isRefundPending, ticketQrPayload } = sales(prodSite, 'production', 'false');
  const valid = { status: 'valid', ticket_code: 'ticket-number', qr_code: 'qr-payload', order_status: 'paid' };
  const returning = { ...valid, status: 'refund_pending', qr_code: null };
  const order = { status: 'paid', can_refund: true, refund_deadline: new Date(Date.now() + 86400000).toISOString(), tickets: [valid, returning] };
  assert.equal(isRefundPending(order), true);
  assert.equal(isRefundPending(returning), true);
  assert.equal(isRefundPending(valid), false);
  assert.equal(isRefundPending(undefined), false);
  assert.equal(canRefundOrder(order), false);
  assert.equal(ticketQrPayload(returning), null);
  assert.equal(ticketQrPayload(valid), 'qr-payload');
  for (const status of ['refund_pending', 'refunded', 'pending', 'cancelled', 'used']) {
    assert.equal(ticketQrPayload({ ...valid, status }), null);
    assert.equal(ticketQrPayload({ ...valid, order_status: status }), null);
  }
  for (const qr_code of [null, undefined, '', '  ']) {
    assert.equal(ticketQrPayload({ ...valid, qr_code }), null);
  }
});

function offlineGate(manifest, post = async (_, { scans }) => ({
  data: { results: scans.map(item => ({ ...item, result: 'admit' })) },
})) {
  const api = {};
  const store = new Map([['gate_manifest_42', JSON.stringify({ event_id: 42, valid_hashes: ['abcdef'], ...manifest })]]);
  vm.runInNewContext(transpile('gate/scanner.ts'), {
    exports: api, window: {}, crypto: crypto.webcrypto, atob, TextDecoder, TextEncoder,
    localStorage: { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value),
      removeItem: key => store.delete(key) },
    require: () => ({ apiClient: { post } }),
  });
  api.setDeviceToken(42, 'test');
  return api;
}

test('a scanner without signing needs a connection, even for known hashes', async () => {
  const gate = offlineGate({ signing_enabled: false });
  const scan = code => gate.scan(42, code, { online: false });
  assert.equal((await scan('TICKET:unknown')).admit, false);
  assert.equal(gate.getQueueLength(42), 0);
  assert.equal((await scan('TICKET:abcdef')).admit, false);
  assert.equal(gate.getQueueLength(42), 0);
  assert.equal(offlineGate({ event_id: 43 }).getCachedManifest(42), null);
});

function signedGate(post, window = {}) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const gate = offlineGate({ signing_enabled: true, public_key: publicKey.export({ format: 'jwk' }).x,
    clock: { received: Date.now(), elapsed: 0 },
    generated_at: new Date().toISOString(), entry_opens_at: new Date(Date.now() - 3_600_000).toISOString(),
    entry_closes_at: new Date(Date.now() + 3_600_000).toISOString(),
    valid_hashes: ['abcdef', 'second', 'third'], ...window }, post);
  const scan = code => gate.scan(42, code, { online: false });
  const token = (ev, tid = 'abcdef', exp = 4_000_000_000) => {
    const message = Buffer.from(JSON.stringify({ tid, ev, exp })).toString('base64url');
    return message + '.' + crypto.sign(null, Buffer.from(message), privateKey).toString('base64url');
  };
  return { gate, scan, token };
}

test('offline admission requires fresh data within the actual event window', async () => {
  for (const window of [
    { generated_at: new Date(Date.now() - 31 * 60_000).toISOString() },
    { entry_opens_at: new Date(Date.now() + 60_000).toISOString() },
    { entry_closes_at: new Date().toISOString() },
    { entry_closes_at: null },
    { entry_opens_at: undefined },
  ]) {
    const { gate, scan, token } = signedGate(undefined, window);
    assert.equal((await scan(token(42))).admit, false);
    assert.equal(gate.getQueueLength(42), 0);
  }
});

test('signed offline scans sync and reconnecting does not allow reentry', async () => {
  const { gate, scan, token } = signedGate();
  for (const code of ['TICKET:abcdef', token(43), token(42).slice(0, -4), token(42, 'abcdef', 1), token(42, 'missing')]) {
    assert.equal((await scan(code)).admit, false);
  }
  assert.equal(gate.getQueueLength(42), 0);
  assert.equal((await scan(token(42))).admit, true);
  assert.equal((await scan(token(42))).admit, false);
  assert.equal(gate.getQueueLength(42), 1);
  assert.equal((await gate.reconcile(42)).synced, 1);
  assert.equal((await scan(token(42))).admit, false);
  assert.equal(gate.getQueueLength(42), 0);
});

test('successful online admission prevents a second offline scan of a cached ticket', async () => {
  const { gate, scan, token } = signedGate(async () => ({
    data: { result: 'admit', admit: true, ticket: { tid: 'abcdef' } },
  }));
  assert.equal((await gate.scan(42, 'manually-entered', { online: true })).admit, true);
  assert.equal((await scan(token(42))).admit, false);
  assert.equal(gate.getQueueLength(42), 0);
});

test('reconciliation preserves concurrent or unacknowledged scans and reports conflicts', async () => {
  let release;
  const { gate, scan, token } = signedGate((_, { scans }) => new Promise(resolve => {
    release = () => resolve({ data: { results: [{ ...scans[0], result: 'already_used' }] } });
  }));
  await scan(token(42));
  await scan(token(42, 'second'));
  const sent = gate.reconcile(42);
  assert.equal(gate.reconcile(42), sent);
  await scan(token(42, 'third'));
  release();
  const result = await sent;
  assert.equal(result.duplicates, 1);
  assert.equal(result.synced, 1);
  assert.equal(gate.getQueueLength(42), 2);
  assert.equal(gate.getQueue(42)[0].code, token(42, 'second'));
  assert.equal(gate.getQueue(42)[1].code, token(42, 'third'));
});

test('lost response and reconnect reuse the original scan id and time', async () => {
  let original;
  const { gate, token } = signedGate(async (url, body) => {
    if (url.endsWith('/scan/')) {
      original = body;
      throw new Error('network');
    }
    return { data: { results: [{ ...original, result: 'admit', idempotent: true }] } };
  });
  const result = await gate.scan(42, token(42), { online: true });
  assert.equal(result.offline, true);
  assert.equal(result.admit, true);
  assert.equal(gate.getQueue(42)[0].client_nonce, original.client_nonce);
  assert.equal(gate.getQueue(42)[0].scanned_at, original.scanned_at);
  assert.equal((await gate.reconcile(42)).synced, 1);
  assert.equal(gate.getQueueLength(42), 0);
});
