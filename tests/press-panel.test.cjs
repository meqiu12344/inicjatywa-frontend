const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, stubs) {
  const source = fs.readFileSync(path.join(__dirname, '../src/components/press', file), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2017 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: name => stubs[name] ?? require(name) });
  return module.exports;
}

const label = text => () => text;
const pressFlags = { pressExtendedFeaturesEnabled: false, pressPartnerToolsEnabled: false };

function renderHub({ session, admin = false, flags = {}, query = '' }) {
  const { default: PressHub } = load('PressHub.tsx', {
    '@tanstack/react-query': { useQuery: () => ({ data: session, isPending: false, isError: false }) },
    '@/stores/authStore': { useHydration: () => true, useAuthStore: () => ({ user: { id: 7 }, isAuthenticated: true }) },
    '@/lib/api/client': { apiClient: {} },
    '@/lib/api/press': { pressError: String, ...pressFlags, ...flags },
    'next/link': { default: ({ children }) => React.createElement('a', null, children) },
    'next/navigation': { useSearchParams: () => new URLSearchParams(query) },
    './AccessApplication': { Application: label('WNIOSEK') },
    './MaterialLibrary': { Library: ({ mine, saved, partner }) => mine ? 'WŁASNE' : saved ? 'ZAPISANE' : partner ? 'LISTA PARTNERA' : 'LISTA' },
    './PartnerPreferences': { PartnerPreferences: label('PREFERENCJE') },
    './PressCalendar': { PressCalendar: label('KALENDARZ IK') },
    './PressReports': { PressReports: ({ scope }) => 'RAPORT-' + scope },
    './PressAdministration': { Administration: label('PANEL-ADMINA') },
    './PressFeedback': { Feedback: label('') },
    './WorkspacePanels': {
      Dashboard: label('PULPIT'), IntegrationsPanel: label('API'),
    },
    './press.css': {},
    './press-forms.css': {},
    './press-library.css': {},
  });
  return renderToStaticMarkup(React.createElement(PressHub, { admin }));
}

const journalist = { is_staff: false, can_submit: false, access: { status: 'approved' } };

test('szczegóły podają dostępność, embargo i licencję w czasie warszawskim', () => {
  const html = renderDetail({ material: {
    ...material, available_from: '2098-12-24T23:15:02Z', embargo_until: '2099-07-04T10:15:43Z',
    license_expires_at: '2099-12-04T10:30:13Z',
  } });
  assert.match(html, /25\.12\.2098, 00:15:02 \(Warszawa\)/);
  assert.match(html, /04\.07\.2099, 12:15:43 \(Warszawa\)/);
  assert.match(html, /04\.12\.2099, 11:30:13 \(Warszawa\)/);
});

test('approved journalist starts in the library with a separate saved list and preferences', () => {
  const html = renderHub({ session: journalist });
  for (const text of ['Biblioteka', 'LISTA PARTNERA', 'Zapisane', 'Powiadomienia i zainteresowania']) assert.ok(html.includes(text), text);
  for (const text of ['Pulpit', 'PREFERENCJE', 'Moje zgłoszenia', 'API i RSS', 'Media Alert', 'PANEL-ADMINA']) {
    assert.ok(!html.includes(text), text);
  }
});

test('calendar is available only to approved press accounts and staff', () => {
  const query = 'pressTab=calendar';
  for (const session of [journalist, { ...journalist, is_staff: true }]) {
    assert.match(renderHub({ session, query }), /KALENDARZ IK/);
  }
  for (const status of [null, 'pending', 'needs_info', 'suspended', 'rejected']) {
    const session = { is_staff: false, can_submit: true, access: status && { status } };
    assert.doesNotMatch(renderHub({ session, query }), /KALENDARZ IK|Kalendarz/);
  }
});

test('extended features remain independent of partner dashboard', () => {
  const html = renderHub({ session: journalist, flags: { pressExtendedFeaturesEnabled: true } });
  for (const text of ['Biblioteka', 'Oto Nadchodzi', 'Media Alert', 'API i RSS']) assert.ok(html.includes(text), text);
  assert.ok(!html.includes('Pulpit'));
});

test('dashboard stays optional and does not replace the library', () => {
  const html = renderHub({ session: journalist, flags: { pressPartnerToolsEnabled: true } });
  for (const text of ['Pulpit', 'Zapisane', 'Powiadomienia i zainteresowania', 'LISTA PARTNERA']) assert.ok(html.includes(text), text);
  assert.ok(!html.includes('Media Alert'));
});

