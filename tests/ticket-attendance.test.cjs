const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const source = fs.readFileSync(path.join(__dirname, '../src/app/bilety/organizator/Attendance.tsx'), 'utf8');
const code = ts.transpileModule(source, {
  fileName: 'Attendance.tsx',
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const components = {};
vm.runInNewContext(code, { exports: components, require });

test('organizer sees separate buyer, order, ticket and admission counts', () => {
  const counts = { buyers: 1, orders: 1, tickets: 2, entries: 1, unused: 1 };
  const markup = renderToStaticMarkup(React.createElement(components.Attendance, { counts }));
  const shown = [...markup.matchAll(/<dt[^>]*>([^<]+)<\/dt><dd[^>]*>(\d+)<\/dd>/g)];
  assert.deepEqual(Object.fromEntries(shown.map(([, k, v]) => [k, Number(v)])), {
    'Kupujący': 1, 'Zamówienia': 1, 'Bilety': 2, 'Wejścia': 1, 'Niewykorzystane': 1,
  });
});
