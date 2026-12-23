const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');

// Run the exact script embedded in the document, before React/Next are available.
const out = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/gate/startup.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: out });

function start(t, path = '/bilety/skaner/1665?start=1', online = true) {
  const { window } = new JSDOM('<!doctype html><body></body>', { url: 'https://site.test' + path });
  t.after(() => window.close());
  const { document, history } = window;
  const next = [];
  let timeout;
  const location = new URL(window.location.href);
  location.replace = url => next.push(new URL(url));
  vm.runInNewContext(out.scannerStartup, {
    window, document, history, location, URL, navigator: { onLine: online },
    setTimeout: fn => { timeout = fn; }, clearTimeout: () => { timeout = null; },
  });
  const emit = type => window.dispatchEvent(new window.Event(type));
  function missing(src = '/_next/static/chunks/old.js') {
    const script = document.createElement('script');
    script.src = src;
    document.head.appendChild(script);
    script.dispatchEvent(new window.Event('error'));
  }
  return { window, document, next, emit, missing, tick: () => timeout?.() };
}

test('pairing fragment is removed before startup, scoped to one event and consumed once', t => {
  const code = '52.temporary_code:abc:' + 'q'.repeat(43);
  const s = start(t, '/bilety/skaner/1686?start=1#pair=' + encodeURIComponent(code));
  const { window } = s;
  assert.equal(window.location.href, 'https://site.test/bilety/skaner/1686?start=1');
  assert.equal(window.history.state, null);
  assert.equal(window.localStorage.length + window.sessionStorage.length, 0);
  assert.equal(window.document.documentElement.outerHTML.includes(code), false);
  assert.equal(window.__ikTakeGatePairing(99), null);
  assert.equal(window.__ikTakeGatePairing(1686), code);
  assert.equal(window.__ikTakeGatePairing(1686), null);
  s.missing();
  assert.equal(s.next[0].hash, '');
});

test('pairing rejects malformed or duplicated values and forgets invitations on exit', t => {
  for (const raw of ['%', 'short', 'x'.repeat(401), 'z'.repeat(40) + '&pair=abc', 'a'.repeat(20) + '%0A']) {
    const s = start(t, '/bilety/skaner/9#pair=' + raw);
    assert.equal(s.window.location.hash, '');
    assert.equal(s.window.__ikTakeGatePairing(9), 'invalid');
  }
  const s = start(t, '/bilety/skaner/9/#pair=' + 'x'.repeat(40));
  s.emit('pagehide');
  assert.equal(s.window.__ikTakeGatePairing(9), null);
});

test('a second QR can be scanned with the scanner tab already open', t => {
  const scope = new JSDOM('', { url: 'https://site.test/bilety/skaner/1686', runScripts: 'outside-only' });
  t.after(() => scope.window.close());
  const { window } = scope;
  window.eval(out.scannerStartup);
  const pairing = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/gate/pairing.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports: pairing, window });
  let received;
  const code = '12.' + 'q'.repeat(22) + ':one:two';
  window.addEventListener('ik:gate-pairing', () => { received = pairing.takeGatePairing(1686); });
  window.history.replaceState({ other: true }, '', '#pair=' + code);
  window.dispatchEvent(new window.Event('hashchange'));
  assert.equal(window.location.hash, '');
  assert.equal(window.history.state.other, true);
  assert.equal(received, code);
  assert.equal(pairing.takeGatePairing(1686), null);
});

test('first scanner load retries one failed local chunk, preserving the event and start link', t => {
  const s = start(t);
  s.missing('https://external.test/_next/static/broken.js');
  s.missing('/other.js');
  assert.equal(s.next.length, 0);
  s.missing();
  s.missing();
  s.emit('load');
  s.tick();
  assert.equal(s.next.length, 1);
  assert.equal(s.next[0].pathname, '/bilety/skaner/1665');
  assert.equal(s.next[0].searchParams.get('start'), '1');
  assert.ok(s.next[0].searchParams.has('_ik_retry'));
});

test('second failure or offline startup offers a manual retry only', t => {
  for (const s of [start(t, '/bilety/skaner?_ik_retry=123'), start(t, '/bilety/skaner', false)]) {
    s.missing();
    s.missing();
    assert.equal(s.next.length, 0);
    const buttons = s.document.querySelectorAll('#ik-scanner-recovery button');
    assert.equal(buttons.length, 1);
    buttons[0].click();
    assert.equal(s.next.length, 1);
    assert.ok(s.next[0].searchParams.has('_ik_retry'));
  }
});

test('ready scanner cleans the retry URL and will never reload during a scan', t => {
  const s = start(t, '/bilety/skaner/1665?start=1&_ik_retry=123#here');
  s.emit('load');
  s.emit('ik:scanner-ready');
  s.missing();
  s.tick();
  assert.equal(s.window.location.href, 'https://site.test/bilety/skaner/1665?start=1#here');
  assert.equal(s.next.length, 0);
  assert.equal(s.document.getElementById('ik-scanner-recovery'), null);
});

test('watchdog handles missing initialization only on the current scanner page', t => {
  const stalled = start(t, '/bilety/skaner');
  stalled.emit('load');
  stalled.tick();
  assert.equal(stalled.next.length, 1);
  for (const path of ['/', '/bilety/skaner/abc', '/bilety/zakup/1665']) {
    const s = start(t, path);
    s.missing();
    s.emit('load');
    s.tick();
    assert.equal(s.next.length, 0);
  }
  const left = start(t);
  left.emit('load');
  left.emit('pagehide');
  left.tick();
  assert.equal(left.next.length, 0);
});

test('a chunk rejection before scanner startup recovers without touching pending scans', t => {
  const s = start(t);
  s.window.localStorage.setItem('gate_queue_1665', 'pending');
  const error = new s.window.Event('unhandledrejection');
  error.reason = { name: 'ChunkLoadError' };
  s.window.dispatchEvent(error);
  assert.equal(s.next.length, 1);
  assert.equal(s.window.localStorage.getItem('gate_queue_1665'), 'pending');
});