test('links to settings, saved and organizer submissions respect the active role', () => {
  for (const [query, match] of [
    ['pressTab=preferences', 'PREFERENCJE'], ['pressTab=saved&material=4', 'ZAPISANE'],
    ['pressTab=mine&material=4', 'WŁASNE'], ['material=9', 'LISTA PARTNERA'],
  ]) {
    const html = renderHub({ session: { ...journalist, can_submit: true }, query });
    assert.ok(html.includes(match), query);
  }
  for (const session of [
    { ...journalist, is_staff: true }, { ...journalist, access: { status: 'suspended' } },
    { ...journalist, access: { status: 'pending' } },
  ]) {
    const html = renderHub({ session, query: 'pressTab=preferences' });
    assert.doesNotMatch(html, /PREFERENCJE|LISTA PARTNERA|Zapisane|Powiadomienia i zainteresowania/);
  }
});

test('organizer keeps own submissions and a person without access sees the application', () => {
  assert.ok(renderHub({ session: { ...journalist, can_submit: true } }).includes('Moje zgłoszenia'));
  const html = renderHub({ session: { is_staff: false, can_submit: false, access: null } });
  assert.ok(html.includes('WNIOSEK'));
  assert.ok(!html.includes('Biblioteka'));
});

test('report links select the requested role only for eligible users', () => {
  const organizer = { is_staff: false, can_submit: true, access: null };
  const both = { ...journalist, can_submit: true };
  for (const [tab, session, scope] of [
    ['stats', journalist, 'partner'], ['stats', both, 'partner'],
    ['reports', organizer, 'organizer'], ['reports', both, 'organizer'],
  ]) {
    const html = renderHub({ session, query: 'pressTab=' + tab });
    assert.ok(html.includes('RAPORT-' + scope));
    assert.equal(html.split('RAPORT-').length, 2);
  }
  for (const [tab, session] of [
    ['reports', journalist], ['reports', { ...organizer, is_staff: true }],
    ['stats', organizer], ['stats', { ...journalist, access: { status: 'suspended' } }],
  ]) {
    assert.doesNotMatch(renderHub({ session, query: 'pressTab=' + tab }), /RAPORT-/);
  }
});

test('staff have no e-mail opt-in in the partner view and keep the full administration panel', () => {
  const staff = { is_staff: true, can_submit: true, access: null };
  assert.ok(!renderHub({ session: staff }).includes('Powiadomienia i zainteresowania'));
  assert.ok(renderHub({ session: staff, admin: true }).includes('PANEL-ADMINA'));
  assert.ok(!renderHub({ session: journalist, admin: true }).includes('PANEL-ADMINA'));
});

const material = {
  id: 3, title: 'Komunikat', description: 'Opis', kind: 'release', event_title: null, author: 'Autor IK', credit: 'fot. IK',
  license: 'Do publikacji z podpisem', contact_email: 'press@example.com', workflow: 'published', allowed_media: [],
  rights_owner: '', source: '', embargo_until: null, embargo_mode: 'block', license_expires_at: null,
  attachments: [{ id: 9, original_name: 'brief.pdf', size: 2048, allowed_media: [], license_expires_at: null }],
};

function renderDetail(props) {
  const pressTime = load('../../lib/pressTime.ts', {});
  const upload = load('AttachmentUpload.tsx', {
    '@/lib/pressTime': pressTime,
    '@/lib/api/client': { apiClient: {} },
    '@/lib/api/press': { pressError: String },
    './PressFeedback': { Feedback: label('') },
    './WorkspacePanels': { RightsFields: label('') },
  });
  const { MaterialDetail } = load('MaterialDetail.tsx', {
    '@/lib/pressTime': pressTime,
    '@/lib/pressRadio': load('../../lib/pressRadio.ts', {}),
    '@/lib/api/client': { apiClient: {} },
    '@/lib/api/press': { pressError: String, ...pressFlags, pressKinds: { release: 'Komunikat' }, pressMedia: { radio: 'Radio' } },
    './AttachmentUpload': upload,
    './PartnerActions': { PartnerActions: label('DLA-PARTNERA') },
    './MaterialDetail.module.css': { default: {} },
    './UsageReport': { UsageReport: label('ZGŁOSZENIE'), UsageShortcut: label('SKRÓT-ZGŁOSZENIA') },
    './MediaPreview': { default: label('PODGLAD') },
    './PressFeedback': { Feedback: label('') },
    './WorkspacePanels': { AttachmentRights: label('PRAWA-PLIKU'), BookmarkPanel: label('NOTATKA'), WorkflowPanel: label('OBIEG') },
  });
  return renderToStaticMarkup(React.createElement(MaterialDetail, {
    material, admin: false, mine: false, partner: true, userId: 7, refresh() {}, close() {}, edit() {}, ...props,
  }));
}

