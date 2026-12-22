// Real return route and login destination helpers. No payment or message is sent.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, imports, browser) {
  const source = fs.readFileSync(path.join(__dirname, '../src/', file), 'utf8');
  const code = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports, URL, URLSearchParams, ...browser,
    require: name => imports[name] ?? require(name),
  });
  return exports;
}

const receipt = 'cs_test_example';
const search = 'event_id=42&session_id=' + receipt + '&type=ai_poster';
const confirmation = { event_id: 42, payment_type: 'ai_poster', payment_status: 'paid', status: 'pending' };
const success = /Płatność przyjęta!/;
const read = href => new URL(href, 'https://portal.invalid');

function auth(tab = new Map()) {
  return load('lib/auth/returnPath.ts', {}, { sessionStorage: {
    getItem: key => tab.get(key), setItem: (key, value) => tab.set(key, value),
  } });
}

function render({ query = {}, authenticated = true, hydrated = true, params = search, paths = auth() } = {}) {
  let options;
  const page = load('app/platnosc/sukces/page.tsx', {
    'next/navigation': { useSearchParams: () => new URLSearchParams(params) },
    'next/link': { default: props => React.createElement('a', props) },
    '@tanstack/react-query': { useQuery: config => { options = config; return query; } },
    '@/stores/authStore': {
      useHydration: () => hydrated,
      useAuthStore: select => select({ user: { id: 21 }, isAuthenticated: authenticated }),
    },
    '@/lib/api/payments': { paymentsApi: { confirmPayment: (...args) => args } },
    '@/lib/auth/returnPath': paths,
    './PromotionConfirmation': { default: () => 'promotion' },
  });
  const html = renderToStaticMarkup(React.createElement(page.default));
  return { html, options };
}

test('invalid or ambiguous payment return never contacts the API or claims payment', () => {
  for (const params of ['', 'event_id=42', 'session_id=cs_example', search + '&session_id=cs_other',
    search + '&event_id=43', search.replace('42', '42abc'), search.replace('42', '0'),
    search.replace(receipt, 'invalid'), search + '&resume=1', 'event_id=42&resume=1']) {
    const { html, options } = render({ params });
    assert.equal(options.enabled, false);
    assert.match(html, /Brakuje danych/);
    assert.doesNotMatch(html, success);
  }
});

test('hydration, sign-in, checking, failures and mismatched confirmations never show success', () => {
  for (const state of [
    { hydrated: false }, { authenticated: false }, { query: { isPending: true } },
    { query: { isFetching: true, data: confirmation } },
    { query: { error: new Error('HTTP 400') } }, { query: { error: new Error('timeout'), data: confirmation } },
    ...[{ event_id: 43 }, { payment_type: 'other' }, { payment_status: 'pending' },
      { payment_status: undefined }].map(override => ({ query: { data: { ...confirmation, ...override } } })),
  ]) {
    const { html, options } = render(state);
    assert.doesNotMatch(html, success);
    assert.doesNotMatch(html, /Dziękujemy za zamówienie plakatu/);
    if (state.hydrated === false || state.authenticated === false) assert.equal(options.enabled, false);
    if (state.authenticated === false) assert.match(html, /Zaloguj się/);
    if (state.query?.error) assert.match(html, /Sprawdź status ponownie/);
  }
});

test('only the paid response for this event determines the confirmation content', () => {
  const { html, options } = render({ query: { data: confirmation } });
  assert.equal(options.enabled, true);
  assert.deepEqual(options.queryFn(), [42, receipt]);
  assert.match(html, success);
  assert.match(html, /zamówienie plakatu/);
  assert.match(html, /czeka na zatwierdzenie/);
  const donation = render({ query: { data: { ...confirmation, payment_type: 'donation', status: 'public' } } });
  assert.match(donation.html, /wsparcie/);
  assert.match(donation.html, /już opublikowane/);
  assert.doesNotMatch(donation.html, /plakatu/);
  assert.match(render({ params: 'type=promotion&promotion_id=9' }).html, /promotion/);
});

test('login and expired sessions resume in the original tab without exposing the receipt to login', () => {
  const tab = new Map();
  const paths = auth(tab);
  const direct = read('/platnosc/sukces?' + search);
  for (const login of [
    paths.authHref('/logowanie', paths.rememberEventPayment(paths.eventPaymentReceipt(direct.searchParams))),
    paths.expiredLoginHref(direct),
  ]) {
    assert.ok(!login.includes(receipt));
    const returnTo = paths.authReturnPath(read(login).searchParams);
    assert.ok(paths.isPaymentReturn(returnTo));
    const params = read(returnTo).search;
    assert.deepEqual(render({ params, paths }).options.queryFn(), [42, receipt]);
    assert.equal(render({ params }).options.enabled, false);
    assert.equal(render({ params: params.replace('42', '43'), paths }).options.enabled, false);
  }
  for (const [key, value] of tab) tab.set(key, JSON.stringify({ ...JSON.parse(value), expires: 0 }));
  assert.equal(render({ params: 'event_id=42&resume=1', paths }).options.enabled, false);
  assert.equal(paths.authReturnPath(new URLSearchParams({ redirect: direct.pathname + direct.search })), '/moje-wydarzenia');
});
