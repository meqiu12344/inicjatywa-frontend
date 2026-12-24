const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function compile(fileName) {
  return ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', fileName), 'utf8'), {
    fileName,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
}

const envCode = compile('lib/env.ts');
const salesCode = compile('lib/ticketSales.ts');
const formCode = compile('components/events/TicketStripeRequirement.tsx');
const payout = { connected: true, is_ready: true, details_submitted: true, charges_enabled: true, payouts_enabled: true };
const account = {
  organizer_approved: true, email_verified: true, checkout_mode: 'stripe_test', connect_mode: 'stripe_test',
  stripe_available: true, payout_account: payout, event: null,
};

function form(testMode = true, live = false) {
  const site = 'https://' + (testMode ? 'test.' : '') + 'inicjatywakatolicka.pl';
  const env = {
    NEXT_PUBLIC_APP_ENV: testMode ? 'test' : 'production', NEXT_PUBLIC_SITE_URL: site,
    NEXT_PUBLIC_API_BASE_URL: 'https://' + (testMode ? 'api-test.' : 'api.') + 'inicjatywakatolicka.pl',
    NEXT_PUBLIC_TICKET_SALES_ENABLED: String(testMode), NEXT_PUBLIC_TICKET_SALES_LIVE_ENABLED: String(live),
  };
  let state, options;
  const reads = [];
  const mocks = {
    '@tanstack/react-query': { useQuery(config) { options = config; return state; } },
    '@/lib/api/client': { apiClient: { get(url, config) { reads.push([url, config]); return { data: state.data }; } } },
  };
  function load(code) {
    const exports = {};
    vm.runInNewContext(code, {
      exports, process: { env }, window: { location: { origin: site } }, URL,
      require: name => mocks[name] ?? require(name),
    });
    return exports;
  }
  mocks['@/lib/env'] = load(envCode);
  mocks['@/lib/ticketSales'] = load(salesCode);
  const { EditTicketPanel, TicketStripeRequirement, useTicketStripeStatus } = load(formCode);
  return (fields = {}, query = {}, userId = 151, enabled = true) => {
    state = { data: { ...account, ...fields }, ...query };
    const status = useTicketStripeStatus(userId, enabled);
    const html = status.ready ? '' : renderToStaticMarkup(React.createElement(TicketStripeRequirement, { status, asOption: true }));
    const edit = (props = {}) => renderToStaticMarkup(React.createElement(EditTicketPanel, {
      status, eligibility: { can_configure_tickets: true, checkout_mode: state.data?.checkout_mode },
      savedPlatform: false, selectedPlatform: false, loading: false, failed: false,
      showEventType() {}, recheckEvent() {}, ...props,
    }, 'Zamówienia'));
    return { ready: status.ready, html, options, reads, edit };
  };
}

test('sprawdzanie gotowości jest osobne dla każdego konta i tylko odczytuje przewodnik', async () => {
  const check = form();
  const { options, reads } = check();
  assert.deepEqual([...options.queryKey], ['ticket-setup', 151, null]);
  assert.notDeepEqual([...options.queryKey], [...check({}, {}, 152).options.queryKey]);
  assert.equal(options.refetchOnWindowFocus, true);
  const signal = new AbortController().signal;
  await options.queryFn({ signal });
  assert.equal(reads.length, 1);
  assert.equal(reads[0][0], '/tickets/organizer/guide/');
  assert.equal(reads[0][1].signal, signal);
  for (const result of [check({}, {}, null), check({}, {}, 151, false)]) {
    assert.equal(result.options.enabled, false);
    assert.equal(result.ready, false);
  }
});

test('brak konta kieruje do panelu wypłat w nowej karcie bez wysłania formularza', () => {
  const { html } = form()({ payout_account: null });
  assert.match(html, /Załóż lub połącz konto Stripe/);
  assert.match(html, /href="\/bilety\/organizator\/wyplaty" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /wyłącznie danych testowych/);
  assert.match(html, /<button type="button"/);
});

