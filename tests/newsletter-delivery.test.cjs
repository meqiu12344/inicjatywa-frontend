const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const source = fs.readFileSync(path.join(__dirname, '../src/app/admin/newsletter/Delivery.tsx'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
}).outputText;

function load(mutation = {}, overrides = {}) {
  const deps = {
    '@/lib/api/client': {},
    '@tanstack/react-query': { useQueryClient: () => ({}), useMutation: () => mutation },
    ...overrides,
  };
  const mod = {};
  new Function('exports', 'require', code)(mod, key => deps[key] ?? require(key));
  return mod;
}

const sent = { id: 8, sent_count: 101, fail_count: 0, skipped_count: 0, total: 101, status: 'sent', retryable: false };
const failed = { ...sent, sent_count: 0, fail_count: 101, status: 'failed', retryable: true };
const partial = { ...sent, sent_count: 100, fail_count: 1, status: 'partial', retryable: true };
const render = (delivery, history = false, mutation = {}) =>
  renderToStaticMarkup(React.createElement(load(mutation).DeliveryPanel, { delivery, history }));

test('zero przyjętych wiadomości i częściowy wynik nie pokazują pełnego sukcesu', () => {
  for (const history of [false, true]) {
    const failure = render(failed, history);
    assert.match(failure, /Nie przekazano żadnej wiadomości/);
    assert.match(failure, /Przyjęte do wysyłki: 0 z 101 · Błędy: 101/);
    const mixed = render(partial, history);
    assert.match(mixed, /Częściowa wysyłka/);
    assert.match(mixed, /Przyjęte do wysyłki: 100 z 101 · Błędy: 1/);
    for (const html of [failure, mixed]) {
      assert.match(html, /Ponów tylko nieudane wysyłki/);
      assert.doesNotMatch(html, /Przekazano wszystkie/);
    }
  }
});

test('po wycofaniu zgód i po zakończeniu bez błędów nie proponuje ponowienia', () => {
  const skipped = { ...sent, sent_count: 0, skipped_count: 101, status: 'failed' };
  assert.match(render(skipped), /Nie przekazano żadnej wiadomości/);
  assert.match(render(skipped), /Pominięte: 101/);
  assert.match(render(sent), /Przekazano wszystkie wiadomości do wysyłki/);
  for (const item of [sent, skipped, { ...sent, sent_count: 100, skipped_count: 1 }, { ...partial, retryable: false }]) {
    assert.doesNotMatch(render(item), /Ponów tylko|dostarczono/i);
  }
});

test('starsza odpowiedź, błędna suma i ujemna liczba prób nie dają sukcesu ani ponowienia', () => {
  for (const item of [{ sent_count: 7 }, { ...sent, total: 100 }, { ...sent, fail_count: -1 }, { ...failed, status: 'sent' }]) {
    assert.match(render(item), /Nie udało się ustalić wyniku/);
    assert.doesNotMatch(render(item), /Przekazano wszystkie|Ponów tylko/);
  }
});

test('odświeżona historia ma pierwszeństwo przed historycznym wynikiem ponowienia', () => {
  assert.match(render(sent, true, { data: partial }), /Przekazano wszystkie/);
  assert.match(render(partial, false, { data: sent }), /Przekazano wszystkie/);
  assert.doesNotMatch(render({ ...partial, status: 'sending' }), /Ponów tylko/);
});

test('odrzucone sprawdzenie wcześniejszej próby nie odblokowuje nowej wysyłki', async () => {
  for (const request of [{ title: 'Zapowiedź', content: '<p>Koncert</p>' }, { retry_id: partial.id }, { draft_id: sent.id, version: 'a'.repeat(64) }]) {
    const calls = [];
    const mutation = { isError: false };
    const { useNewsletterSend } = load(mutation, {
      react: { useRef: current => ({ current }) },
      '@/lib/api/client': {
        getErrorMessage: () => 'Odmowa',
        post: async (_path, body) => {
          calls.push(body);
          if (calls.length === 1) throw new Error('timeout');
          if (calls.length === 2) throw { isAxiosError: true, response: { status: 429 } };
          return sent;
        },
      },
      '@tanstack/react-query': {
        useQueryClient: () => ({ invalidateQueries: async () => {} }),
        useMutation: options => ({
          ...mutation,
          mutate(variables) {
            mutation.variables = variables;
            mutation.settled = options.mutationFn(variables).then(
              data => Object.assign(mutation, { data, error: null, isError: false }),
              error => Object.assign(mutation, { error, isError: true }),
            ).finally(options.onSettled);
          },
        }),
      },
    });
    for (let n = 0; n < 3; n++) {
      const send = useNewsletterSend();
      assert.equal(send.uncertain, n > 0);
      send.submit(request);
      await mutation.settled;
    }
    assert.ok(calls[0].send_key);
    assert.deepEqual(calls, Array(3).fill({ ...request, send_key: calls[0].send_key }));
    assert.equal(useNewsletterSend().result, sent);
  }
});
