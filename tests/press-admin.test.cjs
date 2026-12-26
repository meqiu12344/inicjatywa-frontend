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
  vm.runInNewContext(code, { URLSearchParams, module, exports: module.exports, require: name => stubs[name] ?? require(name) });
  return module.exports;
}

const polish = load('lib/utils/polish.ts');
const feedback = load('components/press/PressFeedback.tsx', { '@/lib/utils/polish': polish });
const radio = load('lib/pressRadio.ts');
const pressTime = load('lib/pressTime.ts');

async function reviewApplications(results, query = '') {
  const calls = [];
  const press = load('lib/api/press.ts', { './client': {} });
  const { Administration } = load('components/press/PressAdministration.tsx', {
    'next/navigation': { useSearchParams: () => new URLSearchParams('pressTab=access' + query) },
    '@tanstack/react-query': {
      useQueryClient: () => ({}),
      useQuery: options => {
        if (!options.enabled) return { isPending: true };
        calls.push(options.queryFn());
        return { data: { count: results.length, results, next: null, previous: null } };
      },
    },
    '@/lib/api/client': { apiClient: { get: async (url, { params }) => ({ data: { url, ...params } }) } },
    '@/lib/api/press': press,
    '@/lib/pressTime': pressTime,
    './PressFeedback': feedback,
    './MaterialLibrary': {}, './WorkspacePanels': {}, './PressPilot': {}, './PressCalendar': {}, './PressReports': {}, './InterestsPanel': {},
    './EditorialMail': { EditorialMail: () => null },
    './AccessCorrections': load('components/press/AccessCorrections.tsx', {
      '@/lib/api/press': press, './AccessCorrections.module.css': { default: {} },
    }),
  });
  const html = renderToStaticMarkup(React.createElement(Administration, { userId: 7 }));
  return { html, calls: await Promise.all(calls) };
}

test('only pending requests on an updated backend can be returned for completion', async () => {
  const pending = { id: 8, status: 'pending', revision: 1 };
  const { html, calls } = await reviewApplications([pending]);
  assert.deepEqual(calls, [{ url: '/press/admin/access/', page: 1, status: 'pending' }]);
  assert.match(html, /Poproś o uzupełnienie/);
  assert.match(html, /<option value="needs_info">Do uzupełnienia/);
  const waiting = await reviewApplications([{
    ...pending, status: 'needs_info', decision_note: 'Proszę o podpisaną publikację',
  }]);
  assert.match(waiting.html, /Oczekiwanie na odpowiedź dziennikarza/);
  assert.match(waiting.html, /Proszę o podpisaną publikację/);
  assert.doesNotMatch(waiting.html, /Poproś o uzupełnienie|Zatwierdź|Odrzuć|Zapisz rodzaj medium/);
  const beforeMigration = await reviewApplications([{ id: 8, status: 'pending' }]);
  assert.doesNotMatch(beforeMigration.html, /Poproś o uzupełnienie/);
});

test('a link to a resubmitted application does not filter by status or display unrelated requests', async () => {
  const { html, calls } = await reviewApplications([
    { id: 4, status: 'pending', revision: 3, resubmitted: true, corrections: [{
      requested_at: '2026-10-12T10:00:00Z', fields: ['portfolio'], note: 'Prześlij link do artykułu',
      responded_at: '2026-10-12T10:30:00Z', changed_fields: ['portfolio'], response: 'Dodałem artykuł',
    }] },
    { id: 5, status: 'pending', full_name: 'Inny wnioskodawca' },
  ], '&application=4');
  assert.deepEqual(calls, [{ url: '/press/admin/access/', application: '4' }]);
  assert.match(html, /Lista wniosków/);
  assert.match(html, /Wniosek nr 4/);
  assert.match(html, /Uzupełniony/);
  assert.match(html, /Historia uzupełnień \(1\)/);
  assert.match(html, /Prześlij link do artykułu/);
  assert.match(html, /Zmienione pola · Link do publikacji/);
  assert.match(html, /Dodałem artykuł/);
  assert.match(html, /Zatwierdź/);
  assert.doesNotMatch(html, /Inny wnioskodawca|Wszystkie/);
  const invalid = await reviewApplications([], '&application=0');
  assert.deepEqual(invalid.calls, []);
  assert.match(invalid.html, /Nieprawidłowy numer wniosku/);
  const missing = await reviewApplications([], '&application=99');
  assert.match(missing.html, /Wniosek jest niedostępny/);
});