test('na produkcji widać blokadę, powód i sposób podłączenia konta przed zapisaniem wydarzenia', () => {
  const check = form(false, true);
  const live = { checkout_mode: 'stripe_live', connect_mode: 'stripe_live' };
  const missing = check({ ...live, payout_account: null });
  assert.equal(missing.ready, false);
  assert.match(missing.html, /type="radio" disabled="" aria-label="Bilety przez naszą platformę"/);
  const description = missing.html.match(/aria-describedby="([^"]+)"/)[1];
  assert.ok(missing.html.includes('id="' + description + '"'));
  assert.match(missing.html, /Aby dodać bilety przez IK, załóż konto Stripe lub połącz istniejące/);
  assert.match(missing.html, /Sprawdź ponownie/);
  assert.doesNotMatch(missing.html, /testowych/);
  assert.match(check({ ...live, payout_account: { ...payout, details_submitted: false } }).html, /Dokończ konfigurację/);
  assert.match(check({ ...live, payout_account: { ...payout, payouts_enabled: false } }).html, /Stripe sprawdza/);
  assert.equal(check(live).ready, true);
  assert.equal(check(live, { isError: true }).ready, false);
  assert.equal(check().ready, false);
});

test('profil wymaga zatwierdzenia i potwierdzenia e-maila, a konto pełnej aktywacji', () => {
  const check = form();
  assert.equal(check().ready, true);
  for (const field of ['email_verified', 'organizer_approved']) {
    const { html } = check({ [field]: false });
    assert.match(html, /Sprawdź profil/);
    assert.doesNotMatch(html, /organizator\/wyplaty/);
  }
  for (const field of Object.keys(payout)) {
    assert.equal(check({ payout_account: { ...payout, [field]: false } }).ready, false);
  }
  assert.match(check({ payout_account: { ...payout, payouts_enabled: false } }).html, /Stripe sprawdza/);
  assert.match(check({}, { isError: true }).html, /Nie udało się/);
  assert.match(check({}, { isFetching: true, data: undefined }).html, /Sprawdzamy konto/);
});

test('zamknięta produkcja nie udostępnia połączenia ani konfiguracji na podstawie konta testowego', () => {
  const check = form(false);
  for (const result of [check(), check({ checkout_mode: 'disabled', connect_mode: 'disabled', stripe_available: false })]) {
    assert.equal(result.ready, false);
    assert.match(result.html, /niedostępna/);
    assert.doesNotMatch(result.html, /organizator\/wyplaty/);
  }
});

test('edycja bez Stripe wyjaśnia wymagania w zakładce bez odsyłania do zarządzania', () => {
  for (const live of [false, true]) {
    const mode = live ? 'stripe_live' : 'stripe_test';
    const check = form(!live, live);
    const { edit } = check({ checkout_mode: mode, connect_mode: mode, payout_account: null });
    const html = edit({ eligibility: { stripe_required: true, checkout_mode: mode } });
    assert.match(html, /Aby dodać bilety przez IK, załóż konto Stripe lub połącz istniejące/);
    assert.match(html, /href="\/bilety\/organizator\/wyplaty" target="_blank" rel="noopener noreferrer"/);
    assert.match(html, /Sprawdź ponownie/);
    assert.doesNotMatch(html, /type="radio"|Zamówienia|Przejdź do rodzaju wydarzenia/);
    assert.equal(html.includes('danych testowych'), !live);
  }
});

test('z aktywnym Stripe dopiero zapis rodzaju wydarzenia udostępnia zarządzanie', () => {
  const { edit } = form()();
  const start = edit();
  assert.match(start, /Przejdź do rodzaju wydarzenia/);
  assert.doesNotMatch(start, /Zamówienia|organizator\/wyplaty/);
  const draft = edit({ selectedPlatform: true });
  assert.match(draft, /Zapisz zmiany/);
  assert.doesNotMatch(draft, /Zamówienia/);
  assert.equal(edit({ savedPlatform: true, selectedPlatform: true }), 'Zamówienia');
  const inactive = form()({ payout_account: { ...payout, payouts_enabled: false } });
  const archived = inactive.edit({ savedPlatform: true, eligibility: { stripe_required: true } });
  assert.match(archived, /Stripe sprawdza/);
  assert.match(archived, /Zamówienia/);
});

test('oczekiwanie, błąd lub dotychczasowe zapisy nie udostępniają zmiany rodzaju', () => {
  const { edit } = form()();
  const pending = edit({ loading: true });
  const failed = edit({ failed: true });
  const signups = edit({ eligibility: { has_signups: true } });
  assert.match(pending, /Sprawdzamy dostęp/);
  assert.match(failed, /Sprawdź ponownie/);
  assert.match(signups, /dotychczasowymi zapisami/);
  for (const html of [pending, failed, signups, edit({ eligibility: undefined })]) {
    assert.doesNotMatch(html, /Przejdź do rodzaju wydarzenia|Zamówienia|organizator\/wyplaty/);
  }
});
