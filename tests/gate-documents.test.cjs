// Rzeczywista strona skanera i kolejka offline, syntetyczny podpis QR. Bez sieci.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const crypto = require('node:crypto');
const { JSDOM } = require('jsdom');
const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true, url: 'https://example.invalid/' });
const { document, navigator, localStorage } = window;
Object.assign(globalThis, { document, window, IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: navigator });
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
after(() => window.close());

function compile(fileName) {
  const code = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), { fileName, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  return mocks => {
    const exports = {};
    vm.runInNewContext(code, { window, document, navigator, localStorage, crypto: crypto.webcrypto,
      TextEncoder, TextDecoder, atob, exports, require: name => mocks[name] ?? require(name) });
    return exports;
  };
}

const loadPage = compile('src/app/bilety/skaner/[eventId]/page.tsx');
const loadGate = compile('src/lib/gate/scanner.ts');
const rule = { type: 'Studencki', required_document: 'Legitymacja studencka' };
const ticket = { ...rule, tid: 'signed-student' };
const now = Date.now();
const pair = crypto.generateKeyPairSync('ed25519');
const signed = tid => {
  const msg = Buffer.from(JSON.stringify({ tid, ev: 42, exp: Math.round(now / 1000) + 3600 })).toString('base64url');
  return msg + '.' + crypto.sign(null, Buffer.from(msg), pair.privateKey).toString('base64url');
};
const qr = signed(ticket.tid);
function fixture({ online = false, organizer = false } = {}) {
  localStorage.clear();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
  const calls = [];
  const manifest = { event_id: 42, device_id: 7, signing_enabled: true, valid_count: 2,
    document_checks: { [ticket.tid]: rule }, valid_hashes: ['standard'],
    public_key: pair.publicKey.export({ format: 'jwk' }).x,
    generated_at: new Date().toISOString(), entry_opens_at: new Date(now - 60000).toISOString(),
    entry_closes_at: new Date(now + 3600000).toISOString() };
  const apiClient = {
    get: async () => ({ data: manifest }),
    post: async (path, body) => {
      calls.push({ path, body });
      if (path === '/tickets/verify/') return { data: { ticket_code: 'abc', ticket_type: rule.type,
        required_document: rule.required_document } };
      if (path === '/tickets/mark-used/') return { data: { success: body.document_verified === true } };
      if (path.endsWith('/refuse/')) {
        return { data: { recorded: true, client_nonce: body.client_nonce, result: body.reason } };
      }
      if (path.endsWith('reconcile/') || path.endsWith('scan-reviews/')) {
        return { data: { results: body.scans.map(item => ({ ...item, result: path.endsWith('reconcile/') ? 'admit' : 'review' })) } };
      }
      assert.equal(path, '/tickets/gate/scan/');
      if (body.document_verified !== true) throw { response: { status: 409, data: { result: 'document_required', ticket } } };
      return { data: { result: 'admit', admit: true, ticket } };
    },
  };
  const gate = loadGate({ '@/lib/api/client': { apiClient } });
  if (!organizer) gate.setDeviceToken(42, 'fixture');
  return { gate, apiClient, calls, manifest };
}

async function view(t, options) {
  const f = fixture(options);
  if (!options.organizer) await f.gate.fetchManifest(42, 'fixture');
  let camera;
  const Page = loadPage({
    react: { ...React, use: params => params },
    ...require('./scanner-hooks.cjs')(window),
    '@/components/QRScanner': props => { camera = props; return null; },
    'next/link': props => React.createElement('a', props),
    '@/lib/auth/store': { useHydration: () => true, useAuthStore: () => !!options.organizer },
    '@/lib/api/client': { apiClient: f.apiClient },
    '@/lib/gate/scanner': f.gate,
    '@/lib/gate/pairing': { takeGatePairing: () => null },
    '@/lib/gate/entryWindow': { entryWindowLabel: () => '' },
    '@/lib/utils/polish': {},
  }).default;
  const main = document.querySelector('main');
  const root = createRoot(main);
  t.after(() => act(() => root.unmount()));
  await act(() => root.render(React.createElement(Page, { params: { eventId: '42' } })));
  const button = text => [...main.querySelectorAll('button')].find(el => el.textContent.includes(text));
  const settled = async () => {
    for (let i=0; i<100 && /Weryfikacja biletu|Zapisywanie…/.test(main.textContent); ++i) {
      await act(() => new Promise(resolve => setTimeout(resolve, 5)));
    }
  };
  const scan = async code => { await act(() => camera.onScan(code)); await settled(); };
  const click = async text => { await act(() => button(text).click()); await settled(); };
  return { ...f, main, scan, click, button, settled, get camera(){ return camera; } };
}

