const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, stubs = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2017 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: name => stubs[name] ?? require(name) });
  return module.exports;
}

const radio = load('lib/pressRadio.ts');

test('reading time ignores whitespace and punctuation but includes Polish names and numbers', () => {
  assert.equal(radio.radioSeconds(' \t—  ...\n'), 0);
  const text = '  Łódź –\n  koncert  w\u00a0Bielsku-Białej,  godz. 17:30. ';
  assert.equal(radio.radioReading(text).words, 6);
  assert.equal(radio.radioSeconds(text), 3);
});

test('radio slots use 150 words per minute and round up to a full second', () => {
  for (const [words, seconds] of [[0, 0], [1, 1], [75, 30], [76, 31], [150, 60], [151, 61]]) {
    assert.equal(radio.radioSeconds('słowo '.repeat(words)), seconds);
  }
});

function renderEditor(admin, material, options = {}) {
  const { MaterialEditor } = load('components/press/MaterialEditor.tsx', {
    '@tanstack/react-query': { useQuery: () => ({}) },
    '@/stores/authStore': { useAuthStore: () => 1 },
    '@/lib/api/client': { apiClient: {} },
    '@/lib/api/press': { pressKinds: {} },
    '@/lib/pressTime': load('lib/pressTime.ts'),
    '@/lib/pressRadio': radio,
    '@/lib/utils/polish': load('lib/utils/polish.ts'),
    './PressFeedback': { Feedback: () => null },
    './WorkspacePanels': { RightsFields: () => null },
    './PressAudience': load('components/press/PressAudience.tsx', {
      '@tanstack/react-query': { useQuery: () => ({}) }, '@/lib/api/client': { apiClient: {} },
    }),
    './useMaterialGuard': load('components/press/useMaterialGuard.ts', {}),
    './PressLabels': load('components/press/PressLabels.tsx', {
      '@/lib/api/press': { splitPressValues: text => text.split(',').map(s => s.trim()).filter(Boolean) },
      './PartnerTools.module.css': { default: {} },
    }),
  });
  return renderToStaticMarkup(React.createElement(MaterialEditor, { admin, material, ...options }));
}

test('saved scripts show distinct estimates, including guidance for a long script', () => {
  const html = renderEditor(true, { radio_short: 'To zapowiedź.', radio_long: 'tekst '.repeat(151) });
  assert.match(html, /2 słowa · ok\. 1 s/);
  assert.match(html, /151 słów · ok\. 61 s · o 1 słowo za dużo na 60 s/);
  assert.doesNotMatch(html, /przed przekazaniem materiału do weryfikacji/);
});

test('radio fields stay optional and the organizer sees the order of steps', () => {
  const html = renderEditor(false);
  assert.match(html, /<details class="press-editor-details">/);
  assert.match(html, /przed przekazaniem materiału do weryfikacji/);
  for (const name of ['radio_short', 'radio_long']) {
    assert.match(html, new RegExp(`<textarea [^>]*name="${name}"[^>]*></textarea>`));
    assert.doesNotMatch(html, new RegExp(`<textarea (?=[^>]*name="${name}")[^>]*required`));
  }
});

test('editor offers scoped comma-separated labels without case duplicates', () => {
  const html = renderEditor(true, { region: 'Śląsk, Mazowsze', topic: 'muzyka' },
    { regions: ['Śląsk', 'Małopolska'], topics: ['MUZYKA', 'Kultura'] });
  assert.match(html, /\+ Małopolska/);
  assert.match(html, /\+ Kultura/);
  assert.doesNotMatch(html, /\+ Śląsk|\+ MUZYKA/);
});
