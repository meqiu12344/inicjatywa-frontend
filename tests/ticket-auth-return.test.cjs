// Real route components and axios interceptors, fake browser, no API or mail calls.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const req = require('node:module').createRequire(require('node:path').resolve('package.json'));
const ts = req('typescript');
const React = req('react');
const { renderToStaticMarkup } = req('react-dom/server');
const modules = new Map();
function load(file, imports = {}, browser = {}) {
  if (!modules.has(file)) {
    const { outputText } = ts.transpileModule(fs.readFileSync('src/' + file, 'utf8'), {
      fileName: file, compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
      },
    });
    modules.set(file, new vm.Script(outputText));
  }
  const exports = {};
  modules.get(file).runInNewContext({
    exports, URL, URLSearchParams, atob, process: { env: {} }, ...browser,
    require: name => imports[name] ?? req(name),
  });
  return exports;
}

const paths = load('lib/auth/returnPath.ts');
const number = 'TKT-20261221-X1234';
const success = '/bilety/zakup/sukces?order_number=' + number;
const read = path => new URL(path, 'https://portal.invalid');
const redirect = target => paths.authReturnPath(new URLSearchParams({ redirect: target }));
const link = { default: props => React.createElement('a', props) };

test('Only safe local destinations survive authentication, including legacy next links', () => {
  for (const unsafe of ['https://outside.invalid', 'javascript:void(0)', '//outside.invalid', '/\\outside.invalid',
    '/\t/outside.invalid', '/a/..//outside.invalid', '/%2foutside.invalid', '/%255coutside.invalid', '/%0aevil',
    '/%2e%2e//outside.invalid', '/logowanie?next=/logowanie', '/rejestracja', '/api/logout', '/%zz']) {
    assert.equal(redirect(unsafe), '/', unsafe);
    assert.equal(paths.authHref('/logowanie', unsafe), '/logowanie');
  }
  for (const safe of ['/#okolica', '/organizatorzy/ik#opinie', '/wydarzenia/dodaj?przewodnik=formularz',
    '/moje-wydarzenia?plan=gold', '/bilety/zakup/99', '/moje-bilety']) {
    assert.equal(paths.authReturnPath(new URLSearchParams({ next: safe })), safe);
  }
  for (const path of ['/logowanie', '/dla-mediow/logowanie', '/rejestracja']) {
    assert.equal(paths.expiredLoginHref(read(path)), null);
  }
});

test('A payment return drops unrelated query fields, ambiguous references, fragments and gate secrets', () => {
  for (const path of [success, success.replace('sukces', 'anulowano')]) {
    const value = path + '&session_id=private&next=https://outside.invalid#private';
    assert.equal(redirect(value), path);
    const login = read(paths.expiredLoginHref(read(value)));
    assert.equal(login.searchParams.get('reason'), 'session-expired');
    assert.equal(login.searchParams.get('redirect'), path);
  }
  for (const path of [success + '&order_number=TKT-X', '/bilety/zakup/sukces?order_number=TKT-/invalid',
    '/bilety/skaner/1?gate=private', '/bilety/private']) {
    assert.equal(read(paths.expiredLoginHref(read(path))).searchParams.get('redirect'), '/moje-bilety');
  }
});

function authPage(path, authenticated = false) {
  const { pathname, searchParams } = read(path);
  const navigations = [];
  let submit;
  const accountHeader = load('components/account/AccountHeader.tsx', { './Account.module.css': { default: {} } });
  const authShell = load('components/account/AuthShell.tsx', {
    './AccountHeader': accountHeader, './Auth.module.css': { default: {} },
  });
  const { default: Page } = load('app' + pathname + '/page.tsx', {
    '@/components/account/AuthShell': authShell,
    react: { ...React, useEffect: effect => effect() },
    'next/navigation': { useRouter: () => ({ replace: to => navigations.push(to) }), useSearchParams: () => searchParams },
    'next/link': link, 'next/image': { default: () => null }, 'react-google-recaptcha': {},
    'react-hot-toast': { default: Object.assign(() => {}, { success() {} }) },
    'react-hook-form': {
      useForm: () => ({
        register: () => ({}), handleSubmit: fn => { submit = fn; }, formState: { errors: {} },
        watch: key => key === 'password' ? 'ExampleTest123!' : false,
      }), Controller: () => null,
    },
    '@/lib/auth/returnPath': paths, '@/lib/api/client': {},
    '@/hooks/useAuth': { useAuth: () => ({
      isAuthenticated: authenticated, isLoading: false,
      register: (payload, handlers) => {
        assert.doesNotMatch(JSON.stringify(payload), /TKT-|redirect/);
        handlers.onSuccess();
      },
    }) },
  });
  const html = renderToStaticMarkup(React.createElement(Page));
  return { html, navigations, submit };
}

test('Login → registration → activation instructions → authenticated login preserves the original destination', () => {
  const login = paths.expiredLoginHref(read(success));
  const signup = paths.authHref('/rejestracja', success);
  const loginHtml = authPage(login).html;
  assert.match(loginHtml, /data-account-access="login"/);
  assert.ok(loginHtml.includes('href="' + signup + '"'));
  const form = authPage(signup);
  assert.match(form.html, /data-account-access="register"/);
  assert.ok(form.html.includes('href="' + paths.authHref('/logowanie', success) + '"'));
  form.submit({ email: 'test@example.invalid' });
  assert.equal(form.navigations.length, 1);
  assert.equal(read(form.navigations[0]).searchParams.get('registered'), 'true');
  assert.match(authPage(form.navigations[0]).html, /Po aktywacji wróć do tej karty/);
  assert.deepEqual(authPage(form.navigations[0], true).navigations, [success]);
  assert.deepEqual(authPage(signup, true).navigations, [success]);
});