for (const options of [{ online: true }, { online: false }, { online: true, organizer: true }]) {
  const name = options.organizer ? 'organizator' : options.online ? 'bramka online' : 'bramka offline';
  test(name + ' — kod bramki z kamery i pola ręcznego nie trafia do historii ani kolejki', async t => {
    const v = await view(t, options);
    const otherGate = crypto.randomBytes(32).toString('base64url');
    await v.scan(otherGate);
    assert.match(v.main.textContent, /kod do połączenia bramki/);
    assert.ok(!v.main.textContent.includes(otherGate));
    assert.equal(v.camera.paused, true);
    await v.click('Skanuj kolejny');
    await act(() => v.main.querySelector('[title="Wpisz kod ręcznie"]').click());
    const input = v.main.querySelector('input');
    assert.equal(input.autocomplete, 'off');
    await act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, ' TICKET:' + otherGate + ' ');
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await v.click('Zarejestruj wejście');
    assert.match(v.main.textContent, /kod do połączenia bramki/);
    assert.ok(!v.main.innerHTML.includes(otherGate));
    assert.deepEqual(v.calls, []);
    assert.equal(v.gate.getQueueLength(42), 0);
    await v.click('Skanuj kolejny');
    await v.scan(qr);
    assert.ok(v.main.querySelector('[role=alertdialog]'));
  });

  test(name + ' — odmowa nie zużywa biletu, dopiero potwierdzenie zapisuje wejście raz', async t => {
    const v = await view(t, options);
    await v.scan(qr);
    const dialog = v.main.querySelector('[role=alertdialog]');
    assert.ok(dialog);
    assert.ok(dialog.textContent.includes(rule.required_document) && dialog.textContent.includes(rule.type));
    assert.equal(v.camera.paused, true);
    assert.equal(v.gate.getQueueLength(42), 0);
    assert.ok(!v.main.textContent.includes('SUKCES'));
    await v.scan('inny');
    await v.click('Odmów wejścia');
    const dialogRefusal = v.main.querySelector('[role=dialog]');
    assert.ok(dialogRefusal.textContent.includes('Powód odmowy'));
    assert.ok(!dialogRefusal.querySelector('input:not([type=radio]),textarea'));
    assert.deepEqual([...dialogRefusal.querySelectorAll('input')].map(i => i.value),
      ['missing_document', 'invalid_document', 'no_entitlement']);
    await act(() => dialogRefusal.querySelector('[value=missing_document]').click());
    await v.click('Zapisz odmowę');
    assert.ok(v.main.textContent.includes('Odmowa wejścia'));
    assert.match(v.main.textContent, /Brak dokumentu/);
    assert.equal(v.gate.getQueueLength(42), options.online ? 0 : 1);
    assert.ok(!localStorage.getItem('gate_used_offline_42'));
    assert.equal(v.calls.length, options.online ? 2 : 0);
    if (options.online) {
      assert.equal(v.calls[0].body.document_verified, undefined);
      assert.equal(v.calls[1].path, options.organizer ? '/tickets/organizer/event/42/gates/refuse/' : '/tickets/gate/refuse/');
      assert.equal(v.calls[1].body.document_verified, undefined);
      assert.equal(v.calls[1].body.reason, 'missing_document');
      assert.ok(v.calls[1].body.client_nonce);
      assert.ok(!JSON.stringify(v.calls[1].body).includes(rule.required_document));
      assert.match(v.main.textContent, /Zapisano odmowę w historii/);
    } else {
      assert.match(v.main.textContent, /Odmowa zapisana na telefonie/);
    }
    await v.click('Skanuj kolejny');
    await v.scan(qr);
    const confirm = v.button('Potwierdź i wpuść');
    await act(() => { confirm.click(); confirm.click(); v.camera.onScan('inny'); });
    await v.settled();
    assert.match(v.main.textContent, /SUKCES/);
    if (options.online) {
      const confirmed = v.calls.filter(c=>c.body.document_verified===true);
      assert.equal(confirmed.length, 1);
      assert.equal(confirmed[0].body.code, options.organizer ? 'abc' : qr);
      assert.equal(confirmed[0].path, options.organizer ? '/tickets/mark-used/' : '/tickets/gate/scan/');
      assert.equal(v.gate.getQueueLength(42), 0);
    } else {
      assert.equal(v.calls.length, 0);
      assert.equal(v.gate.getQueueLength(42), 2);
      assert.equal(v.gate.getQueue(42)[0].document_verified, true);
      assert.ok(!JSON.stringify(v.gate.getQueue(42)).includes(rule.required_document));
      await v.click('Skanuj kolejny');
      await v.scan(qr);
      assert.match(v.main.textContent, /już zeskanowany/);
      assert.equal(v.gate.getQueueLength(42), 2);
      assert.equal((await v.gate.reconcile(42)).synced, 2);
      assert.equal(v.calls.find(c => c.path.endsWith('/refuse/')).body.reason, 'missing_document');
      const { scans } = v.calls.find(c => c.path.endsWith('/reconcile/')).body;
      assert.equal(scans.length, 1);
      assert.equal(scans[0].document_verified, true);
      assert.equal(v.gate.getQueueLength(42), 0);
    }
  });
}

