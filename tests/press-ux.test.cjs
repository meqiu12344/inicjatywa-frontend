// Real browser-facing forms and React Query, with synthetic records and an in-memory API only.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true, url: 'https://example.invalid/admin' });
const { window } = dom;
const { document } = window;
Object.assign(globalThis, { window, document });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: window.navigator });
window.HTMLElement.prototype.scrollIntoView = () => {};
const React = require('react');
const { createRoot } = require('react-dom/client');
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');
after(() => window.close());

function load(file, imports) {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const code = ts.transpileModule(source, { fileName: file, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports, window, document, URLSearchParams, Blob, FormData: window.FormData,
    HTMLElement: window.HTMLElement, Element: window.Element,
    HTMLDetailsElement: window.HTMLDetailsElement, HTMLInputElement: window.HTMLInputElement, AbortController,
    require: name => imports[name] ?? require(name),
  });
  return exports;
}

const apiClient = {};
const mocks = {
  '@/lib/api/client': { apiClient },
  '@/lib/api/press': load('lib/api/press.ts', { './client': { apiClient } }),
  '@/lib/pressTime': load('lib/pressTime.ts', {}),
  '@/lib/utils/polish': load('lib/utils/polish.ts', {}),
  '@/stores/authStore': { useAuthStore: () => 1 },
  '@/lib/pressRadio': { radioReading: () => ({ words: 0, seconds: 0 }), RADIO_WORDS_PER_MINUTE: 120 },
  'next/navigation': { useSearchParams: () => new URLSearchParams() },
  './AccessCorrections.module.css': {},
  './AccessCorrections': { CorrectionHistory: () => null },
  './MaterialLibrary': { clearMaterialSelection() {} },
  './PartnerTools.module.css': {},
  './EditorialMail': { EditorialMail: () => null },
  './PressReports': {}, './PressCalendar': {}, './PressPilot': {}, './InterestsPanel': {},
};
const press = file => load('components/press/' + file + '.tsx', mocks);
mocks['./PressLabels'] = press('PressLabels');
mocks['./PressFeedback'] = press('PressFeedback');
mocks['./PressAudience'] = press('PressAudience');
mocks['./useMaterialGuard'] = load('components/press/useMaterialGuard.ts', mocks);
const { WorkflowPanel, RightsFields, AttachmentRights } = press('WorkspacePanels');
mocks['./WorkspacePanels'] = { Dashboard: () => null, RightsFields };
const { MaterialEditor } = press('MaterialEditor');
const { Application } = press('AccessApplication');
const { Administration } = press('PressAdministration');
const host = document.getElementById('root');
const find = selector => host.querySelector(selector);
const button = label => [...host.querySelectorAll('button')].find(el => el.textContent.trim() === label);
const submit = () => find('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
const beforeUnload = () => window.dispatchEvent(new window.Event('beforeunload', { cancelable: true }));
function change(el, value) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
  el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
}
function mount(t, Component, props) {
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  t.after(() => {
    root.unmount();
    client.clear();
    for (const key of Object.keys(apiClient)) delete apiClient[key];
    assert.equal(beforeUnload(), true);
  });
  root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Component, props)));
}
async function waitFor(check) {
  for (let i = 0; i < 250; i++) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail('Nieoczekiwany stan formularza. ' + host.textContent);
}

test('wniosek wskazuje po polsku pierwsze błędne pole w kolejności formularza', async t => {
  apiClient.post = async () => {
    throw { isAxiosError: true, response: { status: 400, data: {
      motivation: ['This field may not be blank.'], portfolio: ['Enter a valid URL.'],
    } } };
  };
  mount(t, Application, { access: null });
  await waitFor(() => find('[name=portfolio]'));
  change(find('[name=newsroom]'), 'Radio Testowe');
  submit();
  await waitFor(() => find('[aria-invalid=true]'));
  const portfolio = find('[name=portfolio]');
  assert.equal(document.activeElement, portfolio);
  assert.equal(find('[name=newsroom]').value, 'Radio Testowe');
  assert.match(find('.press-error').textContent, /Link do publikacji/);
  assert.match(document.getElementById(portfolio.getAttribute('aria-describedby')).textContent, /poprawny adres strony/);
  assert.match(host.textContent, /Uzupełnij to pole/);
  assert.doesNotMatch(host.textContent, /portfolio:|motivation:|Enter a valid URL/);
  change(portfolio, 'https://test.invalid');
  await waitFor(() => !portfolio.hasAttribute('aria-invalid'));
  assert.equal(find('[name=motivation]').getAttribute('aria-invalid'), 'true');
});

