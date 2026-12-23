const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const ts = require('typescript');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
test('czytnik QR jest zależnością pierwszego ekranu, zanim bramka przejdzie offline', () => {
  // Osobny import next/dynamic wymagał dodatkowego pliku dopiero po połączeniu bramki.
  const page = read('src/app/bilety/skaner/[eventId]/page.tsx');
  const source = ts.createSourceFile('page.tsx', page, ts.ScriptTarget.Latest, true);
  assert.ok(source.statements.some(statement => ts.isImportDeclaration(statement)
    && statement.moduleSpecifier.text === '@/components/QRScanner'
    && statement.importClause?.name && !statement.importClause.isTypeOnly));
});

const scanner = ts.transpileModule(read('src/lib/gate/scanner.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

function device() {
  const values = new Map(), localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  const time = { now: Date.parse('2027-01-03T17:00:00Z') };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [time.now])); }
    static now() { return time.now; }
  }
  const navigator = { onLine: true };
  const window = new EventTarget(), document = new EventTarget();
  document.visibilityState = 'visible';
  window.setInterval = (fn, delay) => { assert.equal(delay, 60_000); window.tick = fn; return 1; };
  window.clearInterval = id => { assert.equal(id, 1); window.tick = null; };

  const pair = crypto.generateKeyPairSync('ed25519');
  const qr = (tid, exp = 1900000000) => {
    const message = Buffer.from(JSON.stringify({ tid, ev: 42, exp })).toString('base64url');
    return message + '.' + crypto.sign(null, Buffer.from(message), pair.privateKey).toString('base64url');
  };
  const list = (...ids) => ({
    event_id: 42, device_id: 7, valid_hashes: ids, valid_count: ids.length, signing_enabled: true,
    public_key: pair.publicKey.export({ format: 'jwk' }).x,
    generated_at: new Clock().toISOString(),
    entry_opens_at: '2027-01-03T16:00:00+01:00', entry_closes_at: '2027-01-03T21:00:00+01:00',
  });
  const apiClient = { get: async () => ({ data: list('old') }) };
  const open = () => {
    const api = {};
    vm.runInNewContext(scanner, {
      exports: api, window, document, navigator, localStorage, Date: Clock,
      atob, TextDecoder, TextEncoder, crypto: crypto.webcrypto, require: () => ({ apiClient }),
    });
    return api;
  };
  const gate = open();
  gate.setDeviceToken(42, 'test');
  return { gate, open, apiClient, time, qr, list, navigator, window, document, values };
}

test('skaner blokuje własny i cudzy token przed przesłaniem kodu, bez zmiany uwierzytelnienia', async () => {
  const { gate, apiClient, qr } = device();
  const current = crypto.randomBytes(32).toString('base64url');
  const other = '-_A'.repeat(14) + 'B';
  gate.setDeviceToken(42, current);
  const sent = [];
  apiClient.post = async (_, { code }, options) => {
    sent.push(code);
    assert.equal(options.headers['X-Gate-Token'], current);
    return { data: { result: 'admit', admit: true } };
  };
  for (const online of [true, false]) {
    for (const code of [current, ' ' + other + ' ', 'TICKET:' + other, 'https://example.invalid/#token=' + current]) {
      const result = await gate.scan(42, code, { online });
      assert.equal(result.admit, false);
      assert.match(result.message, /kod do połączenia bramki/);
      assert.ok(!JSON.stringify(result).includes(current) && !JSON.stringify(result).includes(other));
    }
  }
  assert.deepEqual(sent, []);
  assert.equal(gate.getQueueLength(42), 0);
  assert.equal(gate.getDeviceToken(42), current);
  const hash = 'a'.repeat(64);
  const codes = ['AABBCCDDEEFF', hash, 'TICKET:' + hash, qr(hash)];
  for (const code of codes) assert.ok((await gate.scan(42, code, { online: true })).admit);
  assert.deepEqual(sent, codes);
});