test('nieaktualne potwierdzenie nie działa po zmianie bramki', async t => {
  const v = await view(t, { online: true });
  await v.scan(qr);
  v.gate.setDeviceToken(42, 'replacement');
  await v.click('Potwierdź i wpuść');
  assert.match(v.main.textContent, /Zmieniło się połączenie/);
  assert.equal(v.calls.length, 1);
});

test('odmowa nie zostaje przypisana do nowej bramki po zmianie tokenu', async t => {
  const v = await view(t, { online: true });
  await v.scan(qr);
  await v.click('Odmów wejścia');
  await act(() => v.main.querySelector('[value=missing_document]').click());
  v.gate.setDeviceToken(42, 'replacement');
  await v.click('Zapisz odmowę');
  assert.match(v.main.textContent, /Zmieniło się połączenie/);
  assert.equal(v.calls.length, 1);
  assert.equal(v.gate.getQueueLength(42), 0);
});

test('potwierdzenie offline po wygaśnięciu listy, zwrocie lub zmianie wymagań nie zapisuje wejścia', async () => {
  const { gate } = fixture();
  for (const change of [
    m => { m.document_checks = {}; },
    m => { m.document_checks[ticket.tid].required_document = 'Inny dokument'; },
    m => { m.entry_closes_at = new Date(now - 1000).toISOString(); },
  ]) {
    localStorage.removeItem('gate_manifest_42');
    const m = await gate.fetchManifest(42, 'fixture');
    const result = await gate.scan(42, qr, { online: false });
    assert.equal(result.result, 'document_required');
    const update = JSON.parse(JSON.stringify(m));
    change(update);
    localStorage.setItem('gate_manifest_42',JSON.stringify(update));
    const retry = await gate.scan(42, qr, { online:false, confirmation:{...result.ticket,code:qr} });
    assert.equal(retry.admit, false);
    assert.equal(gate.getQueueLength(42), 0);
  }
});

test('lista bez wymagań, sprzeczna lub wadliwa nigdy nie zezwala na wejście ulgowe', async () => {
  const { gate, manifest } = fixture();
  const cached = await gate.fetchManifest(42,'fixture');
  for(const entry of [{}, { ...rule, required_document: '' }, null, rule]){
    const broken = { ...cached, document_checks: { [ticket.tid]: entry }, valid_hashes: [ticket.tid] };
    localStorage.setItem('gate_manifest_42',JSON.stringify(broken));
    assert.equal((await gate.scan(42,qr,{online:false})).result,'invalid');
  }
  localStorage.setItem('gate_manifest_42',JSON.stringify({...cached,document_checks:undefined}));
  assert.equal((await gate.scan(42,qr,{online:false})).result,'invalid');
  assert.equal((await gate.scan(42,signed(manifest.valid_hashes[0]),{online:false})).admit,true);
  assert.equal(gate.getQueue(42)[0].document_verified, undefined);
});

test('przekazanie kolejki do oceny zachowuje potwierdzenie i żaden inny bilet go nie dziedziczy',async()=>{
  const {gate,calls}=fixture();
  await gate.fetchManifest(42,'fixture');
  const first=await gate.scan(42,qr,{online:false});
  const confirmation={...first.ticket,code:qr};
  assert.equal((await gate.scan(42,signed('standard'),{online:false,confirmation})).admit,false);
  assert.equal((await gate.scan(42,qr,{online:false,confirmation})).admit,true);
  gate.clearDeviceToken(42);
  assert.equal((await gate.handoff(42)).review,1);
  assert.equal(calls[0].body.scans[0].document_verified,true);
});
