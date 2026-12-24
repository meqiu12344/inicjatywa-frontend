const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');

test('skróty kalendarza zachowują dzień, liczbę wydarzeń, adres i fokus', async t => {
  const { window } = new JSDOM('<div id="root"></div>', { url: 'https://example.invalid/kalendarz' });
  const { document } = window;
  Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true });
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const root = createRoot(document.getElementById('root'));
  t.after(async () => { await React.act(async () => root.unmount()); window.close(); });
  const scrolled = [];
  window.HTMLElement.prototype.scrollIntoView = function () { scrolled.push(this); };

  const source = file => path.join(__dirname, '../src/', file);
  function load(file, deps = {}) {
    const js = ts.transpileModule(fs.readFileSync(source(file), 'utf8'), {
      fileName: file, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const exports = {};
    vm.runInNewContext(js, { exports, document, window, URLSearchParams, require: name => deps[name] ?? require(name) });
    return exports;
  }

  const fixtures = Array.from({ length: 9 }, (_, i) => ({
    id: i + 1, title: 'Spotkanie ' + i, slug: 'spotkanie',
    start_date: '2027-01-' + (i ? '16' : '17') + 'T12:00:00+01:00',
  }));
  const full = fs.existsSync(source('lib/calendarMonth.ts'));
  const anchor = ({href, children}) => React.createElement('a', {href}, children);
  const Page = load('app/kalendarz/CalendarPageClient.tsx', {
    '@/components/account/AccountHeader': { AccountHeader: () => null, account: {} },
    '@/components/events/TrackedEventLink': { TrackedEventLink: anchor }, 'next/link': { default: anchor },
    '@/lib/eventUtils': { getPlaceLabel: () => '' }, '@/lib/returnContext': { useRestoreListingScroll() {} },
    '@/lib/utils/polish': load('lib/utils/polish.ts'), '@/lib/api/events': {},
    '@/lib/calendarMonth': full && load('lib/calendarMonth.ts'),
    '@/lib/eventCalendar': full && load('lib/eventCalendar.ts'),
    '@tanstack/react-query': { useQuery: ({queryKey}) => {
      const results = queryKey[2] === '2027-01' ? fixtures : [];
      return { data: full ? results : { results } };
    } },
  }).default;
  const click = el => React.act(async () => el.click());
  const day = n => [...document.querySelectorAll('button[aria-pressed]')].find(el => el.firstElementChild.textContent === String(n));
  const shortcut = () => document.querySelector('#calendar-grid button:not([aria-pressed])');
  const back = () => document.querySelector('[aria-controls="calendar-grid"]');
  await React.act(async () => root.render(React.createElement(Page, {initialMonth:'2027-01-01', initialDay:'2027-01-02', today:'2027-01-03'})));
  assert.equal(shortcut(), null);
  for (const [n, label, count] of [[16, 'Zobacz 8 wydarzeń', 8], [17, 'Zobacz 1 wydarzenie', 1]]) {
    await click(day(n));
    assert.equal(shortcut().textContent.trim(), label);
    assert.equal(window.location.search, '?month=2027-01&day=2027-01-' + n);
    await click(shortcut());
    assert.equal(document.activeElement.id, 'calendar-day');
    assert.equal(scrolled.at(-1), document.activeElement);
    assert.equal(document.querySelectorAll('#calendar-day a').length, count);
    await click(back());
    assert.equal(document.activeElement, day(n));
    assert.equal(scrolled.at(-1), day(n));
    assert.equal(day(n).getAttribute('aria-pressed'), 'true');
    assert.equal(window.location.search, '?month=2027-01&day=2027-01-' + n);
  }
  await click(day(20));
  assert.equal(shortcut(), null);
  await click(document.querySelector('[aria-label="Następny miesiąc"]'));
  assert.equal(shortcut(), null);
  await click(back());
  assert.equal(document.activeElement, document.querySelector('[aria-pressed="true"]'));
  assert.match(window.location.search, /month=2027-02&day=2027-02-/);
});