test('journalist can preview, download and save but gets no editing controls', () => {
  const html = renderDetail();
  for (const text of ['Pobierz pakiet ZIP', 'Pobierz brief.pdf', 'PODGLAD', 'Podpis', 'fot. IK', 'DLA-PARTNERA']) assert.ok(html.includes(text), text);
  for (const text of ['Usuń', 'Edytuj materiał', 'Dodaj plik', 'NOTATKA', 'OBIEG', 'PRAWA-PLIKU']) assert.ok(!html.includes(text), text);
});

test('personal tools and usage reports are absent for staff, own submissions and non-partners', () => {
  for (const context of [{ admin: true }, { mine: true }, { partner: false }]) {
    assert.doesNotMatch(renderDetail(context), /DLA-PARTNERA|ZGŁOSZENIE|SKRÓT-ZGŁOSZENIA/);
  }
});

test('draft attachment tools close on submission and flag broken recordings by filename', () => {
  const attachments = [{ ...material.attachments[0], original_name: 'rozmowa.wav', audio_duration_ms: 0 }];
  const own = workflow => renderDetail({ mine: true, partner: false, material: { ...material, workflow, attachments } });
  for (const workflow of ['draft', 'rejected']) {
    const html = own(workflow);
    for (const label of ['rozmowa.wav', 'Nie można odczytać tego nagrania', 'Wymień plik', 'PODGLAD', 'Pobierz do sprawdzenia']) {
      assert.ok(html.includes(label), label);
    }
  }
  for (const workflow of ['review', 'approved', 'published', 'archived']) {
    assert.doesNotMatch(own(workflow), /Wymień plik|PODGLAD|Pobierz do sprawdzenia/);
  }
  assert.doesNotMatch(renderDetail(), /Wymień plik|Pobierz do sprawdzenia/);
});

test('administrator archives published materials before permanent removal', () => {
  const html = renderDetail({ admin: true });
  for (const text of ['Przenieś do archiwum', 'Usuń brief.pdf', 'Edytuj materiał', 'Dodaj plik', 'NOTATKA', 'OBIEG', 'PRAWA-PLIKU']) {
    assert.ok(html.includes(text), text);
  }
  assert.doesNotMatch(html, /Usuń materiał/);
  const staff = { admin: true, partner: false };
  assert.match(renderDetail({ ...staff, material: { ...material, workflow: 'archived' } }), /Usuń materiał/);
  assert.match(renderDetail({ ...staff, material: { ...material, workflow: 'draft' } }), /Usuń materiał/);
  assert.doesNotMatch(renderDetail({ ...staff, material: { ...material, workflow: 'draft', requires_archive: true } }), /Usuń materiał/);
});

test('download stays disabled for a journalist under a blocking embargo', () => {
  const embargoed = { ...material, embargo_until: new Date(Date.now() + 86400000).toISOString() };
  const html = renderDetail({ material: embargoed });
  assert.match(html, /<button disabled=""[^>]*>(?:(?!<\/button>).)*Pobierz pakiet ZIP/);
  assert.match(html, /<button disabled=""[^>]*aria-label="Pobierz brief.pdf"/);
});

test('radio text, the event and phone are available without enabling the extended features', () => {
  const html = renderDetail({ material: {
    ...material, contact_name: '', contact_phone: '+48 000 111 222', guest: 'Gość redakcji',
    event_title: 'Koncert', event_info: '21.07.2027, godz. 17:30 · Poznań', radio_short: 'Tekst krótki',
    radio_long: 'Tekst długi', transcript: 'Ukryta transkrypcja', urgent: true,
  } });
  for (const text of ['href="tel:+48000111222"', 'Gość redakcji', 'Koncert', '17:30 · Poznań', 'Tekst krótki',
                      'Tekst długi', 'Kopiuj tekst', 'ZGŁOSZENIE']) assert.ok(html.includes(text), text);
  assert.ok(html.indexOf('Pobierz pakiet ZIP') < html.indexOf('Tekst krótki'));
  assert.ok(!html.includes('Ukryta transkrypcja') && html.includes('Pilny materiał'));
});

test('MP3 is listed first with individual rights and attribution above the download action', () => {
  const sound = { ...material.attachments[0], id: 11, original_name: 'plik.MP3', license: 'Tylko do emisji',
                  allowed_media: ['radio'], credit: 'Podpis nadawcy' };
  const html = renderDetail({ material: { ...material, attachments: [...material.attachments, sound] } });
  assert.ok(html.includes('Nagrania MP3 (1) i prawa'));
  const audio = html.slice(html.indexOf('plik.MP3'), html.indexOf('Pobierz plik.MP3'));
  for (const text of ['Tylko do emisji', 'Podpis nadawcy', 'Radio']) assert.ok(audio.includes(text), text);
  assert.ok(html.indexOf('Pobierz plik.MP3') < html.indexOf('brief.pdf'));
});