for (const mode of ['pełny zapis', 'błąd zapisu medium', 'błąd zatwierdzenia', 'starsze API']) {
  test('wniosek partnera — ' + mode, async t => {
    const calls = [];
    const legacy = mode === 'starsze API';
    let access = { id: 11, user_id: 887, newsroom: 'Próba', full_name: 'Autor', status: 'pending',
      ...(legacy ? {} : { medium: 'portal', revision: 5 }) };
    apiClient.get = async () => {
      calls.push('get');
      return { data: { results: access.status === 'pending' ? [access] : [], count: 1 } };
    };
    apiClient.patch = async (url, body) => {
      calls.push({ url, ...body });
      if (mode === 'błąd zapisu medium') throw new Error('test');
      access = { ...access, medium: body.medium, revision: 6 };
      return { data: access };
    };
    apiClient.post = async (url, body) => {
      calls.push({ url, ...body });
      if (mode === 'błąd zatwierdzenia') throw new Error('test');
      access = { ...access, status: 'approved' };
      return { data: { notification_sent: true } };
    };
    mount(t, Administration, { userId: 7 });
    await waitFor(() => button('Partnerzy'));
    button('Partnerzy').click();
    await waitFor(() => button('Zatwierdź'));
    if (!legacy) {
      change(find('[name=medium]'), 'radio');
      await waitFor(() => button('Zapisz i zatwierdź'));
    }
    button(legacy ? 'Zatwierdź' : 'Zapisz i zatwierdź').click();
    if (mode === 'błąd zapisu medium') {
      await waitFor(() => find('[role=alert]'));
      assert.equal(calls.length, 2);
      assert.equal(access.medium, 'portal');
      assert.equal(access.status, 'pending');
    } else {
      await waitFor(() => calls.at(-1) === 'get' && calls.length > 1);
      const decision = calls.at(-2);
      assert.equal(decision.status, 'approved');
      assert.equal(decision.url, '/press/admin/access/11/decision/');
      assert.equal(decision.revision, legacy ? undefined : 6);
      if (mode === 'błąd zatwierdzenia') {
        await waitFor(() => button('Zatwierdź') && find('[role=alert]'));
        assert.match(host.textContent, /Zapisano rodzaj medium.*Sprawdź aktualny status/);
        assert.equal(access.status, 'pending');
        assert.equal(find('[name=medium]').value, 'radio');
      } else {
        assert.equal(access.status, 'approved');
      }
    }
    if (legacy) assert.equal(calls.length, 3);
    else assert.deepEqual(calls[1], { url: '/press/admin/access/11/medium/', medium: 'radio', revision: 5 });
  });
}

function partners(url, { params }) {
  assert.equal(url, '/press/admin/access/');
  assert.equal(params.status, 'approved');
  return { data: params.page === 1 ? { next: 'page-2', results: [
    { id: 5, user_id: 8981, newsroom: 'Radio Próbne', full_name: 'Autor', status: 'approved' },
    { id: 7, user_id: 7782, newsroom: 'Niezatwierdzona', status: 'pending' },
  ] } : { next: null, results: [{ id: 9, user_id: 7799, newsroom: 'Portal Testowy', status: 'approved' }] } };
}
const group = '[role=group][aria-label="Zatwierdzone redakcje"]';

for (const zone of ['Europe/Warsaw', 'America/New_York']) {
  test('edycja tytułu zachowuje wszystkie terminy z sekundami i strefą — ' + zone, async t => {
    const previous = process.env.TZ;
    process.env.TZ = zone;
    t.after(() => {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    });
    const dates = {
      available_from: '2026-12-24T11:15:45.123456Z',
      embargo_until: '2027-10-31T02:30:00+02:00',
      license_expires_at: '2028-07-01T22:30:12Z',
    };
    const payloads = [];
    let completed = 0;
    apiClient.patch = async (url, body) => { payloads.push(body); return { data: { id: 8 } }; };
    mount(t, MaterialEditor, {
      material: { ...dates, id: 8, title: 'Pierwotny' }, admin: false, onClose() {}, onDone() { completed++; },
    });
    await waitFor(() => find('[name=license_expires_at]'));
    for (const [name, expected] of Object.entries({
      available_from: '2026-12-24T12:15:45', embargo_until: '2027-10-31T02:30', license_expires_at: '2028-07-02T00:30:12',
    })) {
      const field = find('[name=' + name + ']');
      assert.equal(field.step, '1');
      assert.equal(field.value.replace(/\.000$/, ''), expected);
      assert.match(field.parentElement.textContent, /Warszawie/);
    }
    change(find('[name=title]'), 'Zmieniony tytuł');
    submit();
    await waitFor(() => completed === 1 && button('Zapisz materiał'));
    assert.equal(payloads[0].title, 'Zmieniony tytuł');
    for (const [name, date] of Object.entries(dates)) assert.equal(payloads[0][name], date);

    change(find('[name=available_from]'), '2026-12-24T12:00');
    change(find('[name=embargo_until]'), '');
    change(find('[name=license_expires_at]'), '2027-07-21T12:00');
    submit();
    await waitFor(() => completed === 2);
    assert.equal(payloads[1].available_from, '2026-12-24T11:00:00.000Z');
    assert.equal(payloads[1].embargo_until, null);
    assert.equal(payloads[1].license_expires_at, '2027-07-21T10:00:00.000Z');
  });
}