function render(component, props, data) {
  const source = ['MaterialEditor', 'InterestsPanel'].includes(component) ? component : 'WorkspacePanels';
  const panel = load(`components/press/${source}.tsx`, {
    '@tanstack/react-query': { useQuery: () => ({ data, isSuccess: true }), useQueryClient: () => ({}) },
    'next/link': { default: ({ children, href }) => React.createElement('a', { href }, children) },
    '@/stores/authStore': { useAuthStore: () => 1 },
    '@/lib/api/client': { apiClient: {} },
    '@/lib/api/press': {
      pressKinds: {}, pressWorkflow: { review: 'Do weryfikacji', rejected: 'Do poprawy' },
      pressExtendedFeaturesEnabled: false,
    },
    '@/lib/pressRadio': radio,
    '@/lib/pressTime': pressTime,
    '@/lib/utils/polish': polish,
    './PressFeedback': feedback,
    './InterestsPanel.module.css': { default: {} },
    './PressLabels': load('components/press/PressLabels.tsx', {
      '@/lib/api/press': { splitPressValues: text => text.split(',').map(s => s.trim()).filter(Boolean) },
      './PartnerTools.module.css': { default: {} },
    }),
    './WorkspacePanels': { RightsFields: () => null },
    './PressAudience': load('components/press/PressAudience.tsx', {
      '@tanstack/react-query': { useQuery: () => ({}) }, '@/lib/api/client': { apiClient: {} },
    }),
    './useMaterialGuard': load('components/press/useMaterialGuard.ts', {}),
  })[component];
  return renderToStaticMarkup(React.createElement(panel, { userId: 7, ...props }));
}

test('interest links use the material id, can be paged and expose only contact details', () => {
  const html = render('InterestsPanel', { page: 2 }, {
    count: 15, previous: '/first', next: null, results: [{
      id: 4, material_id: 37, material: 'Koncert', newsroom: 'Radio Testowe',
      email: 'redakcja@example.com', updated_at: '2026-10-12T10:00:00Z', note: 'Tylko do mojej wiadomości',
    }],
  });
  assert.match(html, /href="\/admin\/prasa\?material=37">Koncert/);
  assert.match(html, /Radio Testowe/);
  assert.match(html, /href="mailto:redakcja@example.com"/);
  assert.match(html, /Odśwież/);
  assert.match(html, /Strona 2 · 15/);
  assert.doesNotMatch(html, /Tylko do mojej wiadomości/);
});

test('staff sees a direct case link, contact history and assignment without private notes', () => {
  const item = {
    id: 400, case_id: 17, material_id: 37, material: 'Koncert', newsroom: 'Radio Testowe',
    email: 'redakcja@example.com', updated_at: '2026-10-12T10:00:00Z', note: 'Tylko do mojej wiadomości',
    owner: 'Ewa', owner_id: 7, status: 'contact', version: 2,
  };
  const list = render('InterestsPanel', { page: 1 }, { workflow: true, count: 1, results: [item] });
  assert.match(list, /pressTab=interests&amp;interest=17/);
  assert.match(list, /Przypisane do mnie/);
  assert.match(list, /Opiekun – Ewa/);
  const detail = render('InterestsPanel', { page: 1, caseId: '17' }, {
    ...item, editors: [{ id: 7, name: 'Ewa' }],
    history: [{ id: 1, status: 'contact', owner: 'Ewa', actor: 'Jan', created_at: item.updated_at }],
  });
  assert.match(detail, /Historia obsługi/);
  assert.match(detail, /W kontakcie/);
  assert.match(detail, /Jan/);
  assert.match(detail, /Ewa \(ja\)/);
  assert.doesNotMatch(list + detail, /Tylko do mojej wiadomości/);
});

test('the newsroom count is separate from the download and usage counts', () => {
  const html = render('Dashboard', { admin: true }, {
    file_formats: [], recent_downloads: [], downloads: 0, interested: 4, publications: 1,
  });
  assert.match(html, /Aktualne zgłoszenia zainteresowania<\/dt><dd>4<\/dd>/);
  assert.match(html, /Zgłoszone publikacje<\/span><strong>1<\/strong>/);
});

