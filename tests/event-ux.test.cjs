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

test('The event header, recurring dates and sidebar show Polish time, independent of the browser zone', () => {
  const { eventStamp } = load('eventCalendar');
  const { warsawDate } = load('ticketTime');
  const source = fs.readFileSync(path.join(__dirname, '../src/app/wydarzenia/[slug]/EventPageClient.tsx'), 'utf8');
  assert.match(source, /eventStamp\(value\)\.time/);
  assert.match(source, /eventDate\(term.start, 'weekday'\)/);
  assert.doesNotMatch(source, /format\(date, 'HH:mm'\)/);
  for (const [value, date, time] of [
    ['2027-01-09T08:00:00Z', '9 stycznia 2027', '09:00'],
    ['2027-01-09T09:00:00', '9 stycznia 2027', '09:00'],
    ['2027-07-01T22:30:00Z', '2 lipca 2027', '00:30'],
    ['2027-03-28T01:15:00Z', '28 marca 2027', '03:15'],
  ]) {
    const stamp = eventStamp(value);
    assert.equal(stamp.time, time);
    assert.equal(warsawDate(new Date(stamp.day + 'T12:00:00Z')), date);
  }
});