test('kalendarz redakcji pokazuje udostępnienie i koniec embarga w czasie warszawskim wraz z sekundami', async t => {
  const { PressCalendar } = load('components/press/PressCalendar.tsx', {
    ...mocks, './PressCalendar.module.css': {},
    'next/navigation': { useSearchParams: () => new URLSearchParams('month=2026-12') },
  });
  const materials = [{ id: 8, published: true, title: 'Komunikat' }];
  apiClient.get = async () => ({ data: { month: '2026-12', today: '2026-12-01', entries: [
    { kind: 'publication', at: '2026-12-23T23:15:45Z', day: '2026-12-24', materials },
    { kind: 'embargo', at: '2026-12-24T11:30:00Z', day: '2026-12-24', materials },
  ] } });
  mount(t, PressCalendar, { userId: 7 });
  await waitFor(() => find('article[data-kind=embargo] time'));
  assert.equal(find('article[data-kind=publication] time').textContent, '00:15:45');
  assert.equal(find('article[data-kind=embargo] time').textContent, '12:30');
});

test('zmiana czasu w Warszawie nie przesuwa godzin ani nie wysyła niejednoznacznych terminów', async t => {
  let submitted = 0;
  apiClient.post = async () => { submitted++; return { data: { id: 1 } }; };
  mount(t, MaterialEditor, { admin: false, onDone() {}, onClose() {} });
  await waitFor(() => find('[name=embargo_until]'));
  const field = find('[name=embargo_until]');
  for (const [wall, reason] of [['2027-03-28T02:30', 'nie istnieje'], ['2027-10-31T02:30', 'występuje dwukrotnie']]) {
    change(field, wall);
    submit();
    await waitFor(() => find('[role=alert]')?.textContent.includes(reason));
    assert.match(find('[role=alert]').textContent, /Embargo do/);
    assert.equal(field.value, wall);
    assert.equal(submitted, 0);
  }
  change(field, '2027-10-31T03:30');
  submit();
  await waitFor(() => submitted === 1);
});

test('prawa załącznika zachowują czas, obsługują wyczyszczenie daty i sprawdzają zmianę czasu', async t => {
  const payloads = [];
  apiClient.patch = async (url, body) => { payloads.push(body); };
  const attachment = { id: 3, license_expires_at: '2027-10-31T02:05:46+02:00' };
  mount(t, AttachmentRights, { attachment, refresh() {} });
  await waitFor(() => find('[name=license_expires_at]'));
  submit();
  await waitFor(() => find('[role=status]'));
  assert.equal(payloads[0].license_expires_at, attachment.license_expires_at);
  change(find('[name=license_expires_at]'), '2027-03-28T02:25');
  submit();
  await waitFor(() => find('[role=alert]'));
  assert.match(find('[role=alert]').textContent, /Wygaśnięcie licencji/);
  assert.equal(payloads.length, 1);
  change(find('[name=license_expires_at]'), '');
  submit();
  await waitFor(() => payloads.length === 2);
  assert.equal(payloads[1].license_expires_at, null);
});

