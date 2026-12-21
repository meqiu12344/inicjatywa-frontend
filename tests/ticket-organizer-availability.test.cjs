const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file) {
  const root = path.join(__dirname, '../src/app/bilety/organizator/zarzadzaj/[eventId]');
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    fileName: file,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require });
  return exports;
}

const { TicketInventory, PoolInventory } = load('TicketInventory.tsx');
const { OrderPages } = load('zamowienia/OrderPages.tsx');
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));

test('dostępność oddziela pulę całkowitą, sprzedaż i rezerwacje od bieżącego limitu', () => {
  const inventory = { total: 102, reserved: 3, sold: 7, available: 2 };
  const data = render(TicketInventory, { inventory, remaining: 5, checkout: true });
  assert.match(data, /Suma pul biletów<\/dt><dd[^>]*>102</);
  assert.match(data, /Sprzedane<\/dt><dd[^>]*>7</);
  assert.match(data, /Zarezerwowane<\/dt><dd[^>]*>3</);
  assert.match(data, /Dostępne teraz<\/dt><dd[^>]*>2</);
  assert.match(data, /Wspólny limit/);
  const closed = render(TicketInventory, { inventory, remaining: null, checkout: false });
  assert.doesNotMatch(closed, /Wspólny limit/);
  assert.match(closed, /Dostępne teraz<\/dt><dd[^>]*>0</);
});

test('niedostępna pula ma wyjaśnienie i nie promuje wolnych miejsc jako sprzedaży', () => {
  const pool = { quantity_total: 100, quantity_available: 92, quantity_sold: 5, quantity_reserved: 3,
    is_active: true, is_hidden: false, available_now: 0 };
  for (const [changes, text] of [
    [{ is_hidden: true }, 'Pula ukryta'], [{ is_active: false }, 'Pula wyłączona'],
    [{ sales_status: 'upcoming' }, 'jeszcze się nie rozpoczęła'],
    [{ sales_status: 'ended' }, 'Sprzedaż zakończona'],
  ]) {
    const data = render(PoolInventory, { pool: { ...pool, ...changes }, checkout: true });
    assert.ok(data.includes(text));
    assert.match(data, /Dostępne teraz<\/dt><dd[^>]*>0</);
    assert.doesNotMatch(data, />92</);
  }
});

test('nawigacja zamówień poprawnie liczy ostatnią stronę i kierunek przejścia', () => {
  const data = { total: 53, page_size: 25, page: 2, pages: 3 };
  const visits = [];
  const nav = OrderPages({ data, onPage: page => visits.push(page) });
  const [back, next] = nav.props.children[1].props.children;
  back.props.onClick();
  next.props.onClick();
  assert.deepEqual(visits, [1, 3]);
  assert.match(renderToStaticMarkup(nav), /26–50 z 53/);
  const last = render(OrderPages, { data: { ...data, page: 3 } });
  assert.match(last, /51–53 z 53/);
  assert.match(last, /disabled="">Następna/);
  assert.match(render(OrderPages, { data: { ...data, page: 1 } }), /disabled="">Poprzednia/);
  assert.equal(render(OrderPages, { data: { ...data, page: 1, total: 0, pages: 1 } }), '');
});
