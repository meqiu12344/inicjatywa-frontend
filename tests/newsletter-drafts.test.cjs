const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/app/admin/newsletter/page.tsx'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
}).outputText;

function list(query) {
  const drafts = [
    { id: 11, title: 'Zapowiedź', status: 'draft', editable: true },
    { id: 12, title: 'Pielgrzymka', status: 'draft', editable: true },
    { id: 13, title: 'Tygodnik', status: 'draft', editable: false },
  ];
  const deps = {
    react: { ...React, useState: initial => [initial === '' ? query : initial, () => {}] },
    '@/stores/authStore': { useAuthStore: () => ({ user: { is_staff: true, id: 1 } }) },
    '@/lib/api/client': {}, '@/lib/eventCalendar': {}, './Delivery': {},
    'next/link': { default: 'a' },
    '@tanstack/react-query': { useQuery: () => ({ data: { drafts } }) },
  };
  const mod = {};
  new Function('exports', 'require', code)(mod, key => deps[key] ?? require(key));
  return renderToStaticMarkup(React.createElement(mod.default));
}

test('wyszukiwanie po tytule prowadzi do właściwego szkicu', () => {
  const result = list('  PIELgRZY  ');
  assert.match(result, /Pielgrzymka/);
  assert.doesNotMatch(result, /Zapowiedź|Tygodnik/);
  assert.match(result, /href="\/admin\/newsletter\/12"/);
  assert.match(list('Brak tytułu'), /Brak pasujących szkiców/);
});

test('nieaktywne i niedostępne akcje szkiców nie pojawiają się w panelu', () => {
  const result = list('');
  assert.match(result, /href="\/admin\/newsletter\/11"/);
  assert.match(result, /href="\/admin\/newsletter\/12"/);
  assert.doesNotMatch(result, /href="\/admin\/newsletter\/13"/);
  assert.doesNotMatch(result, /lucide-trash|lucide-send/);
});