test('edycja wybiera zatwierdzone redakcje ze wszystkich stron i zapisuje właściwe konta', async t => {
  let payload;
  let closed = 0;
  let confirmed = 0;
  let switched = false;
  window.confirm = () => { confirmed++; return false; };
  apiClient.get = partners;
  apiClient.post = async (url, body) => { payload = body; return { data: { id: 10 } }; };
  mount(t, () => React.createElement(React.Fragment, null,
    React.createElement('nav', { className: 'press-sidebar' },
      React.createElement('button', { onClick: () => { switched = true; } }, 'Inna karta')),
    React.createElement(MaterialEditor, { admin: true, onClose: () => { closed++; }, onDone() {} }),
  ));
  await waitFor(() => find('[name=audience]'));
  assert.equal(beforeUnload(), true);
  change(find('[name=audience]'), 'selected');
  await waitFor(() => find(group + ' input'));
  assert.doesNotMatch(host.textContent, /ID kont|8981|7799|Niezatwierdzona/);
  assert.match(host.textContent, /Radio Próbne/);
  assert.match(host.textContent, /Portal Testowy/);
  submit();
  assert.equal(payload, undefined);
  const search = find('input[type=search]:not(.press-event-selector *)');
  change(search, 'portal');
  await waitFor(() => find(group).querySelectorAll('input').length === 1);
  find(group + ' input').click();
  await waitFor(() => host.textContent.includes('Odbiorcy po publikacji (1)'));
  change(search, 'próbne');
  await waitFor(() => find(group).textContent.includes('Radio Próbne'));
  find(group + ' input').click();
  await waitFor(() => host.textContent.includes('Odbiorcy po publikacji (2)'));
  change(find('[name=title]'), 'Mój szkic');
  assert.equal(beforeUnload(), false);
  find('[aria-label="Zamknij edycję"]').click();
  button('Inna karta').click();
  assert.equal(confirmed, 2);
  assert.equal(switched, false);
  assert.equal(closed, 0);
  submit();
  await waitFor(() => closed === 1);
  assert.equal(payload.audience, 'selected');
  assert.equal(payload.title, 'Mój szkic');
  assert.deepEqual(Array.from(payload.selected_partners).sort(), [7799, 8981]);
});

test('publikacja czeka na sprawdzenie nazw i blokuje nieaktualnych odbiorców', async t => {
  let failed = false;
  let sent = 0;
  apiClient.get = async (url, args) => {
    if (url.endsWith('workflow/')) return { data: [] };
    if (!failed) { failed = true; throw Error('offline'); }
    return partners(url, args);
  };
  apiClient.post = async () => { sent++; };
  mount(t, WorkflowPanel, {
    admin: true, userId: 1, material: { id: 1, workflow: 'approved', audience: 'selected', selected_partners: [8981, 7782] },
  });
  const publish = () => button('Opublikuj') || button('Opublikowany');
  await waitFor(() => button('Spróbuj ponownie'));
  assert.equal(publish().disabled, true);
  button('Spróbuj ponownie').click();
  await waitFor(() => host.textContent.includes('nie ma już dostępu'));
  assert.match(host.textContent, /Radio Próbne/);
  assert.doesNotMatch(host.textContent, /Niezatwierdzona|8981|7782/);
  publish().click();
  assert.equal(sent, 0);
});

const regions = ['Mazowsze', 'Śląsk', 'Lubuskie', 'Łódź', 'Pomorze', 'Podlasie', 'Małopolska', 'MAŁOPOLSKA'];
const topics = ['Kultura', 'Muzyka', 'Sport'];
test('edytor filtruje przed przycięciem listy, zastępuje fragment i pozwala usunąć wybór', async t => {
  let payload;
  apiClient.post = async (_url, body) => { payload = body; return { data: { id: 8 } }; };
  mount(t, MaterialEditor, { admin: true, topics, regions, onClose() {}, onDone() {} });
  await waitFor(() => button('+ Mazowsze'));
  const region = find('[name=region]');
  const topic = find('[name=topic]');
  assert.equal(button('+ Małopolska'), undefined);
  change(region, 'mało');
  await waitFor(() => button('+ Małopolska'));
  assert.equal(button('+ MAŁOPOLSKA'), undefined);
  assert.equal(button('+ Mazowsze'), undefined);
  button('+ Małopolska').click();
  await waitFor(() => region.value === 'Małopolska');
  change(topic, 'UZY');
  await waitFor(() => button('+ Muzyka'));
  button('+ Muzyka').click();
  await waitFor(() => topic.value === 'Muzyka');
  find('[aria-label="Usuń Muzyka"]').click();
  await waitFor(() => topic.value === '');
  assert.equal(document.activeElement, topic);
  assert.equal(payload, undefined);
  submit();
  await waitFor(() => payload);
  assert.equal(payload.region, 'Małopolska');
  assert.equal(payload.topic, '');
});