for (const transfer of [false, true]) {
  test((transfer ? 'przekazanie' : 'synchronizacja') + ' pomija sekrety i zachowuje niepotwierdzone bilety', async () => {
    const { gate, apiClient, list, qr, values } = device();
    apiClient.get = async () => ({ data: list('a', 'b', 'c') });
    await gate.fetchManifest(42, 'test');
    for (const id of ['a','b','c']) assert.ok((await gate.scan(42, qr(id), { online: false })).admit);
    const [first, second, third] = gate.getQueue(42);
    const secret = crypto.randomBytes(32).toString('base64url');
    third.client_nonce = secret;
    values.set('gate_queue_42', JSON.stringify([{ ...first, code: secret }, first, second, third]));
    if (transfer) gate.clearDeviceToken(42);
    let body;
    apiClient.post = async (_, data) => {
      body = data;
      return { data: { results: [{ ...first, result: transfer ? 'review' : 'admit' }] } };
    };
    const result = await (transfer ? gate.handoff(42) : gate.reconcile(42));
    assert.equal(result.synced, 1);
    assert.equal(JSON.stringify(body.scans), JSON.stringify([first, second]));
    assert.equal(JSON.stringify(gate.getQueue(42)), JSON.stringify([second, third]));
  });
}

test('a clock 20 seconds fast does not submit a future scan after a five-second outage', async () => {
  const { gate, apiClient, list, time, qr, open } = device();
  const data = list('ok');
  const serverStart = time.now;
  time.now += 20_000;
  apiClient.get = async () => ({ data });
  assert.equal((await gate.fetchManifest(42, 'test')).signing_enabled, true);
  time.now += 2_000;
  const reopened = open();
  assert.equal((await reopened.scan(42, qr('ok'), { online: false })).admit, true);
  time.now += 5_000;
  const sent = [];
  apiClient.post = async (_, { scans }) => {
    sent.push(...scans);
    return { data: { results: scans.map(s => ({ ...s, result: 'admit' })) } };
  };
  await reopened.reconcile(42);
  assert.equal(Date.parse(sent[0].scanned_at), serverStart + 2_000);
  assert.equal(sent[0].time_uncertain, false);
  assert.equal(sent[0].device_id, 7);
  assert.equal(reopened.getQueueLength(42), 0);
});

test('a slow clock and a delayed list cannot extend entry, QR expiration or list freshness', async () => {
  const { gate, apiClient, list, time, qr, open } = device();
  const issued = time.now;
  const data = { ...list('ok'), entry_closes_at: new Date(issued + 5_000).toISOString() };
  time.now -= 20_000;
  apiClient.get = async () => { time.now += 1_000; return { data }; };
  assert.equal((await gate.fetchManifest(42, 'test')).signing_enabled, true);
  assert.equal(gate.remainingTime(gate.getCachedManifest(42)), 4_000);
  time.now += 3_900;
  assert.equal((await gate.scan(42, qr('ok', issued / 1000 + 2), { online: false })).admit, false);
  time.now += 100;
  assert.equal(open().getCachedManifest(42), null);
  assert.equal((await gate.scan(42, qr('ok'), { online: false })).admit, false);
  assert.equal(gate.getQueueLength(42), 0);
});

test('a clock jump before the list issuance or an implausible server timestamp requires a fresh sync', async () => {
  const { gate, apiClient, list, time } = device();
  const data = list('ok');
  await gate.fetchManifest(42, 'test');
  time.now -= 1000;
  assert.equal(gate.getCachedManifest(42), null);
  time.now -= 300_000;
  apiClient.get = async () => ({ data });
  assert.equal((await gate.fetchManifest(42, 'test')).signing_enabled, false);
  assert.equal(gate.getCachedManifest(42), null);
});

test('uncertain time routes to review, never a false synchronized entry', async () => {
  const { gate, apiClient, list, time, qr, open } = device();
  const data = list('ok');
  apiClient.get = async () => { time.now += 2100; return { data }; };
  await gate.fetchManifest(42, 'test');
  const outcome = await gate.scan(42, qr('ok'), { online: false });
  assert.match(outcome.message, /Niepewny czas/);
  assert.equal(gate.getQueue(42)[0].time_uncertain, true);
  apiClient.post = async (_, { scans }) => ({
    data: { results: scans.map(s => ({ ...s, result: 'review' })) },
  });
  const summary = await gate.reconcile(42);
  assert.equal(summary.review, 1);
  assert.equal(open().conflicts(42).review, 1);
  assert.equal(gate.getQueueLength(42), 0);
});

