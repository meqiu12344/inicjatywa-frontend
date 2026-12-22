// Otwarty widok kupującego oraz odrębny stan bramki. Bez połączeń z portalem i Stripe.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true, url: 'https://example.invalid/' });
const { window } = dom;
const { document, navigator, Event } = window;
Object.assign(globalThis, { window, document });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: navigator });
const React = require('react');
const { createRoot } = require('react-dom/client');
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');
after(() => window.close());

function load(file, imports = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports, process: { env: {} }, window, document, navigator, URL,
    require: name => imports[name] ?? require(name),
  });
  return exports;
}
const sync = load('src/app/bilety/TicketSync.tsx');
const sales = load('src/lib/ticketSales.ts', { '@/lib/env': load('src/lib/env.ts') });
const polish = load('src/lib/utils/polish.ts');
const refund = load('src/app/bilety/RefundNotice.tsx', { '@/lib/ticketSales': sales, '@/lib/utils/polish': polish });
const mockApi = {};
const mocks = {
  react: { ...React, use: params => params },
  'next/navigation': { useRouter: () => ({}) },
  'next/link': props => React.createElement('a', props),
  'react-hot-toast': { error() {} },
  qrcode: { toDataURL: async () => 'data:image/png;base64,QUJD' },
  '@/lib/api/client': { apiClient: mockApi },
  '@/lib/utils/polish': polish, '@/lib/ticketSales': sales,
  '@/lib/gate/entryWindow': load('src/lib/gate/entryWindow.ts'),
  '@/lib/ticketTime': load('src/lib/ticketTime.ts'),
  '@/stores/authStore': { useAuthStore: () => ({ isAuthenticated: true, user: { id: 21 } }), useHydration: () => true },
  '@/app/bilety/useTicketDeadlines': { useTicketDeadlines() {} },
  '@/app/bilety/PendingOrderActions': {}, '@/app/bilety/LatePaymentNotice': {},
  '@/app/bilety/RefundNotice': refund, '../RefundNotice': refund,
  '@/app/bilety/TicketSync': sync, '../TicketSync': sync,
};
const Wallet = load('src/app/moje-bilety/page.tsx', mocks).default;
const Detail = load('src/app/bilety/[ticketCode]/page.tsx', mocks).default;
const target = document.getElementById('root');
const qr = () => target.querySelector('img[alt*="QR"]');
const code = 'TEST-123';
const ticket = {
  ticket_code: code, order_number: 'TKT-123', id: 4, ticket_type: { name: 'Normalny', price: 5 },
  event: { title: 'Test', start_date: '2099-01-03T11:00:00+01:00' },
  qr_code: 'test-payload', status: 'valid', order_status: 'paid',
};
const delay = () => new Promise(resolve => setTimeout(resolve, 10));
async function waitFor(check) {
  for (let i = 0; i < 250; i++) {
    if (check()) return;
    await delay();
  }
  assert.fail('Nieoczekiwany stan widoku: ' + target.textContent);
}
function visibility(hidden) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
}
function internet(online) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

async function setup(t, view) {
  visibility(false);
  internet(true);
  let current = ticket;
  let hold;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  const root = createRoot(target);
  t.after(() => {
    root.unmount();
    client.clear();
    internet(true);
    visibility(false);
  });
  mockApi.get = async path => {
    if (path === '/tickets/my/pending-orders/') return { data: [] };
    if (hold) await hold;
    if (current instanceof Error) throw current;
    if (path === '/tickets/my/?history=1') return { data: [current] };
    assert.equal(path, '/tickets/ticket/' + code + '/');
    return { data: current };
  };
  root.render(React.createElement(QueryClientProvider, { client },
    React.createElement(view, { params: { ticketCode: code } })));
  await waitFor(() => target.textContent.includes('Ostatnie sprawdzenie'));
  if (view === Wallet) {
    await waitFor(() => target.querySelector('button[aria-label="Kod QR"]'));
    target.querySelector('button[aria-label="Kod QR"]').click();
  }
  await waitFor(qr);
  return {
    change: status => { current = { ...ticket, status }; },
    reject: () => { current = new Error('test'); },
    pause: () => { let resume; hold = new Promise(resolve => { resume = resolve; }); return resume; },
  };
}

for (const [view, name] of [[Wallet, 'portfel'], [Detail, 'bilet']]) {
  test(name + ' po powrocie do karty wykrywa skan na drugim urządzeniu', async t => {
    const server = await setup(t, view);
    visibility(true);
    await waitFor(() => !qr());
    server.change('used');
    const resume = server.pause();
    visibility(false);
    await waitFor(() => target.textContent.includes('Sprawdzamy status'));
    assert.equal(qr(), null);
    resume();
    await waitFor(() => target.textContent.includes('Bilet wykorzystany'));
    assert.equal(qr(), null);
    assert.equal(target.querySelector('button[aria-label="Pobierz bilet"]'), null);
  });

  test(name + ' po utracie internetu ukrywa kod i po połączeniu uwzględnia zwrot', async t => {
    const server = await setup(t, view);
    internet(false);
    await waitFor(() => !qr() && target.textContent.includes('Brak połączenia'));
    assert.match(target.textContent, /Ostatnie sprawdzenie/);
    server.change('refunded');
    internet(true);
    await waitFor(() => /nieważnion|Zwrot potwierdzony/.test(target.textContent));
    assert.equal(qr(), null);
  });

  test(name + ' po odtworzeniu z pamięci nie pokazuje unieważnionego kodu', async t => {
    const server = await setup(t, view);
    server.change('cancelled');
    window.dispatchEvent(new window.PageTransitionEvent('pageshow', { persisted: true }));
    await waitFor(() => /Anulowany|nie uprawnia/.test(target.textContent));
    assert.equal(qr(), null);
  });

  test(name + ' po wznowieniu ukrywa kod już w trakcie procedury zwrotu', async t => {
    const server = await setup(t, view);
    server.change('refund_pending');
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => target.textContent.includes('Zwrot w toku'));
    assert.equal(qr(), null);
    assert.equal(target.querySelector('button[aria-label="Pobierz bilet"]'), null);
  });

  test(name + ' nie pokazuje poprzedniego kodu po błędzie odczytu', async t => {
    const server = await setup(t, view);
    server.reject();
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => target.textContent.includes('Nie udało się potwierdzić statusu'));
    assert.equal(qr(), null);
    assert.match(target.textContent, /Ostatnie sprawdzenie/);
  });
}

test('pobieranie po skanie w innym urządzeniu sprawdza aktualny stan, bez tworzenia PNG', async t => {
  const server = await setup(t, Wallet);
  server.change('used');
  target.querySelector('[aria-label="Pobierz bilet"]').click();
  await waitFor(() => target.textContent.includes('Bilet wykorzystany'));
  assert.equal(qr(), null);
  assert.equal(target.querySelector('button[aria-label="Pobierz bilet"]'), null);
});