function session(refresh) {
  const account = { user: { id: 33 } };
  const values = new Map([['refresh_token', 'previous']]);
  const returns = [], retries = [];
  const client = config => { retries.push(config); return config; };
  let send, reject;
  client.interceptors = {
    request: { use: fn => { send = fn; } },
    response: { use: (_, fn) => { reject = fn; } },
  };
  account.logout = () => { account.user = null; values.clear(); };
  account.setTokens = (access, rotated) => {
    values.set('access_token', access);
    if (rotated) values.set('refresh_token', rotated);
  };
  load('lib/api/client.ts', {
    axios: { default: { create: () => client, post: refresh, isAxiosError: () => true } },
    '@/stores/authStore': { useAuthStore: { getState: () => account } },
    '@/lib/auth/returnPath': paths, '@/lib/env': { getPublicApiBaseUrl: () => '' },
  }, {
    window: { location: Object.assign(read(success + '&session_id=private'), { replace: path => returns.push(path) }) },
    localStorage: { getItem: key => values.get(key), removeItem: key => values.delete(key) },
  });
  const request = (signal, url = '/tickets/order/' + number + '/') =>
    reject({ config: send({ url, headers: {}, signal }), response: { status: 401 } });
  return { account, values, returns, retries, request, reject };
}

test('Parallel unauthorized responses on the return page trigger one login with the initial destination', async () => {
  let calls = 0;
  const group = session(async () => { calls++; throw { response: { status: 401 } }; });
  await Promise.all([assert.rejects(group.request()), assert.rejects(group.request())]);
  assert.equal(calls, 1);
  assert.equal(group.account.user, null);
  assert.deepEqual(group.returns, [paths.expiredLoginHref(read(success))]);
  const missing = session(() => assert.fail('refresh should not run'));
  missing.values.clear();
  await assert.rejects(missing.request());
  assert.deepEqual(missing.returns, group.returns);
});

test('Refresh rotates credentials, honors cancellation and skips login endpoints', async () => {
  const group = session(async () => ({ data: { access: 'new', refresh: 'rotated' } }));
  const controller = new AbortController();
  const running = group.request();
  const cancelled = group.request(controller.signal);
  controller.abort();
  await assert.rejects(cancelled);
  const retry = await running;
  assert.equal(retry.headers.Authorization, 'Bearer new');
  assert.equal(group.values.get('refresh_token'), 'rotated');
  await assert.rejects(group.request(undefined, '/auth/login/'));
  assert.equal(group.retries.length, 1);
  assert.deepEqual(group.returns, []);
  await assert.rejects(group.reject({ config: retry, response: { status: 401 } }));
  assert.deepEqual(group.returns, [paths.expiredLoginHref(read(success))]);
  assert.equal(group.retries.length, 1);
});

test('Network interruption or a tab switching accounts cannot restore old tokens or replay a request', async () => {
  const offline = session(async () => { throw new Error('offline'); });
  await assert.rejects(offline.request());
  assert.deepEqual(offline.returns, []);
  assert.equal(offline.values.get('refresh_token'), 'previous');
  const changed = session(async () => ({ data: { access: 'old', refresh: 'rotated' } }));
  const pending = changed.request();
  changed.values.set('refresh_token', 'other');
  await assert.rejects(pending);
  assert.equal(changed.values.get('refresh_token'), 'other');
  assert.equal(changed.retries.length, 0);
});

test('Confirmation requires an owner-scoped request and hides cached order details after logout or denial', async () => {
  const data = { order_number: number, status: 'paid', event: { title: 'Private event' } };
  let options;
  function confirmation(authenticated, denied) {
    const { PaymentResult } = load('app/bilety/zakup/PaymentResult.tsx', {
      'next/navigation': { useSearchParams: () => read(success).searchParams }, 'next/link': link,
      '@/stores/authStore': { useHydration: () => true, useAuthStore: () => ({ user: { id: 33 }, isAuthenticated: authenticated }) },
      '@/lib/ticketSales': { latePaymentState() {}, isRefundPending() {}, isAwaitingPayment() {}, hasDisputeHold() { return false; } },
      '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: config => {
        options = config;
        return { data, isError: denied };
      } },
      '@/lib/api/client': { apiClient: { get: async (url, config) => {
        assert.equal(config.params.buyer, 1);
        assert.equal(url, '/tickets/order/' + number + '/');
        return { data };
      } } },
      '../RefundNotice': { refundMessage() {} }, '../LatePaymentNotice': {}, '../PendingOrderActions': {},
    });
    return renderToStaticMarkup(React.createElement(PaymentResult));
  }
  assert.match(confirmation(true, false), /Private event/);
  assert.equal(await options.queryFn(), data);
  assert.doesNotMatch(confirmation(true, true), /Private event|Zakup udany|Szczegóły zamówienia/);
  assert.doesNotMatch(confirmation(false, false), /Private event|Zakup udany|Szczegóły zamówienia/);
  assert.equal(options.enabled, false);
});