test('revoked gate cannot replay unsigned access, owner handoff keeps every unacknowledged scan', async () => {
  const { gate, apiClient, list, qr, open } = device();
  apiClient.get = async () => ({ data: list('a', 'b') });
  await gate.fetchManifest(42, 'test');
  for (const id of ['a','b']) assert.ok((await gate.scan(42, qr(id), { online: false })).admit);
  assert.equal(await gate.handoff(42), null);
  apiClient.post = async () => { throw { response: { status: 403 } }; };
  await gate.reconcile(42);
  assert.equal(gate.getDeviceToken(42), null);
  assert.equal(gate.getCachedManifest(42), null);
  assert.equal(await gate.handoff(42), null);
  const fresh = open();
  assert.equal(fresh.getQueueLength(42), 2);
  const calls = [];
  apiClient.post = async (path, { scans }, options) => {
    calls.push([path, options.headers, scans[0].device_id]);
    return { data: { results: [
      { ...scans[0], result: 'review' }, { ...scans[1], code: 'different', result: 'review' },
    ] } };
  };
  assert.equal((await fresh.handoff(42)).review, 1);
  assert.deepEqual(calls, [['/tickets/organizer/event/42/scan-reviews/', undefined, 7]]);
  assert.equal(open().getQueueLength(42), 1);
  const last = fresh.getQueue(42)[0];
  apiClient.post = async () => ({ data: { results: [{ ...last, result: 'review' }] } });
  assert.equal((await fresh.handoff(42)).review, 1);
  assert.equal(fresh.getQueueLength(42), 0);
  assert.equal(fresh.getDeviceToken(42), null);
  assert.equal(fresh.conflicts(42).review, 2);
});

test('reconnection picks up a purchase and a refund before the next outage, then reopens offline', async () => {
  const { gate, open, apiClient, time, qr, list, navigator, window, document } = device();
  let requests = 0, pending, valid = ['returned'];
  apiClient.get = async () => { requests++; return { data: list(...valid) }; };
  const stop = gate.watchGateConnection(online => { if (online) pending = gate.fetchManifest(42, 'test'); });
  const connect = async online => {
    navigator.onLine = online;
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
    await pending;
  };
  await pending;
  window.tick();
  await pending;
  await connect(false);
  assert.equal((await gate.scan(42, qr('new'), { online: false })).admit, false);
  assert.ok(gate.getCachedManifest(42).valid_hashes.includes('returned'));
  valid = ['new'];
  time.now += 60_000;
  await connect(true);
  await connect(false);
  const reopened = open();
  assert.equal((await reopened.scan(42, qr('returned'), { online: false })).admit, false);
  assert.equal((await reopened.scan(42, qr('new'), { online: false })).admit, true);
  assert.equal(open().getQueueLength(42), 1);
  assert.equal(requests, 3);
  navigator.onLine = true;
  document.dispatchEvent(new Event('visibilitychange'));
  await pending;
  assert.equal(requests, 4);
  stop();
  window.dispatchEvent(new Event('online'));
  assert.equal(requests, 4);
  assert.equal(window.tick, null);
});

test('exactly 30 minutes from list generation an offline scanner stops, including after relaunch', async () => {
  const { gate, open, time, qr } = device();
  await gate.fetchManifest(42, 'test');
  time.now += 1_799_999;
  assert.ok(open().getCachedManifest(42));
  time.now++;
  assert.equal(open().getCachedManifest(42), null);
  assert.equal((await gate.scan(42, qr('old'), { online: false })).admit, false);
  assert.equal(gate.getQueueLength(42), 0);
});

test('a late response cannot restore a refunded ticket or reopen a disconnected gate', async () => {
  const { gate, apiClient, list, time } = device();
  let release;
  apiClient.get = () => new Promise(resolve => { release = resolve; });
  const first = gate.fetchManifest(42, 'test');
  const before = list('old');
  time.now++;
  apiClient.get = async () => ({ data: list('new') });
  await gate.fetchManifest(42, 'test');
  release({ data: before });
  await assert.rejects(first);
  assert.deepEqual(gate.getCachedManifest(42).valid_hashes.join(), 'new');
  const last = gate.fetchManifest(42, 'test');
  gate.clearDeviceToken(42);
  await assert.rejects(last);
  assert.equal(gate.getCachedManifest(42), null);
});

