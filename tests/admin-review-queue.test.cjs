// Exercise both real page components with an isolated React Query cache and an in-memory API.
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
window.innerWidth = 390;
window.scrollTo = () => {};
let lastScroll;
window.HTMLElement.prototype.scrollIntoView = function (options) { lastScroll = { node: this, ...options }; };
// jsdom does not implement the browser's modal methods.
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.dispatchEvent(new window.Event('close'));
};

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
    exports, window, document, URLSearchParams,
    require: name => imports[name] ?? require(name),
  });
  return exports;
}

const adminApi = {};
const mocks = {
  '@/lib/api/admin': { adminApi },
  '@/lib/api/client': { getErrorMessage: (_, message) => message },
  '@/hooks/useAuth': { useAuth: () => ({ user: { id: 1, is_staff: true }, isAuthenticated: true, isLoading: false }) },
  '@/lib/eventUtils': {
    STATUS_CHOICES: [{ value: 'pending', label: 'Do zatwierdzenia' }], getEventTypeLabel: () => 'Bezpłatne',
  },
  '@/lib/classification': { CLASSIFICATION_FIELDS: [] },
  '@/components/StatusBadge': { StatusBadgeLight: ({ status }) => status },
  '@/components/admin/OrganizerTrustPanel': () => null,
  '@/components/admin/AIDraftsPanel': { AIDraftsPanel: () => 'Szkice' },
  '@/components/admin/OrganizerContactsPanel': { OrganizerContactsPanel: () => 'Kontakty' },
  '@/components/admin/OrganizerAssignmentsPanel': {
    OrganizerAssignmentsPanel: ({ initialEventId }) => 'Przypisanie numer ' + initialEventId,
  },
  'next/link': props => React.createElement('a', props),
  'next/image': () => null,
  'react-hot-toast': { error() {}, success() {} },
};
mocks['@/components/admin/QueueCount'] = load('components/admin/QueueCount.tsx', mocks);
mocks['@/components/admin/ReviewQueue'] = load('components/admin/ReviewQueue.tsx', mocks);
const rootNode = document.getElementById('root');
const button = label => [...rootNode.querySelectorAll('button')].find(node => node.textContent.trim() === label);
const dialog = () => rootNode.querySelector('dialog[open]');
const title = 'Próba A';
const nextTitle = 'Próba B';
function typeReason(value) {
  const input = dialog().querySelector('textarea');
  Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
}

async function waitFor(check) {
  for (let i = 0; i < 250; i++) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail('Nieoczekiwany stan kolejki. ' + rootNode.textContent);
}

async function setup(t, isEvent) {
  const route = isEvent ? 'wydarzenia' : 'wnioski-organizatorow';
  const query = isEvent ? 'pending-events' : 'organizer-requests';
  const Page = load('app/admin/' + route + '/page.tsx', mocks).default;
  const stamp = '2099-01-03T11:00:00+01:00';
  const item = (id, name) => ({
    id, user: { username: 'test', email: 'test@example.invalid' }, status: 'pending',
    title: name, organization_name: name, created_at: stamp, start_date: stamp, event_type: 'free', account_active: true,
  });
  let rows = [item(101, title), item(102, nextTitle)];
  let fail = false;
  const calls = [];
  const client = new QueryClient({ defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, gcTime: Infinity },
    mutations: { gcTime: Infinity },
  } });
  const list = async status => {
    if (fail) throw new Error('test');
    return rows.filter(row => !status || row.status === status);
  };
  const decide = async (id, reason) => {
    calls.push({ id, reason });
    rows = rows.filter(row => row.id !== id);
    return { notification_sent: true };
  };
  const stats = async () => ({ pending: rows.length, trusted: 0, ai_draft: 0 });
  Object.assign(adminApi, {
    getPendingEvents: list, getPendingEventStats: stats, approveEvent: decide, rejectEvent: decide,
    getOrganizerRequests: list, getOrganizerRequestStats: stats, approveOrganizerRequest: decide, rejectOrganizerRequest: decide,
  });
  window.history.replaceState(null, '', '/admin/' + route);
  const root = createRoot(rootNode);
  t.after(() => { root.unmount(); client.clear(); });
  root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Page)));
  await waitFor(() => button(title));
  return {
    calls,
    update(change) {
      rows = change(rows);
      return client.invalidateQueries({ queryKey: [query] });
    },
    setFailure(value) { fail = value; },
    refresh() { return client.invalidateQueries({ queryKey: [query] }); },
  };
}