test('editor and organizer must select file rights at upload, partners cannot upload', () => {
  for (const context of [{ admin: true }, { mine: true, material: { ...material, workflow: 'draft' } }]) {
    const html = renderDetail(context);
    assert.match(html, /<select name="rights_mode" required=""/);
    assert.match(html, /value="inherit"/);
    assert.match(html, /value="custom"/);
    assert.ok(!html.includes('ZGŁOSZENIE'));
  }
  assert.ok(!renderDetail().includes('rights_mode'));
});

test('ZIP explains omitted files and is unavailable if no license is still valid', () => {
  const expired = { ...material.attachments[0], id: 14, original_name: 'stare.mp3', license_expires_at: '2000-01-01T10:00:00Z' };
  const mixed = renderDetail({ material: { ...material, attachments: [...material.attachments, expired] } });
  assert.ok(mixed.includes('Pakiet ZIP pomija pliki'));
  assert.match(mixed, /<button disabled=""[^>]*aria-label="Pobierz stare.mp3"/);
  assert.doesNotMatch(mixed, /<button disabled=""[^>]*>(?:(?!<\/button>).)*Pobierz pakiet ZIP/);
  const all = renderDetail({ material: { ...material, attachments: [expired] } });
  assert.match(all, /<button disabled=""[^>]*>(?:(?!<\/button>).)*Pobierz pakiet ZIP/);
  assert.ok(all.includes('Pakiet jest niedostępny'));
});

function renderPartnerPanel(name, data) {
  const component = load(`${name}.tsx`, {
    '@tanstack/react-query': { useQuery: () => ({ data }), useQueryClient: () => ({}) },
    '@/lib/api/client': { apiClient: {} },
    '@/lib/api/press': {
      ...pressFlags, pressKinds: { audio: 'Audio', program: 'Oto Nadchodzi' },
      splitPressValues: text => text.split(',').map(s => s.trim()).filter(Boolean),
    },
    './PressFeedback': { Feedback: label('') },
    './PartnerTools.module.css': { default: {} },
    './PressLabels': load('PressLabels.tsx', {
      '@/lib/api/press': { splitPressValues: text => text.split(',').map(s => s.trim()).filter(Boolean) },
      './PartnerTools.module.css': { default: {} },
    }),
  })[name];
  return renderToStaticMarkup(React.createElement(component, { materialId: 3, userId: 7 }));
}

test('personal filters and suggestions are available with e-mail turned off', () => {
  const html = renderPartnerPanel('PartnerPreferences', {
    email_frequency: 'off', urgent_only: false, regions: ['Mazowsze'], topics: [],
    available_regions: ['Mazowsze', 'Śląsk'], available_topics: ['Kultura'], formats: ['audio'],
  });
  assert.match(html, /value="off" selected=""/);
  for (const value of ['immediate', 'daily', 'weekly', 'Mazowsze', 'Śląsk', 'Kultura', 'Audio', 'Zapisz ustawienia',
                       'Tylko pilne materiały w e-mailach i filtrze']) {
    assert.ok(html.includes(value), value);
  }
  assert.doesNotMatch(html, /Oto Nadchodzi/);
});

test('existing subscriptions keep their frequency and urgent filter', () => {
  const html = renderPartnerPanel('PartnerPreferences', {
    email_frequency: 'immediate', urgent_only: true, regions: [], topics: [], formats: [],
  });
  assert.match(html, /value="immediate" selected=""/);
  assert.match(html, /name="urgent_only" checked=""/);
  assert.match(html, /najwyżej raz na 5 minut/);
});

test('a saved private note is distinct from a request to contact the newsroom', () => {
  const before = renderPartnerPanel('PartnerActions', { saved: true, interested: false, note: 'Zadzwoń w piątek' });
  assert.ok(before.indexOf('nazwę Twojej redakcji i adres e-mail') >= 0);
  assert.ok(before.indexOf('nazwę Twojej redakcji i adres e-mail') < before.indexOf('Interesuje mnie ten temat'));
  assert.match(before, /Prywatna notatka/);
  const after = renderPartnerPanel('PartnerActions', { saved: true, interested: true, note: 'Zadzwoń w piątek' });
  assert.match(after, /Wycofaj zainteresowanie/);
  assert.match(after, /Zadzwoń w piątek/);
  assert.doesNotMatch(after, /Interesuje mnie ten temat/);
});