for (const result of ['invalid', 'unpaid']) {
  test(`odmowa online (${result}) blokuje poprzednią listę po restarcie i spóźnionej odpowiedzi z innej karty`, async () => {
    const { gate, open, apiClient, list, qr, time, values } = device();
    const old = await gate.fetchManifest(42, 'test');
    let release;
    apiClient.get = () => new Promise(resolve => { release = resolve; });
    const other = open();
    const refresh = other.fetchManifest(42, 'test');
    time.now += 1_000;
    const delayed = list('old');
    time.now += 1_000;
    apiClient.post = async () => {
      throw { response: { status: 409, data: { result, admit: false, is_duplicate: false,
        received_at: new Date(time.now).toISOString(), ticket: { code: 'MANUAL' } } } };
    };
    const denied = await gate.scan(42, result === 'invalid' ? qr('old') : 'MANUAL', { online: true });
    assert.equal(denied.result, result);
    release({ data: delayed });
    await assert.rejects(refresh, other.SupersededRefresh);
    const fresh = open();
    assert.equal(fresh.getCachedManifest(42), null);
    values.set('gate_manifest_42', JSON.stringify(old));
    assert.equal((await fresh.scan(42, qr('old'), { online: false })).admit, false);
    assert.equal(fresh.getQueueLength(42), 0);
    apiClient.get = async () => ({ data: delayed });
    await assert.rejects(fresh.fetchManifest(42, 'test'), fresh.SupersededRefresh);
    time.now += 1_000;
    apiClient.get = async () => ({ data: list('new') });
    await fresh.fetchManifest(42, 'test');
    assert.equal((await fresh.scan(42, qr('old'), { online: false })).admit, false);
    assert.equal((await fresh.scan(42, qr('new'), { online: false })).admit, true);
  });
}

test('prośba o dokument zachowuje listę i pozwala potwierdzić dokument po utracie sieci', async () => {
  const { gate, apiClient, list, qr } = device();
  const rule = { type: 'Ulgowy', required_document: 'Legitymacja' };
  const code = qr('discount');
  apiClient.get = async () => ({ data: { ...list(), document_checks: { discount: rule } } });
  await gate.fetchManifest(42, 'test');
  apiClient.post = async () => {
    throw { response: { status: 409, data: { result: 'document_required', ticket: { ...rule, tid: 'discount' } } } };
  };
  const prompt = await gate.scan(42, code, { online: true });
  assert.equal(prompt.result, 'document_required');
  assert.equal((await gate.scan(42, code, { online: false, confirmation: { ...prompt.ticket, code } })).admit, true);
  assert.equal(gate.getQueue(42)[0].document_verified, true);
});

test('after reconciling duplicate and rejected scans only anonymous conflict totals survive a reload', async () => {
  const { gate, open, apiClient, list, qr, values } = device();
  apiClient.get = async () => ({ data: list('one', 'two') });
  await gate.fetchManifest(42, 'test');
  for (const id of ['one', 'two']) assert.ok((await gate.scan(42, qr(id), { online: false })).admit);
  apiClient.post = async (_, { scans }) => ({
    data: { results: scans.map((s, i) => ({ ...s, result: i ? 'duplicate' : 'unpaid' })) },
  });
  await gate.reconcile(42);
  assert.equal(open().getQueueLength(42), 0);
  assert.deepEqual({ ...open().conflicts(42) }, { duplicates: 1, rejected: 1 });
  assert.equal(values.get('gate_conflicts_42'), '{"duplicates":1,"rejected":1}');
  gate.dismissConflicts(42);
  assert.deepEqual({ ...open().conflicts(42) }, { duplicates: 0, rejected: 0 });
});

test('scanner navigation preserves the browser session and Access redirect without caching private responses', async () => {
  const origin = 'https://test.invalid';
  const listeners = {}, requests = [], writes = [];
  const self = { location: { origin }, addEventListener(key, fn) { listeners[key] = fn; } };
  let response, storageBlocked = false;
  const fetch = async request => { requests.push(request); return response; };
  const caches = { open: async () => {
    if (storageBlocked) throw new Error('Storage unavailable');
    return { put: async key => writes.push(key), match: async () => new Response('stale shell') };
  } };
  vm.runInNewContext(read('public/sw.js'), { self, Request, Response, URL, caches, fetch });
  const navigation = { method: 'GET', mode: 'navigate', credentials: 'include', redirect: 'manual' };
  for (const [path, status, type, blockStorage = false] of [
    ['/bilety/skaner/42', 0, 'opaqueredirect'],
    ['/bilety/skaner/42', 200, 'basic'],
    ['/bilety/skaner', 403, 'basic'],
    ['/bilety/skaner/42?', 200, 'basic', true],
  ]) {
    storageBlocked = blockStorage;
    response = { status, type, redirected: false, clone() { return this; } };
    const request = { ...navigation, url: origin + path };
    let task;
    listeners.fetch({ request, respondWith(p) { task = p; } });
    assert.equal(await task, response);
    assert.equal(requests.length, 1);
    assert.equal(requests.pop(), request);
    assert.deepEqual(writes, []);
  }
});

