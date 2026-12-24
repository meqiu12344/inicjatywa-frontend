const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const source = fs.readFileSync(path.join(__dirname, '../src/components/press/UsageReport.tsx'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2017 },
}).outputText;

function render(data, material = {}, user = { id: 8 }, component = 'UsageReport') {
  const stubs = {
    '@tanstack/react-query': { useQuery: () => ({ data }), useQueryClient: () => ({}) },
    '@/stores/authStore': { useAuthStore: select => select({ user }) },
    '@/lib/api/client': { apiClient: {} },
    '@/lib/api/press': { pressError: String },
    './UsageReport.module.css': { default: {} },
  };
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: name => stubs[name] ?? require(name) });
  return renderToStaticMarkup(React.createElement(module.exports[component], {
    targetId: 'test-usage',
    material: { id: 15, published: true, ...material },
  }));
}

test('links are optional, with a privacy notice and separate actions for broadcasts and publications', () => {
  const html = render({ reported: [] });
  assert.match(html, /Link trafi do raportu dla IK i organizatora/);
  assert.match(html, /Publiczny link do emisji/);
  assert.match(html, /Publiczny link do publikacji/);
  assert.equal((html.match(/type="url"/g) ?? []).length, 2);
  assert.match(html, /Zgłoś emisję/);
  assert.match(html, /Zgłoś publikację/);
  assert.doesNotMatch(html, /required|Cofnij zgłoszenie/);
});

test('a saved link is editable only on its own declaration and the two actions stay independent', () => {
  const url = 'https://redakcja.example.org/tekst';
  const html = render({ reported: ['publication'], links: { publication: url } });
  const [broadcast, publication] = html.split('</form>');
  assert.doesNotMatch(broadcast, /redakcja\.example\.org|Cofnij zgłoszenie/);
  assert.match(broadcast, /Zgłoś emisję/);
  assert.ok(publication.includes('value="' + url + '"'));
  assert.match(publication, /Publikacja zgłoszona/);
  assert.match(publication, /Cofnij zgłoszenie publikacji/);
});

test('no reporting form for staff, an unpublished material or an active embargo', () => {
  assert.equal(render(null, {}, { id: 1, is_staff: true }), '');
  assert.equal(render(null, { published: false }), '');
  assert.equal(render(null, { embargo_until: '2999-01-01T10:00:00Z' }), '');
});

test('skrót i formularz mają identyczne ograniczenia użytkownika, dostępu i embarga', () => {
  for (const [material, user] of [
    [{}, null],
    [{}, { id: 1, is_staff: true }],
    [{ audience: 'internal' }], [{ published: false }],
    [{ available_from: '2999-01-01T10:00:00Z' }],
    [{ license_expires_at: '2000-01-01T10:00:00Z' }],
    [{ embargo_mode: 'notice', embargo_until: '2999-01-01T10:00:00Z' }],
    [{ embargo_mode: 'block', embargo_until: '2999-01-01T10:00:00Z' }],
  ]) {
    assert.equal(render(null, material, user, 'UsageShortcut'), '');
    assert.equal(render(null, material, user), '');
  }
  assert.match(render(null, { embargo_until: '2000-01-01T00:00:00Z' }, undefined, 'UsageShortcut'), /Zgłoś publikację lub emisję/);
});