for (const isEvent of [true, false]) {
  const queue = isEvent ? 'wydarzenia' : 'wnioski';
  test(queue + ' — wybór i powrót do właściwego przycisku na telefonie', async t => {
    const { calls } = await setup(t, isEvent);
    const row = button(nextTitle);
    assert.ok(row.closest('h3'));
    assert.equal(row.tabIndex, 0);
    row.click();
    await waitFor(() => document.activeElement === button('Wróć do listy'));
    assert.equal(row.getAttribute('aria-expanded'), 'true');
    assert.equal(lastScroll.node, button('Wróć do listy'));
    assert.equal(lastScroll.block, 'start');
    assert.equal(document.getElementById(button('Zatwierdź').getAttribute('aria-describedby')).textContent, nextTitle);
    button('Wróć do listy').click();
    await waitFor(() => !button('Zatwierdź'));
    assert.equal(document.activeElement, row);
    assert.equal(lastScroll.node, row);
    assert.equal(row.getAttribute('aria-expanded'), 'false');
    assert.deepEqual(calls, []);
  });

  test(queue + ' — zmiana filtra usuwa zaznaczenie i powód nawet jeśli pozycja nadal występuje', async t => {
    const { calls } = await setup(t, isEvent);
    button(title).click();
    await waitFor(() => button('Odrzuć'));
    button('Odrzuć').click();
    await waitFor(dialog);
    typeReason('Powód A');
    await waitFor(() => dialog().querySelector('textarea').value === 'Powód A');
    button('Wszystkie').click();
    await waitFor(() => button(nextTitle) && !button('Zatwierdź') && !dialog());
    button(nextTitle).click();
    await waitFor(() => button('Odrzuć'));
    button('Odrzuć').click();
    await waitFor(dialog);
    assert.match(dialog().textContent, /Próba B/);
    assert.equal(dialog().querySelector('textarea').value, '');
    assert.equal(dialog().querySelector('[type=submit]').disabled, !isEvent);
    assert.deepEqual(calls, []);
  });

  test(queue + ' — po odświeżeniu szczegóły pochodzą z listy, a rozpatrzona pozycja nie może dostać kolejnej decyzji', async t => {
    const { calls, update } = await setup(t, isEvent);
    button('Wszystkie').click();
    await waitFor(() => button('Wszystkie').getAttribute('aria-pressed') === 'true' && button(title));
    button(title).click();
    await waitFor(() => button('Zatwierdź'));
    await update(rows => [{ ...rows[0], organization_name: 'Zmiana', title: 'Zmiana' }, rows[1]]);
    await waitFor(() => button('Zmiana'));
    assert.equal(document.getElementById(button('Zatwierdź').getAttribute('aria-describedby')).textContent, 'Zmiana');
    button('Odrzuć').click();
    await waitFor(dialog);
    await update(rows => [{ ...rows[0], status: isEvent ? 'public' : 'approved' }, rows[1]]);
    await waitFor(() => !button('Zatwierdź') && !dialog());
    await update(rows => rows.slice(1));
    await waitFor(() => !button('Wróć do listy'));
    assert.deepEqual(calls, []);
  });

  test(queue + ' — błąd pobierania zamyka decyzję i pozwala ponowić próbę', async t => {
    const state = await setup(t, isEvent);
    button(title).click();
    await waitFor(() => button('Zatwierdź'));
    state.setFailure(true);
    await state.refresh();
    await waitFor(() => button('Spróbuj ponownie') && !button('Zatwierdź'));
    state.setFailure(false);
    button('Spróbuj ponownie').click();
    await waitFor(() => button(title));
    assert.ok(!button('Zatwierdź'));
    assert.deepEqual(state.calls, []);
  });

  test(queue + ' — decyzje przekazują tylko bieżący identyfikator i powód do atrapy', async t => {
    const { calls } = await setup(t, isEvent);
    button(nextTitle).click();
    await waitFor(() => button('Zatwierdź'));
    button('Zatwierdź').click();
    await waitFor(() => !button(nextTitle) && !button('Zatwierdź'));
    button(title).click();
    await waitFor(() => button('Odrzuć') && !button('Odrzuć').disabled);
    button('Odrzuć').click();
    await waitFor(dialog);
    typeReason('Powód testowy');
    await waitFor(() => !dialog().querySelector('[type=submit]').disabled);
    dialog().querySelector('[type=submit]').click();
    await waitFor(() => !dialog() && !button(title));
    assert.deepEqual(calls, [{ id: 102, reason: undefined }, { id: 101, reason: 'Powód testowy' }]);
  });
}

