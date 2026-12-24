const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src/lib', file + '.ts'), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', js)(exports, name => {
    assert.ok(Object.hasOwn(dependencies, name), name);
    return dependencies[name];
  });
  return exports;
}

const { signupLink, withRegistration, splitRegistration, registrationUrl } = load('eventRegistration');

test('An explicit registration link is preferred and can be edited without duplicating paragraphs', () => {
  const old = '<p>👉 Zapisy: <a href="http://www.bibliaofinansach.pl">www.bibliaofinansach.pl</a></p>';
  assert.equal(signupLink(old), 'http://www.bibliaofinansach.pl/');
  const url = "https://example.org/form?a=1&b='hello'";
  const html = withRegistration(old, url);
  assert.match(html, /&amp;b=/);
  assert.equal(signupLink(html), new URL(url).href);
  assert.deepEqual(splitRegistration(html), { description: old, url: new URL(url).href });
  assert.equal(withRegistration(html, url), html);
  const suffix = '<p><a href="https://example.com/">WIĘCEJ</a></p>';
  assert.equal(splitRegistration(html + suffix).description, old + suffix);
});

test('Do not promote arbitrary, ambiguous or unsafe links as a registration button', () => {
  const links = '<a href="https://a.org">Zapisy</a><a href="https://b.org">Zapisz się</a>';
  assert.equal(signupLink(links), '');
  assert.equal(signupLink('<a href="https://a.org">WIĘCEJ</a>'), '');
  for (const unsafe of ['javascript:alert(1)', '//a.org', 'https://a.org@b.org', 'https://a.org/" onclick="x', 'data:text/html,test']) {
    assert.equal(registrationUrl(unsafe), '');
    assert.equal(withRegistration('opis', unsafe), 'opis');
  }
  assert.equal(signupLink('<a href="javascript:alert(1)">Zapisy</a>'), '');
});
