const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, stubs) {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, {
    module, exports: module.exports, process: { env: {} }, URLSearchParams,
    require: name => stubs[name] ?? (/^(@\/|\.\/)/.test(name) ? {} : require(name)),
  });
  return module.exports;
}

function renderMap(hydrated, query) {
  const stubs = {
    'next/dynamic': { default: (_, options) => options.loading },
    '@/stores/authStore': { useHydration: () => hydrated, useAuthStore: selector => selector({}) },
    '@/lib/areaFilters': { defaultArea: { period: 'all', free: false, newest: false } },
    '@/lib/api/homeDiscovery': { radii: [10, 25, 50, 100] },
    '@/lib/api/eventMap': { useEventMap: () => query },
    '@/lib/api/initiative': { useInitiativeState: () => ({}) },
    '@/lib/api/client': { getErrorMessage: (_, message) => message },
    './map.module.css': { default: { canvas: 'canvas', preview: 'preview', mapArea: 'mapArea' } },
  };
  stubs['@/components/initiative/AreaControls'] = load('components/initiative/AreaControls.tsx', stubs);
  stubs['@/components/maps/events/EventExplorer'] = load('components/maps/events/EventExplorer.tsx', stubs);
  const MapPageClient = load('app/mapa/MapPageClient.tsx', stubs).default;
  return renderToStaticMarkup(React.createElement(MapPageClient));
}

test('Przed odczytem konta i podczas pobierania danych mapa zachowuje filtry i miejsce wyników', () => {
  const initial = renderMap(false, { isPending: true });
  const pending = renderMap(true, { isPending: true });
  for (const html of [initial, pending]) {
    assert.match(html, /aria-label="Miejscowość"/);
    assert.match(html, /aria-label="Termin"/);
    assert.match(html, /aria-label="Widok wydarzeń"/);
    assert.match(html, /class="[^"]*mapArea/);
    assert.match(html, /Szukam wydarzeń na mapie/);
    assert.doesNotMatch(html, /Brak wydarzeń/);
  }
  assert.equal(initial, pending);
});

test('Błąd odczytu mapy pozwala ponowić próbę i nie podaje pustej listy', () => {
  const html = renderMap(true, { isError: true });
  assert.match(html, /role="alert"/);
  assert.match(html, /Spróbuj ponownie/);
  assert.match(html, /class="[^"]*mapArea/);
  assert.doesNotMatch(html, /Brak wydarzeń/);
});

test('Prasa pokazuje publiczne powitanie i przyciski przed odczytem sesji bez ujawniania danych konta', () => {
  const PressHub = load('components/press/PressHub.tsx', {
    '@tanstack/react-query': { useQuery: config => { assert.equal(config.enabled, false); return {}; } },
    '@/stores/authStore': { useHydration: () => false, useAuthStore: () => ({ user: { id: 12 }, isAuthenticated: true }) },
    'next/link': { default: ({ children, href }) => React.createElement('a', { href }, children) },
    'next/navigation': { useSearchParams: () => { throw Error('Pełna strona nie powinna czekać na parametry URL.'); } },
  }).default;
  const html = renderToStaticMarkup(React.createElement(PressHub));
  for (const text of ['IK Media Hub', 'Dostęp dla mediów', 'Zaloguj się', 'Utwórz konto']) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /Panel redakcyjny|Sprawdzanie dostępu|Ładowanie/);
});

for (const [page, name] of [['logowanie', 'Zaloguj się'], ['rejestracja', 'Utwórz konto']]) {
  test('Strefa prasowa, ' + page + ' – formularz jest w HTML i pozostaje zablokowany do wczytania sesji', () => {
    const auth = load('components/press/PressAuth.tsx', {
      '@/hooks/useAuth': { useAuth: () => ({ isLoading: true, isAuthenticated: false }) },
      'next/navigation': { useRouter: () => ({}), useSearchParams: () => { throw Error('Brak danych adresu'); } },
      'next/link': { default: ({ children }) => children },
      'next/image': { default: () => null },
      'react-google-recaptcha': { default: () => null },
    });
    const Page = load('app/dla-mediow/' + page + '/page.tsx', { '@/components/press/PressAuth': auth }).default;
    const html = renderToStaticMarkup(React.createElement(Page));
    assert.ok(html.includes('<h1>' + name + '</h1>'));
    assert.match(html, /<fieldset[^>]* disabled=""/);
    assert.match(html, /type="password"/);
    assert.match(html, /name="email"/);
  });
}