test('staff can keep private notes without sending interest on behalf of a newsroom', () => {
  const html = render('BookmarkPanel', { materialId: 15 }, { saved: true, note: 'Mój szkic' });
  assert.match(html, /Moja prywatna notatka/);
  assert.match(html, /Mój szkic/);
  assert.doesNotMatch(html, /interested|zainteresowanie tematem/);
});

test('organizer sees the latest correction above collapsed history, not a later edit note', () => {
  const html = render('WorkflowPanel', { admin: false, material: { id: 2, workflow: 'rejected' } }, [
    { id: 3, previous_status: 'rejected', status: 'rejected', note: 'Edycja materiału' },
    { id: 2, previous_status: 'review', status: 'rejected', note: 'Dodaj kontakt' },
    { id: 1, previous_status: 'review', status: 'rejected', note: 'Uzupełnij tytuł' },
  ]);
  const visible = html.split('<details>')[0];
  assert.match(visible, /Uwagi redakcji do poprawy/);
  assert.match(visible, /Dodaj kontakt/);
  assert.match(visible, /Przekaż do weryfikacji/);
  assert.doesNotMatch(visible, /Edycja materiału|Uzupełnij tytuł|Odeślij do poprawy/);
});

test('only staff can mark urgency or send a material back for corrections', () => {
  const material = { id: 2, workflow: 'review', urgent: true };
  const editor = render('MaterialEditor', { admin: true, material });
  assert.match(editor, /name="urgent" checked=""/);
  assert.doesNotMatch(editor, /name="youtube_url"/);
  assert.doesNotMatch(render('MaterialEditor', { admin: false, material }), /name="urgent"/);
  const staff = render('WorkflowPanel', { admin: true, material }, []);
  assert.match(staff, /Uzasadnienie decyzji/);
  assert.match(staff, /<button [^>]+disabled=""[^>]*>(?:(?!<\/button>).)*Odeślij do poprawy/);
  assert.doesNotMatch(render('WorkflowPanel', { admin: false, material }, []), /Odeślij do poprawy/);
});

function pilotMarkup(counts, rates = {}) {
  const keys = ['application', 'decision', 'receipt', 'declaration', 'waiting', 'correction'];
  const times = Object.fromEntries(keys.map(key => [key, { n: 0, median_seconds: null, max_seconds: null }]));
  const data = {
    generated_at: '2026-12-19T13:00:00+01:00', counts: {
      entered: 0, registered: 0, registration_applicants: 0, applied: 0, approved: 0,
      received: 0, declared: 0, legacy: 0, pending: 0, needs_info: 0, rejected: 0,
      suspended: 0, declaring: 0, received_materials: 0, declared_materials: 0, ...counts,
    },
    times, rates, media: [],
  };
  const { PressPilot } = load('components/press/PressPilot.tsx', {
    '@tanstack/react-query': { useQuery: options => {
      assert.deepEqual([...options.queryKey], ['press', 7, 'pilot', '/press/admin/pilot/']);
      return { data, isSuccess: true };
    } },
    '@/lib/api/client': {}, '@/lib/api/press': {}, './PressFeedback': feedback,
    './PressPilot.module.css': { default: {} },
  });
  return renderToStaticMarkup(React.createElement(PressPilot, { userId: 7 }));
}

test('an empty pilot offers a reset and CSV without inventing conversion or wait time', () => {
  const html = pilotMarkup({});
  assert.match(html, /Brak kont w tej grupie/);
  assert.match(html, /Wyczyść filtry/);
  assert.match(html, /Pobierz CSV/);
  assert.match(html, /Najdłużej —/);
  assert.doesNotMatch(html, /NaN|Infinity|>0%|0 s</);
});

test('older applicants do not inflate the tracked registration step', () => {
  const html = pilotMarkup({ entered: 8, registered: 4, registration_applicants: 1, applied: 5, legacy: 4, approved: 3 },
    { application: 25, approval: 60, receipt: 0 });
  assert.match(html, /25%/);
  assert.match(html, /60% wnioskujących/);
  assert.match(html, /Wnioski sprzed pomiaru czasu decyzji <b>4/);
  assert.match(html, /data-stage="applied".*?<strong>5</);
});
