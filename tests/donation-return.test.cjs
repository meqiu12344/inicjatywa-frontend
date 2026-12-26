// Rzeczywista strona potwierdzenia, bez połączenia z operatorem i bez zapisywania wpłaty.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const file = 'src/app/dotacje/dziekujemy/page.tsx';
const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const code = ts.transpileModule(source, {
  fileName: file,
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
}).outputText;
const params = 'donation_id=42&session_id=cs_test_example';
const reply = status => ({ donation_id: 42, amount: '50.00', status });
const form = /href="\/dotacje"/;

async function render(response, search = params) {
  let state, mount;
  const calls = [];
  const imports = {
    react: {
      ...React, useCallback: fn => fn, useEffect: effect => { mount = effect; },
      useState: initial => [state ?? initial, value => { state = value; }],
    },
    'next/navigation': { useSearchParams: () => new URLSearchParams(search) },
    'next/link': { default: props => React.createElement('a', props) },
    '@/components/account/LightPage': {
      account: {}, light: {},
      LightPage: ({ title, children }) => React.createElement('section', {}, React.createElement('h1', {}, title), children),
    },
    '@/lib/api/client': { getErrorMessage: error => error.message },
    '@/lib/api/payments': { paymentsApi: { confirmDonation: async (...args) => {
      calls.push(args);
      if (response instanceof Error) throw response;
      return response;
    } } },
  };
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => imports[name] ?? require(name) });
  const html = () => renderToStaticMarkup(React.createElement(exports.default));
  html();
  mount();
  await new Promise(resolve => setImmediate(resolve));
  return { html: html(), calls };
}

test('tylko końcowy failed pozwala wrócić do formularza darowizny', async () => {
  const { html } = await render(reply('failed'));
  assert.match(html, /Wpłata nie powiodła się/);
  assert.match(html, form);
  assert.match(html, /50,00\s*zł/);
  assert.doesNotMatch(html, /przetwarza|Dziękujemy|<button/);
});

test('pending pozwala wyłącznie sprawdzić istniejącą wpłatę', async () => {
  const { html, calls } = await render(reply('pending'));
  assert.match(html, /jeszcze się przetwarza/);
  assert.match(html, /Sprawdź ponownie/);
  assert.doesNotMatch(html, form);
  assert.deepEqual(calls, [['42', 'cs_test_example']]);
});

test('przerwane połączenie lub błędna odpowiedź nie rozstrzygają płatności', async () => {
  for (const response of [new Error('offline'), null, '<html>', reply('unknown'),
    { ...reply('paid'), donation_id: 43 }, { ...reply('failed'), amount: 'NaN' },
    { ...reply('paid'), amount: ['50.00'] }]) {
    const { html } = await render(response);
    assert.match(html, /Nie udało się sprawdzić statusu wpłaty/);
    assert.match(html, /Sprawdź ponownie/);
    assert.doesNotMatch(html, /Dziękujemy|przetwarza|Wpłata nie powiodła się/);
    assert.doesNotMatch(html, form);
  }
});

test('tylko odpowiedź paid ze zgodnym identyfikatorem potwierdza wpłatę', async () => {
  const { html } = await render(reply('paid'));
  assert.match(html, /Dziękujemy za wsparcie/);
  assert.match(html, /50,00\s*zł/);
  assert.match(html, /Wróć na stronę główną/);
  assert.doesNotMatch(html, /<button/);
  assert.doesNotMatch(html, form);
});

test('niepełny lub niejednoznaczny powrót nie odpytuje API i nie proponuje nowej wpłaty', async () => {
  for (const search of ['', 'donation_id=42', params + '&donation_id=43', params + '&session_id=cs_other']) {
    const { html, calls } = await render(reply('paid'), search);
    assert.equal(calls.length, 0);
    assert.match(html, /Otwórz pełny link/);
    assert.doesNotMatch(html, /<button|Dziękujemy/);
    assert.doesNotMatch(html, form);
  }
});

test('błędny paragon nie jest odmową i nie zachęca do wysłania kolejnej wpłaty', async () => {
  const missing = Object.assign(new Error('Nie znaleziono tej darowizny.'), {
    isAxiosError: true, response: { status: 404 },
  });
  const { html } = await render(missing);
  assert.match(html, /Nie znaleziono tej darowizny/);
  assert.doesNotMatch(html, /<button|Dziękujemy|Wpłata nie powiodła się/);
  assert.doesNotMatch(html, form);
});
