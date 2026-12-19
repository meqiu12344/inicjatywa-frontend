const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

test('HTML zamiast danych jednej sekcji nie zatrzymuje budowania strony głównej', async () => {
  const filename = path.join(__dirname, '../src/app/page.tsx');
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const deps = {
    '@/lib/env': { getBackendUrl: () => 'https://test.invalid' },
    './HomePageContent': { default: () => null },
  };
  const page = {};
  vm.runInNewContext(code, {
    exports: page,
    require: name => deps[name] ?? require(name),
    fetch: async url => {
      if (url.endsWith('/promoted/')) return new Response('<!DOCTYPE html><title>Spróbuj później</title>');
      if (url.endsWith('/classification/')) return Response.json({ fields: [{ id: 8 }] });
      if (url.endsWith('/gold/')) return new Response(null, { status: 503 });
      return Response.json([{ id: 7 }]);
    },
  }, { filename });
  const { props: { data } } = await page.default();
  assert.equal(data.promotedEvents.length, 0);
  assert.equal(data.goldEvents.length, 0);
  assert.equal(data.latestEvents[0].id, 7);
  assert.equal(data.classification[0].id, 8);
});
