const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, imports = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
    fileName: file,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => imports[name] ?? require(name) });
  return exports;
}

const { TicketFeePreview } = load('app/bilety/organizator/TicketFeePreview.tsx', {
  '@/lib/utils/polish': load('lib/utils/polish.ts'),
  '@/lib/ticketSales': { MIN_NEW_TICKET_PRICE: 2 },
});
const preview = (price, minimum) => renderToStaticMarkup(React.createElement(TicketFeePreview, {price, minimum}));

test('per-ticket estimate matches the server minimum and half-up rounding', () => {
  for (const [price, fee, remaining] of [
    ['2', '0,50', '1,50'], ['5.04', '0,50', '4,54'], ['5.05', '0,51', '4,54'],
    ['5,15', '0,52', '4,63'], ['100.00', '10,00', '90,00'],
  ]) {
    const markup = preview(price);
    const paid = Number(price.replace(',', '.')).toFixed(2).replace('.', ',');
    assert.ok(markup.includes('Cena dla kupującego · ' + paid));
    assert.ok(markup.includes('Prowizja IK · ' + fee));
    assert.ok(markup.includes('Dla organizatora przed opłatami Stripe · ' + remaining));
  }
});

test('do not promise proceeds for invalid prices, allow an unchanged legacy price', () => {
  for (const price of ['', '0.40', '1.99', '-10', '5.005', '1000000', 'NaN']) {
    assert.doesNotMatch(preview(price), /przed opłatami Stripe/);
  }
  assert.match(preview('1.50', 1.5), /przed opłatami Stripe · 1,00/);
});
