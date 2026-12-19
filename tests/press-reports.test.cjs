const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const source = fs.readFileSync(path.join(__dirname, '../src/components/press/PressReports.tsx'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2017 },
}).outputText;
const empty = {
  downloads: 0, files: 0, packages: 0, radio_packages: 0, newsrooms: 0, interests: 0, publications: 0,
  broadcasts: 0, previews: 0, views: 0, plays: 0, events: 0, materials: 0,
};
const sample = {
  ...empty,
  downloads: 1, files: 3, packages: 1, radio_packages: 1, newsrooms: 1, publications: 1,
  materials: 1, events: 1, views: 2, interests: 1,
};
const usage = {
  kind: 'publication', title: 'Rodzinny koncert', newsroom: 'Redakcja Anny',
  created_at: '2026-06-01T22:30:00Z', publication_url: 'https://prasa.example/koncert',
};

function render(scope, report = {}, state = {}) {
  const data = {
    scope, totals: sample, events: [], materials: [], topics: [], kinds: [], media: [], newsrooms: [],
    usage: [], truncated: false, event_title: null, ...report,
  };
  const module = { exports: {} };
  let options;
  const stubs = {
    '@tanstack/react-query': { useQuery: config => {
      options = config;
      return { data, isSuccess: true, ...state };
    } },
    '@/lib/api/client': { apiClient: {} },
    '@/lib/api/press': { pressError: String },
    './PressFeedback': { Feedback: ({ error }) => error || null },
    './MaterialEditor': { EventSelector: () => 'WYBÓR WYDARZENIA' },
    './PressReports.module.css': { default: {} },
  };
  vm.runInNewContext(code, {
    module, exports: module.exports, require: name => stubs[name] ?? require(name), URL, URLSearchParams,
  });
  const html = renderToStaticMarkup(React.createElement(module.exports.PressReports, { scope, userId: 31 }));
  return { html, options };
}

test('admin report separates ZIP operations, files, saves and self-reported usage', () => {
  const { html, options } = render('admin', {
    totals: { ...sample, saves: 2 }, usage: [usage], events: [{ label: 'Koncert', ...sample }],
    newsrooms: [{ label: 'Redakcja z historii', ...sample }], truncated: true,
  });
  assert.deepEqual([...options.queryKey], ['press', 31, 'reports', 'admin', '/press/reports/?scope=admin']);
  assert.equal(options.gcTime, 0);
  assert.match(html, /data-metric="downloads"><dt>Próby pobrania<\/dt><dd>1</);
  assert.match(html, /data-metric="files"><dt>Pliki w próbach<\/dt><dd>3</);
  assert.match(html, /data-metric="saves"><dt>Zapisy<\/dt><dd>2</);
  assert.match(html, /Redakcja z historii/);
  assert.match(html, /Redakcja Anny/);
  assert.match(html, /02\.06\.2026/);
  assert.match(html, /Pełne wyniki znajdziesz w CSV/);
  assert.match(html, /Pobierz CSV/);
  assert.match(html, /Drukuj \/ PDF/);
});

test('organizer sees public links and media without newsroom identities or unrelated contact data', () => {
  const data = {
    media: [{ label: 'Telewizja', ...sample }], newsrooms: [{ label: 'Redakcja z historii', ...sample }],
    usage: [
      { ...usage, email: 'private@example.test' },
      { ...usage, publication_url: 'javascript:alert(1)' },
      { ...usage, publication_url: 'https://secret:secret@prasa.example/' },
    ],
  };
  const { html } = render('organizer', data);
  assert.match(html, /Telewizja/);
  assert.match(html, /href="https:\/\/prasa.example\/koncert" rel="noreferrer noopener/);
  assert.match(html, /WYBÓR WYDARZENIA/);
  assert.doesNotMatch(html, /Redakcja Anny|Redakcja z historii|private@|javascript:|secret|data-metric="saves"/);
});

test('partner view isolates user activity and does not display previous roles or controls', () => {
  const fields = {
    media: [{ label: 'Portal', ...sample }], newsrooms: [{ label: 'Redakcja z historii', ...sample }],
    usage: [usage], kinds: [{ label: 'Zdjęcia', ...sample }],
  };
  const { html } = render('partner', fields);
  assert.match(html, /Moje statystyki/);
  assert.match(html, /Zdjęcia/);
  assert.doesNotMatch(html, /Portal|Redakcja z historii|WYBÓR WYDARZENIA|Aktywne redakcje|Redakcja Anny|Zapisy/);
  for (const result of [
    render('partner', { ...fields, scope: 'admin' }),
    render('partner', fields, { isSuccess: false, isError: true, error: 'Błąd serwera' }),
  ]) assert.doesNotMatch(result.html, /Pobierz CSV|Rodzinny koncert|Redakcja Anny/);
});

test('empty scope has explicit zeroes without fabricated activity or chart rows', () => {
  const { html } = render('organizer', { totals: empty });
  assert.match(html, /Brak aktywności/);
  assert.match(html, /data-metric="downloads"><dt>Próby pobrania<\/dt><dd>0</);
  assert.doesNotMatch(html, /<table|NaN|Infinity|Nieokreślona redakcja/);
});

test('reports distinguish recorded history, reconstructed links and unresolved rows', () => {
  const { html } = render('admin', { inferred_history: true, unlinked_history: true });
  assert.match(html, /z chwili danej czynności/);
  assert.match(html, /starszych powiązań z wydarzeniami odtworzono/);
  assert.match(html, /bez powiązania z materiałem/);
  assert.doesNotMatch(render('partner').html, /starszych powiązań|bez powiązania z materiałem/);
  assert.match(render('organizer').html, /liczby zgłoszeń bez linków/);
});

test('reports separate one declaration per account from distinct materials and newsrooms', () => {
  const { html } = render('admin', { totals: {
    ...sample, publications: 1, broadcasts: 2, declared_materials: 1, declaring_newsrooms: 1,
    publication_materials: 1, publication_newsrooms: 1, broadcast_materials: 1, broadcast_newsrooms: 1,
  } });
  assert.match(html, /Deklaracje wykorzystania/);
  assert.match(html, /Powtórek nie liczymy/);
  assert.match(html, /Łącznie<\/th><td><span>Deklaracje<\/span>3<\/td><td><span>Różne materiały<\/span>1/);
  assert.doesNotMatch(html, /NaN/);
});

test('equal event titles carry a local date, venue and stable identity in the printable report', () => {
  const event = { label: 'Koncert kolęd', event_id: 135, event_city: 'Olsztyn', event_date: '2027-01-03' };
  const { html } = render('organizer', {
    event_title: event.label, event_id: event.event_id, event_city: event.event_city, event_date: event.event_date,
    events: [{ ...sample, ...event }, { ...sample, ...event, event_id: 136, event_city: 'Łódź' }],
    materials: [{ ...sample, label: 'Zapowiedź', material_id: 8 }],
    usage: [{ ...usage, ...event, material_id: 8 }],
  });
  assert.match(html, /Wydarzenie #135 · 03\.01\.2027 · Olsztyn/);
  assert.match(html, /Wydarzenie #136 · 03\.01\.2027 · Łódź/);
  assert.match(html, /Materiał #8 · Wydarzenie #135/);
  assert.match(html, /Zapowiedź<small[^>]*>Materiał #8/);
  const old = render('admin', { events: [{ ...sample, label: 'Starszy koncert', event_id: 15 }] }).html;
  assert.match(old, /Wydarzenie #15<\/small>/);
  assert.doesNotMatch(old, /Invalid Date|null|undefined/);
});