test('with storage blocked the scanner can still load JS online and offers a retry when offline', async () => {
  const origin = 'https://test.invalid';
  const listeners = {};
  const self = { location: { origin }, addEventListener(key, fn) { listeners[key] = fn; } };
  const caches = { async open() { throw new Error('Storage unavailable'); } };
  const asset = new Response('/* scanner */');
  const fetch = async req => {
    if (req.url.endsWith('.js')) return asset;
    throw new Error('offline');
  };
  vm.runInNewContext(read('public/sw.js'), { self, Request, Response, URL, caches, fetch });
  const load = (path, mode) => {
    let task;
    listeners.fetch({
      request: { url: origin + path, method: 'GET', mode },
      respondWith(p) { task = p; },
    });
    return task;
  };
  assert.equal(await load('/_next/static/gate.js', 'cors'), asset);
  const retry = await load('/bilety/skaner/42', 'navigate');
  assert.equal(retry.status, 503);
  assert.equal(retry.headers.get('cache-control'), 'no-store');
  assert.match(await retry.text(), /href="\/bilety\/skaner\/42"/);
});

test('the scanner worker leaves gate API calls and links with parameters to the browser', () => {
  const origin = 'https://test.invalid';
  const listeners = {};
  const self = { location: { origin }, addEventListener(key, fn) { listeners[key] = fn; } };
  vm.runInNewContext(read('public/sw.js'), { self, Request, Response, URL });
  for (const [path, method, mode] of [
    ['/bilety/skaner/42?start=1', 'GET', 'navigate'],
    ['/api/tickets/gate/manifest/', 'GET', 'cors'],
    ['/api/tickets/gate/scan/', 'POST', 'cors'],
  ]) {
    listeners.fetch({
      request: { url: origin + path, method, mode },
      respondWith() { assert.fail('Unexpected interception of ' + path); },
    });
  }
});

function publicFile(body, type = 'text/html; charset=utf-8', status = 200) {
  return {
    status, type: 'basic', headers: new Headers({ 'Content-Type': type }),
    text: async () => body, clone() { return this; },
  };
}

test('the offline-ready signal waits for all assets and refuses redirected or missing resources', async () => {
  const listeners = {}, cache = new Map(), origin = 'https://test.invalid';
  const self = { location: { origin }, addEventListener(key, fn) { listeners[key] = fn; } };
  const normalize = key => new URL(key.url || key, origin).pathname;
  const caches = { open: async () => ({
    put: async (req, res) => cache.set(normalize(req), res),
    match: async req => cache.get(normalize(req)),
  }) };
  let release, blocked = false;
  const fetch = async req => {
    if (blocked) return { status: 0, redirected: true, type: 'opaqueredirect' };
    if (normalize(req).includes('reader.js')) await new Promise(resolve => { release = resolve; });
    if (normalize(req).endsWith('.js')) return publicFile('/* script */', 'application/javascript');
    return publicFile('<script src="/_next/static/main.js"></script>');
  };
  vm.runInNewContext(read('public/sw.js'), { self, Request, URL, caches, fetch });
  let task;
  const acks = [];
  const send = () => listeners.message({
    source: { url: origin + '/bilety/skaner/42' },
    data: { type: 'gate-ready', resources: [origin + '/_next/static/reader.js'] },
    ports: [{ postMessage: result => acks.push(result.ready) }], waitUntil(p) { task = p; },
  });
  send();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(acks, []);
  release();
  await task;
  assert.deepEqual(acks, [true]);
  blocked = true;
  send();
  await task;
  assert.deepEqual(acks, [true, false]);
});