test('wydarzenia — po zmianie zakładki nie wraca poprzednia decyzja', async t => {
  const { calls } = await setup(t, true);
  button(title).click();
  await waitFor(() => button('Zatwierdź'));
  button('Znalezione przez AI').click();
  await waitFor(() => rootNode.textContent.includes('Szkice'));
  button('Wszystkie wydarzenia').click();
  await waitFor(() => button(title));
  assert.ok(!button('Zatwierdź'));
  assert.deepEqual(calls, []);
});

test('wydarzenia — przy przejściu do przypisań zachowuje identyfikator wydarzenia', async t => {
  const { calls } = await setup(t, true);
  button(nextTitle).click();
  await waitFor(() => button('Przypisz organizatora'));
  button('Przypisz organizatora').click();
  await waitFor(() => rootNode.textContent.includes('Przypisanie numer 102'));
  assert.equal(window.location.search, '?tab=przypisania&event=102');
  button('Wszystkie wydarzenia').click();
  await waitFor(() => button(nextTitle));
  assert.ok(!button('Zatwierdź'));
  assert.deepEqual(calls, []);
});

test('pulpit rozróżnia wczytywanie, pustą kolejkę i błąd oraz ponawia tylko wskazane dane', async t => {
  const Page = load('app/admin/page.tsx', mocks).default;
  let finishRequests;
  let events = 0;
  let contacts = 0;
  Object.assign(adminApi, {
    getOrganizerRequestStats: () => new Promise(resolve => { finishRequests = resolve; }),
    getPendingEventStats: async () => {
      events++;
      if (events === 1) throw Error('offline');
      return { pending: 2, public: 15, ai_draft: 3 };
    },
    getOrganizerContactStats: async () => {
      contacts++;
      return { to_contact: 0 };
    },
  });
  const root = createRoot(rootNode);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  t.after(() => { root.unmount(); client.clear(); });
  root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Page)));
  const text = () => rootNode.textContent;
  await waitFor(() => button('Spróbuj ponownie') && text().includes('Brak do kontaktu'));
  assert.match(text(), /Pobieram…/);
  assert.match(text(), /Nie udało się pobrać/);
  assert.doesNotMatch(text(), /Brak oczekujących/);
  assert.equal(rootNode.querySelector('a button'), null);
  const retry = rootNode.querySelector('a[href="/admin/wydarzenia"]').closest('h3').parentNode.querySelector('button');
  retry.click();
  await waitFor(() => text().includes('2 oczekujących') && text().includes('3 oczekujących'));
  assert.equal(events, 2);
  assert.equal(contacts, 1);
  finishRequests({ pending: 0, approved: 5 });
  await waitFor(() => text().includes('Brak oczekujących') && !text().includes('Pobieram…'));
  assert.equal(button('Spróbuj ponownie'), undefined);
});
