const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(source, deps = {}) {
  const filename = path.join(__dirname, '../src', source);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, URL, require: name => deps[name] ?? require(name) }, { filename });
  return exports;
}

const frontend = 'https://test.inicjatywakatolicka.pl';
const backend = 'https://api-test.inicjatywakatolicka.pl';
const click = '/api/statistics/affiliate/go/123/';
function affiliate(site = frontend, api = backend, testEnv = true) {
  return load('lib/affiliate.ts', {
    '@/lib/env': { getSiteUrl: () => site, getPublicApiBaseUrl: () => api, IS_TEST_ENV: testEnv },
  });
}

test('affiliate links require the test build and a matching test environment pair', () => {
  for (const disabled of [
    affiliate(frontend, backend, false), affiliate('https://inicjatywakatolicka.pl'),
    affiliate(frontend, 'https://api.inicjatywakatolicka.pl'), affiliate(frontend, backend + '.example.org'),
    affiliate(frontend, 'http://localhost:8000'), affiliate('http://127.0.0.1:3100', backend),
  ]) {
    assert.equal(disabled.AFFILIATE_TEST_ENABLED, false);
    assert.equal(disabled.affiliateHref(123), null);
    assert.equal(disabled.affiliateTicketHref(123, click), null);
  }
  const local = affiliate('http://localhost:3100', 'http://127.0.0.1:8000');
  assert.equal(local.affiliateTicketHref(123, click), 'http://127.0.0.1:8000' + click);
});

test('only an exact API path for the same event replaces the original ticket link', () => {
  const { affiliateHref, affiliateTicketHref } = affiliate();
  assert.equal(affiliateHref(123), backend + click);
  assert.equal(affiliateTicketHref(123, click), backend + click);
  for (const value of [undefined, null, '', click + '?url=test', 'https://example.org' + click, click.replace('123', '1')]) {
    assert.equal(affiliateTicketHref(123, value), null);
  }
  for (const id of [-1, 0, '123', 1.5, Infinity]) assert.equal(affiliateHref(id), null);
});

test('original ticket link preserves query and fragment only for the recorded partner host', () => {
  const { originalSellerUrl } = affiliate();
  for (const host of ['www.eventim.pl', 'ebilet.pl', 'bilety.adria-art.pl', 'mok.bilety24.pl']) {
    const url = `https://${host}/event?a=1&b=2#seats`;
    assert.equal(originalSellerUrl(url, host), url);
    assert.equal(originalSellerUrl(url, 'other.eventim.pl'), null);
  }
  for (const url of [null, 'javascript:void(0)', '//ebilet.pl', 'http://ebilet.pl', 'https://user@ebilet.pl',
    'https://ebilet.pl:443', 'https://ebilet.pl\\@evil.com', 'https://ebilet.pl.evil.com']) {
    assert.equal(originalSellerUrl(url, 'ebilet.pl'), null);
  }
  assert.equal(originalSellerUrl('https://notebilet.pl', 'notebilet.pl'), null);
});

test('test amounts accept Polish decimals and estimate commissions rounded to whole grosze', () => {
  const { simulationAmount, estimatedCommission } = affiliate();
  assert.equal(simulationAmount('200'), '200.00');
  assert.equal(simulationAmount('0,01'), '0.01');
  assert.equal(simulationAmount('99999.99'), '99999.99');
  for (const amount of ['-2', '0', '0,00', '100000', '0.001', '2e3', '3,1.1', '']) {
    assert.equal(simulationAmount(amount), null);
  }
  assert.equal(estimatedCommission('200.00', 0.8), 1.6);
  assert.equal(estimatedCommission('1.00', 1.5), 0.02);
});

test('simulator limits actions to the current state and uses the booked amount after sale', () => {
  let state;
  const Client = load('app/bilety/afiliacja/[id]/AffiliateSimulator.tsx', {
    '@/lib/affiliate': affiliate(),
    '@/lib/utils/polish': load('lib/utils/polish.ts'),
    '@/lib/api/client': {},
    'next/link': { default: 'a' },
    '@tanstack/react-query': { useQuery: () => ({ data: state }), useQueryClient: () => ({}), useMutation: () => ({}) },
  }).default;
  function display(status) {
    state = { status, partner_name: 'eBilet', host: 'ebilet.pl', original_url: null, event_id: 7,
      suggested_amount: '200.00', rate: '0.80', amount: '140.00', commission: '1.12', expires_at: '2027-01-01T10:00:00' };
    return renderToStaticMarkup(React.createElement(Client, { id: 'test' }));
  }
  const start = display('clicked');
  assert.match(start, /Symuluj zakup/);
  assert.match(start, /1,60/);
  const sold = display('sold');
  assert.doesNotMatch(sold, /Symuluj zakup/);
  assert.match(sold, /Symuluj zwrot/);
  assert.match(sold, /1,12/);
  const refunded = display('refunded');
  assert.match(refunded, /affiliate-commission">0,00/);
  assert.doesNotMatch(refunded, /Symuluj (zakup|zwrot)/);
  assert.doesNotMatch(display('expired'), /Symuluj (zakup|zwrot)|bez afiliacji/);
});
