const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadPage(route, fetch) {
  const filename = path.join(__dirname, '../src/app', route, 'page.tsx');
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const deps = {
    '@/lib/env': { getBackendUrl: () => 'https://test.invalid' },
    '@/lib/eventCalendar': { warsawToday: () => '2026-12-26' },
    '@/lib/searchFilters': { searchFiltersFromParams: () => ({}), searchFiltersKey: () => '' },
    './HomePageContent': { default: () => null },
    './OrganizersListClient': { default: () => null },
    './SearchPageClient': { default: () => null },
  };
  const page = {};
  vm.runInNewContext(code, {
    exports: page,
    require: name => deps[name] ?? require(name),
    fetch,
  }, { filename });
  return page.default;
}

test('HTML zamiast danych jednej sekcji nie zatrzymuje budowania strony głównej', async () => {
  const home = loadPage('', async url => {
    if (url.endsWith('/promoted/')) return new Response('<!DOCTYPE html><title>Spróbuj później</title>');
    if (url.endsWith('/classification/')) return Response.json({ fields: [{ id: 8 }] });
    if (url.endsWith('/gold/')) return new Response(null, { status: 503 });
    return Response.json([{ id: 7 }]);
  });
  const { props: { data } } = await home();
  assert.equal(data.promotedEvents.length, 0);
  assert.equal(data.goldEvents.length, 0);
  assert.equal(data.latestEvents[0].id, 7);
  assert.equal(data.classification[0].id, 8);
});

test('strony katalogowe obsługują HTML zwrócony z kodem 200', async () => {
  const html = async () => new Response('<!DOCTYPE html>');
  const organizers = await loadPage('organizatorzy', html)();
  assert.equal(organizers.props.initialData.results.length, 0);
  const search = await loadPage('szukaj', html)({ searchParams: Promise.resolve({}) });
  assert.equal(search.props.today, '2026-12-26');
  assert.equal(search.props.initialResults.results.length, 0);
  assert.equal(search.props.initialClassification.length, 0);
});
