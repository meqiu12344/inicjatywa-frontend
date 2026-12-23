const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');

function load(file, imports = {}) {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(js, { exports, require: name => imports[name] ?? require(name) });
  return exports;
}

const controls = load('src/app/bilety/TicketDocument.tsx');
test('brak wymogu, nazwa dokumentu i blokada po pierwszym zamówieniu', () => {
  for (const name of [undefined, null, 'Legitymacja studencka', 'A'.repeat(120)]) {
    assert.equal(controls.documentError(name), null);
  }
  for (const name of ['', '   ', '<img>', 'pierwszy\ndrugi', 'A'.repeat(121)]) {
    assert.ok(controls.documentError(name));
  }
  assert.equal(controls.documentLocked({ quantity_sold: 0, quantity_reserved: 0 }), false);
  for (const pool of [{ quantity_reserved: 1 }, { quantity_sold: 1 }, { document_locked: true }]) {
    assert.equal(controls.documentLocked(pool), true);
  }
});

test('organizator sam zaznacza dokument, może go usunąć do pierwszego zamówienia', async t => {
  const { window } = new JSDOM('<div id="root"></div>');
  const { document } = window;
  Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true });
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const root = createRoot(document.querySelector('#root'));
  t.after(() => { React.act(() => root.unmount()); window.close(); });
  const calls = [];
  const saved = { id: 8, name: 'Ulgowy', price: 10, max_per_order: 2, quantity_total: 20,
    quantity_sold: 0, quantity_reserved: 0, is_active: true, is_hidden: false,
    required_document: 'Legitymacja szkolna' };
  let expired = false;
  const page = load('src/app/bilety/organizator/zarzadzaj/[eventId]/page.tsx', {
    react: { ...React, use: params => params },
    'next/navigation': { useRouter: () => ({}) }, 'next/link': ({ prefetch, ...props }) => React.createElement('a', props),
    '@/app/bilety/TicketDocument': controls,
    '@/stores/authStore': { useAuthStore: () => ({ isAuthenticated: true, user: { id: 5 } }), useHydration: () => true },
    '@/lib/gate/useGateExpiry': { useGateExpiry: () => ({ expired, canSync: false }) },
    '@/lib/ticketSales': { canConfigureTickets: () => true, supportsTicketMode: () => false,
      warsawTime: () => null, MIN_NEW_TICKET_PRICE: 2 },
    '@/lib/api/client': { apiClient: {
      post: (url, data) => calls.push(['POST', data.required_document]),
      put: (url, data) => calls.push(['PUT', data.required_document]),
    } },
    '@tanstack/react-query': { useQueryClient: () => ({}),
      useQuery: () => ({ data: { checkout_mode: 'disabled', stripe_connected: true, ticket_types: [saved] } }),
      useMutation: options => ({ mutate: options.mutationFn }) },
    './saleWindow': { saleWindow: () => ({ values: {} }) },
    './TicketInventory': { PoolInventory: () => null }, '../../TicketFeePreview': { TicketFeePreview: () => null },
    '../../Settlement': {}, '../../Attendance': {},
  }).default;
  const render = () => React.act(() => root.render(React.createElement(page, { params: { eventId: '4' } })));
  const click = node => React.act(() => node.click());
  const fill = (node, value) => React.act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(node, value);
    node.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const submit = form => React.act(() => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
  await render();
  const entranceLinks = () => [...document.querySelectorAll('a[href*="/bramki"], a[href*="/skaner/"]')]
    .map(link => [link.getAttribute('href'), link.textContent.trim()]);
  const expected = [['/bilety/organizator/zarzadzaj/4/bramki', 'Obsługa wejść']];
  assert.deepEqual(entranceLinks(), expected);
  expired = true;
  await render();
  assert.deepEqual(entranceLinks(), expected);
  assert.match(document.body.textContent, /Historia wejść jest dostępna/);
  expired = false;
  await render();
  const create = document.querySelector('form');
  fill(create.querySelector('[placeholder="np. Standard"]'), 'Ulgowy');
  const toggle = create.querySelector('fieldset input[type=checkbox]');
  assert.equal(toggle.checked, false);
  submit(create);
  click(toggle);
  const input = create.querySelector('fieldset input[required]');
  assert.equal(input.maxLength, 120);
  fill(input, '   ');
  submit(create);
  assert.match(create.textContent, /Podaj rodzaj dokumentu/);
  fill(input, '  Legitymacja studencka  ');
  submit(create);
  assert.deepEqual(calls, [['POST', ''], ['POST', 'Legitymacja studencka']]);
  click([...document.querySelectorAll('button')].find(btn => btn.textContent.includes('Edytuj')));
  const edit = document.querySelectorAll('form')[1];
  assert.equal(edit.querySelector('fieldset input[required]').value, saved.required_document);
  click(edit.querySelector('fieldset input[type=checkbox]'));
  submit(edit);
  assert.deepEqual(calls.at(-1), ['PUT', '']);
  // A concurrent reservation arrived while an earlier local edit was still open.
  saved.document_locked = true;
  await render();
  assert.ok(edit.querySelector('fieldset').disabled);
  assert.equal(edit.querySelector('fieldset input[required]').value, saved.required_document);
  submit(edit);
  assert.deepEqual(calls.at(-1), ['PUT', 'Legitymacja szkolna']);
});
