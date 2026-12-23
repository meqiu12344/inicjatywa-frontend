const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function render(live, data) {
  const env = {
    NEXT_PUBLIC_APP_ENV: 'production',
    NEXT_PUBLIC_SITE_URL: 'https://inicjatywakatolicka.pl',
    NEXT_PUBLIC_API_BASE_URL: 'https://api.inicjatywakatolicka.pl',
    NEXT_PUBLIC_TICKET_SALES_LIVE_ENABLED: String(live),
  };
  function load(file, imports = {}) {
    const code = ts.transpileModule(fs.readFileSync('src/' + file, 'utf8'), {
      fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const exports = {};
    vm.runInNewContext(code, { exports, process: { env }, URL, require: id => imports[id] ?? require(id) });
    return exports;
  }
  const api = load('lib/ticketSales.ts', { '@/lib/env': load('lib/env.ts') });
  const page = load('app/bilety/organizator/wyplaty/page.tsx', {
    '@/lib/ticketSales': api,
    '../Settlement': load('app/bilety/organizator/Settlement.tsx', {
      '@/lib/ticketSales': api, '@/lib/utils/polish': load('lib/utils/polish.ts'),
    }),
    'next/link': { default: props => React.createElement('a', { href: props.href }, props.children) },
    'next/navigation': { useSearchParams: () => new URLSearchParams('refresh=true') },
    '@/lib/api/client': {},
    '@/stores/authStore': {
      useHydration: () => true,
      useAuthStore: () => ({ user: { id: 8 }, isAuthenticated: true, isOrganizer: () => true, profile: { email_verified: true } }),
    },
    '@tanstack/react-query': { useQuery: () => ({ data }), useMutation: () => ({}) },
  });
  return { api, html: renderToStaticMarkup(React.createElement(page.default)) };
}

const closed = {
  checkout_mode: 'disabled', connect_mode: 'disabled', stripe_available: false,
  payout_account: { connected: true, is_ready: true, details_submitted: true, charges_enabled: true, payouts_enabled: true },
  settlement: { orders: 1, gross_cents: 5000, refunded_cents: 0, after_refunds_cents: 5000, fee_cents: 500 },
};

test('LIVE udostępnia połączenie konta przed pierwszą zaakceptowaną ofertą bez etykiety pilotażu', () => {
  const setup = { ...closed, connect_mode: 'stripe_live', stripe_available: true, payout_account: null };
  const { api, html } = render(true, setup);
  assert.equal(api.isPayoutPilot(setup), false);
  assert.equal(api.payoutState(setup), 'new');
  assert.match(html, /Połącz konto Stripe/);
  assert.match(html, /IK zatwierdza sprzedawcę/);
  assert.doesNotMatch(html, /pilotaż|wyłączona/i);
  const connected = render(true, { ...setup, payout_account: closed.payout_account });
  assert.match(connected.html, /Konto jest gotowe/);
  assert.doesNotMatch(connected.html, /pilotaż|wyłączona|Połącz konto Stripe/i);
});

for (const live of [false, true]) {
  test('rozliczenia bez dostępu do konfiguracji Stripe, sprzedaż ' + (live ? 'otwarta' : 'zamknięta'), () => {
    const data = { ...closed, checkout_mode: live ? 'stripe_live' : 'disabled' };
    const { api, html } = render(live, data);
    assert.match(html, /Rozliczenie sprzedaży/);
    assert.match(html, /50,00/);
    assert.match(html, /Płatności na koncie Stripe/);
    assert.doesNotMatch(html, /Połącz konto|Kontynuuj w Stripe|link do Stripe wygasł|Płatności Stripe są obecnie niedostępne/);
    assert.equal(html.includes('Sprzedaż biletów przez portal jest wyłączona.'), !live);
    assert.equal(api.organizerStripeReady(data), live);
    assert.equal(api.payoutState(data), 'disabled');
    assert.equal(api.connectDestination(data, 'https://connect.stripe.com/setup'), null);
  });
}

test('brak połączenia, niepełna odpowiedź lub niewłaściwy tryb nie otwierają historii', () => {
  for (const patch of [{ payout_account: null }, { stripe_available: true }, { checkout_mode: 'stripe_test' }, { connect_mode: undefined }]) {
    const { html } = render(false, { ...closed, ...patch });
    assert.doesNotMatch(html, /Rozliczenie sprzedaży|Połącz konto|Kontynuuj w Stripe/);
    assert.match(html, /Panel wypłat jest obecnie niedostępny/);
  }
});
