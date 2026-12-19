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

const polish = load('lib/utils/polish.ts');
const feedback = load('components/press/PressFeedback.tsx', { '@/lib/utils/polish': polish });
const radio = load('lib/pressRadio.ts');

function render(component, props, data) {
  const source = ['MaterialEditor', 'InterestsPanel'].includes(component) ? component : 'WorkspacePanels';
  const panel = load(`components/press/${source}.tsx`, {
    '@tanstack/react-query': { useQuery: () => ({ data, isSuccess: true }), useQueryClient: () => ({}) },
    'next/link': { default: ({ children, href }) => React.createElement('a', { href }, children) },
    '@/stores/authStore': { useAuthStore: () => 1 },
    '@/lib/api/client': { apiClient: {} },
    '@/lib/api/press': {
      pressKinds: {}, pressLocalDate: () => '', pressWorkflow: { review: 'Do weryfikacji', rejected: 'Do poprawy' },
      pressExtendedFeaturesEnabled: false,
    },
    '@/lib/pressRadio': radio,
    '@/lib/utils/polish': polish,
    './PressFeedback': feedback,
    './InterestsPanel.module.css': { default: {} },
    './PressLabels': load('components/press/PressLabels.tsx', {
      '@/lib/api/press': { splitPressValues: text => text.split(',').map(s => s.trim()).filter(Boolean) },
      './PartnerTools.module.css': { default: {} },
    }),
    './WorkspacePanels': { RightsFields: () => null },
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