test('ustawienia zachowują poprzednie etykiety, zapisują tylko pełne nazwy i odświeżają stan po usunięciu', async t => {
  const values = {
    regions: ['Śląsk'], topics: [], available_regions: regions, available_topics: topics,
    formats: [], email_frequency: 'off', urgent_only: false,
  };
  let saved;
  apiClient.get = async () => ({ data: values });
  apiClient.put = async (_url, body) => { saved = body; return { data: { ...values, ...body } }; };
  mount(t, press('PartnerPreferences').PartnerPreferences, { userId: 7 });
  await waitFor(() => button('+ Mazowsze'));
  const regionsInput = find('[name=regions]');
  change(regionsInput, 'Śląsk, malo');
  await waitFor(() => button('+ Małopolska'));
  button('+ Małopolska').click();
  await waitFor(() => regionsInput.value === 'Śląsk, Małopolska');
  assert.equal(button('+ Śląsk'), undefined);
  button('+ Mazowsze').click();
  await waitFor(() => regionsInput.value === 'Śląsk, Małopolska, Mazowsze');
  change(find('[name=topics]'), 'Moja nazwa, kult');
  await waitFor(() => button('+ Kultura'));
  button('+ Kultura').click();
  await waitFor(() => find('[name=topics]').value === 'Moja nazwa, Kultura');
  assert.equal(saved, undefined);
  submit();
  await waitFor(() => host.textContent.includes('Ustawienia zapisane.'));
  assert.deepEqual(Array.from(saved.regions), ['Śląsk', 'Małopolska', 'Mazowsze']);
  assert.deepEqual(Array.from(saved.topics), ['Moja nazwa', 'Kultura']);
  find('[aria-label="Usuń Małopolska"]').click();
  await waitFor(() => regionsInput.value === 'Śląsk, Mazowsze');
  assert.doesNotMatch(host.textContent, /Ustawienia zapisane/);
});

test('pobranie i przejście do formularza nie zgłaszają użycia, potwierdzenie wymaga oddzielnej decyzji', async t => {
  const downloads = [];
  const usage = [];
  const imports = {
    ...mocks,
    '@/stores/authStore': { useAuthStore: select => select({ user: { id: 7 } }) },
    '@/lib/api/press': {
      ...mocks['@/lib/api/press'],
      downloadPressResource: async url => { downloads.push(url); },
      downloadPressFile: async file => { downloads.push(file.original_name); },
    },
    '@/lib/pressRadio': { radioSeconds: () => 0 },
    './PartnerActions': { PartnerActions: () => null }, './AttachmentUpload': {},
    './MaterialDetail.module.css': {}, './UsageReport.module.css': {}, './MediaPreview': () => null,
  };
  imports['./UsageReport'] = load('components/press/UsageReport.tsx', imports);
  const { MaterialDetail } = load('components/press/MaterialDetail.tsx', imports);
  apiClient.post = async (url, body) => {
    if (!url.endsWith('activity/')) usage.push(['post', url, body]);
  };
  apiClient.get = async url => {
    usage.push(['get', url]);
    return { data: { reported: [] } };
  };
  apiClient.put = async (url, data) => {
    usage.push(['put', url, data.kind]);
    return { data: { reported: [data.kind] } };
  };
  const material = {
    id: 8, published: true, audience: 'partners', kind: 'release', title: 'Komunikat',
    attachments: [{ id: 14, original_name: 'plik.pdf', size: 430 }],
  };
  let refreshed = 0;
  mount(t, MaterialDetail, { material, admin: false, partner: true, mine: false, userId: 7, refresh: () => { refreshed++; } });
  await waitFor(() => button('Zgłoś publikację lub emisję'));
  const jump = button('Zgłoś publikację lub emisję');
  assert.equal(jump.parentElement, button('Pobierz pakiet ZIP').parentElement);
  button('Pobierz pakiet ZIP').click();
  await waitFor(() => refreshed === 1 && !find('[aria-label="Pobierz plik.pdf"]').disabled);
  find('[aria-label="Pobierz plik.pdf"]').click();
  await waitFor(() => refreshed === 2);
  assert.deepEqual(downloads, ['/press/materials/8/package/', 'plik.pdf']);
  const report = document.getElementById(jump.getAttribute('aria-controls'));
  assert.equal(report.open, false);
  assert.deepEqual(usage, []);
  jump.click();
  await waitFor(() => report.open && button('Zgłoś publikację'));
  assert.equal(document.activeElement, report.querySelector('summary'));
  assert.deepEqual(usage, [['get', '/press/materials/8/usage/']]);
  button('Zgłoś publikację').click();
  await waitFor(() => button('Cofnij zgłoszenie publikacji'));
  assert.deepEqual(usage[1], ['put', '/press/materials/8/usage/', 'publication']);
  assert.equal(usage.length, 2);
});