test('installing from a gate also prepares the picker and its JS for a cold offline launch', async () => {
  const listeners = {}, cache = new Map();
  const origin = 'https://test.invalid';
  const self = { location: { origin }, addEventListener(key, fn) { listeners[key] = fn; } };
  const key = request => new URL(request.url || request, origin).href.slice(origin.length);
  const caches = { open: async () => ({
    put: async (req, res) => cache.set(key(req), res),
    match: async req => cache.get(key(req)),
  }) };
  let online = true;
  const fetch = async req => {
    if (!online) throw new Error('offline');
    assert.equal(req.credentials, 'omit');
    if (key(req).endsWith('.js')) return publicFile('/* script */', 'text/javascript; charset=utf-8');
    assert.equal(req.cache, 'no-store');
    const script = key(req).endsWith('/42') ? 'gate' : 'chooser';
    const html = '<script src="/_next/static/' + script + '.js"></script>' +
      '<script src="https://external.invalid/_next/static/remote.js"></script><link href="/api/profile">';
    return publicFile(html);
  };
  vm.runInNewContext(read('public/sw.js'), { self, Request, URL, caches, fetch });
  let task;
  listeners.message({ source: { url: origin + '/bilety/skaner/42' },
    data: { type: 'gate-ready', resources: [origin + '/api/tickets/gate/manifest/'] },
    waitUntil(p) { task = p; } });
  await task;
  assert.deepEqual([...cache.keys()].sort(), [
    '/_next/static/chooser.js', '/_next/static/gate.js', '/bilety/skaner', '/bilety/skaner/42',
  ]);
  online = false;
  for (const path of cache.keys()) {
    listeners.fetch({
      request: { url: origin + path, method: 'GET', mode: path.startsWith('/bilety/') ? 'navigate' : 'cors' },
      respondWith(p) { task = p; },
    });
    assert.equal(await task, cache.get(path));
  }
  // Browsers append an empty query when submitting the event number by GET.
  listeners.fetch({
    request: { url: origin + '/bilety/skaner/42?', method: 'GET', mode: 'navigate' },
    respondWith(p) { task = p; },
  });
  assert.equal(await task, cache.get('/bilety/skaner/42'));
  listeners.fetch({
    request: { url: origin + '/bilety/skaner/42?test=1', method: 'GET', mode: 'navigate' },
    respondWith() { assert.fail('scanner cache must ignore URLs containing parameters'); },
  });
});

test('incomplete publication preserves both working offline pages until all new assets are present', async () => {
  const origin = 'https://test.invalid';
  const listeners = {}, cache = new Map(), picker = '/bilety/skaner', gate = picker + '/42';
  const self = { location: { origin }, addEventListener(name, fn) { listeners[name] = fn; } };
  const key = req => new URL(req.url || req, origin).pathname;
  const caches = { open: async name => {
    assert.equal(name, 'gate-scanner-v5');
    return {
      put: async (req, res) => cache.set(key(req), res),
      match: async req => cache.get(key(req)),
    };
  } };
  let version = 1, offline = false, missing = null;
  const script = '/_next/static/gate-2.js';
  const fetch = async req => {
    if (offline) throw new Error('offline');
    const path = key(req);
    if (path === script && missing) return missing;
    if (path.endsWith('.js')) return publicFile('/* ' + version + ' */', 'application/javascript');
    const page = path === picker ? 'picker' : 'gate';
    return publicFile('<script src="/_next/static/' + page + '-' + version + '.js"></script>');
  };
  vm.runInNewContext(read('public/sw.js'), { self, Request, Response, URL, caches, fetch });
  async function prepare() {
    let task, ready;
    listeners.message({
      source: { url: origin + gate + '?start=1' }, data: { type: 'gate-ready' },
      ports: [{ postMessage: reply => { ready = reply.ready; } }], waitUntil(p) { task = p; },
    });
    await task;
    return ready;
  }
  async function load(path) {
    let task;
    listeners.fetch({
      request: { url: origin + path, method: 'GET', mode: path.startsWith(picker) ? 'navigate' : 'cors' },
      respondWith(p) { task = p; },
    });
    return task;
  }
  assert.equal(await prepare(), true);
  const first = [cache.get(gate), cache.get(picker)];
  version = 2;
  for (const bad of [
    publicFile('missing', 'text/plain', 404),
    publicFile('<html>fallback</html>'),
    publicFile('  <!DOCTYPE html>', 'application/javascript'),
    publicFile('/* bad MIME */', 'text/plain'),
    publicFile('', 'text/javascript'),
  ]) {
    missing = bad;
    assert.equal(await prepare(), false);
    assert.equal(cache.has(script), false);
    offline = true;
    assert.equal(await load(gate), first[0]);
    assert.equal(await load(picker), first[1]);
    assert.equal(await load('/_next/static/gate-1.js'), cache.get('/_next/static/gate-1.js'));
    offline = false;
  }
  // Poprzednia wersja workera mogła zapisać stronę zastępczą zamiast pliku JS.
  cache.set(script, publicFile('<html>old fallback</html>'));
  missing = null;
  assert.equal(await prepare(), true);
  offline = true;
  assert.match(await (await load(gate)).text(), /gate-2\.js/);
  assert.match(await (await load(picker)).text(), /picker-2\.js/);
  assert.equal(await (await load(script)).text(), '/* 2 */');
});
