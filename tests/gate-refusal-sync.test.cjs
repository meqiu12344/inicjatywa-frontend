const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { JSDOM } = require('jsdom');

const source = ts.transpileModule(fs.readFileSync('src/lib/gate/scanner.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

async function setup(t) {
  const { window } = new JSDOM('', { url: 'https://test.invalid/' });
  t.after(() => window.close());
  const { localStorage } = window;
  const navigator = { onLine: false };
  const now = Date.now();
  const keys = crypto.generateKeyPairSync('ed25519');
  const id = 'discount';
  const msg = Buffer.from(JSON.stringify({ tid: id, ev: 42, exp: Math.floor(now / 1000) + 3600 })).toString('base64url');
  const code = msg + '.' + crypto.sign(null, Buffer.from(msg), keys.privateKey).toString('base64url');
  const rule = { type: 'Ulgowy', required_document: 'Legitymacja' };
  const manifest = { event_id: 42, device_id: 7, signing_enabled: true, valid_count: 1, valid_hashes: [],
    document_checks: { [id]: rule }, public_key: keys.publicKey.export({ format: 'jwk' }).x,
    generated_at: new Date().toISOString(), entry_opens_at: new Date(now - 60000).toISOString(),
    entry_closes_at: new Date(now + 3600000).toISOString() };
  const calls = [];
  const apiClient = { get: async () => ({ data: manifest }), post: async (path, body, config) => {
    calls.push({ path, body, config });
    if (path.endsWith('/refuse/')) return { data: { recorded: true, client_nonce: body.client_nonce, result: body.reason } };
    if (path.endsWith('/reconcile/')) return { data: { results: body.scans.map(row => ({...row, result: 'admit'})) } };
    throw new Error('unexpected path');
  } };
  const gate = {};
  vm.runInNewContext(source, { exports: gate, window, navigator, localStorage, crypto: crypto.webcrypto,
    TextEncoder, TextDecoder, atob, require: () => ({ apiClient }) });
  const token = 'T'.repeat(43);
  gate.setDeviceToken(42, token);
  await gate.fetchManifest(42, token);
  const decision = { code, tid: id, token, ...rule, offline: true };
  return { gate, calls, code, apiClient, localStorage, decision, navigator };
}

test('a refusal stays outside the admission queue and does not spend the ticket', async t => {
  const { gate, calls, decision, code, localStorage } = await setup(t);
  const refuse = () => gate.refuseEntry(42, decision, 'missing_document', 'attempt-1');
  assert.equal((await refuse()).queued, true);
  await refuse();
  assert.equal(gate.getQueueLength(42), 1);
  assert.equal(gate.getQueue(42).length, 0);
  assert(!localStorage.gate_refusals_42.includes(decision.token));
  assert(!localStorage.gate_refusals_42.includes('Legitymacja'));
  assert.equal((await gate.scan(42, code, { online:false })).result, 'document_required');
  assert.equal((await gate.scan(42, code, { online:false, confirmation: decision })).admit, true);
  const summary = await gate.reconcile(42);
  assert.equal(summary.synced, 2);
  assert.equal(summary.rejected, 0);
  assert.equal(calls.length, 2);
  const admission = calls.find(c => c.path.endsWith('/reconcile/'));
  assert.equal(admission.body.scans.length, 1);
  assert.equal(admission.body.scans[0].document_verified, true);
  const refusal = calls.find(c => c.path.endsWith('/refuse/'));
  assert.equal(refusal.body.reason, 'missing_document');
  assert.equal(refusal.body.mode, 'offline');
  assert.equal(refusal.body.device_id, 7);
  assert.equal(refusal.body.document_verified, undefined);
  assert.equal(gate.getQueueLength(42), 0);
});

test('no removal without exact acknowledgement, recovery uses organizer refusal endpoint only', async t => {
  const { gate, apiClient, decision, calls, navigator } = await setup(t);
  navigator.onLine = true;
  const send = apiClient.post;
  apiClient.post = async () => { throw new Error('network'); };
  const result = await gate.refuseEntry(42, {...decision,offline:false}, 'no_entitlement', 'attempt-2');
  assert.equal(result.queued, true);
  apiClient.post = async () => ({data:{ recorded:true, result:'no_entitlement', client_nonce:'wrong' }});
  await gate.reconcile(42);
  assert.equal(gate.getQueueLength(42), 1);
  gate.clearDeviceToken(42);
  assert.equal((await gate.pairDevice(42,'x'.repeat(30))).error, 'pending');
  apiClient.post = send;
  await gate.handoff(42);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/tickets/organizer/event/42/gates/refuse/');
  assert.equal(calls[0].body.client_nonce, 'attempt-2');
  assert.equal(calls[0].config.headers, undefined);
  assert.equal(gate.getQueueLength(42), 0);
});

test('a ticket becoming invalid during a document check cannot be admitted from the old list', async t => {
  const { gate, apiClient, decision, navigator, code } = await setup(t);
  navigator.onLine = true;
  apiClient.post = async () => { throw { response: { status: 409 } }; };
  await assert.rejects(gate.refuseEntry(42, { ...decision, offline: false }, 'missing_document', 'attempt-5'));
  assert.equal((await gate.scan(42, code, { online: false, confirmation: decision })).admit, false);
  assert.equal(gate.getQueueLength(42), 0);
});

for (const transfer of [false, true]) {
  test((transfer ? 'handoff' : 'sync') + ' retires a refusal conflict only after a matching durable receipt', async t => {
    const { gate, apiClient, localStorage, decision } = await setup(t);
    await gate.refuseEntry(42, decision, 'missing_document', 'attempt-4');
    if (transfer) gate.clearDeviceToken(42);
    const sync = () => transfer ? gate.handoff(42) : gate.reconcile(42);
    const receipt = { recorded: true, conflict: true, result: 'missing_document', client_nonce: 'attempt-4' };
    for (const status of [409, 410]) {
      apiClient.post = async () => { throw { response: { status, data: receipt } }; };
      await sync();
      assert.equal(gate.getQueueLength(42), 1);
    }
    for (const change of [{ recorded: false }, { result: 'invalid_document' }, { client_nonce: 'other' }, { conflict: 'yes' }]) {
      apiClient.post = async () => ({ data: { ...receipt, ...change } });
      await sync();
      assert.equal(gate.getQueueLength(42), 1);
      assert.equal(gate.conflicts(42).refusalConflicts, undefined);
    }
    apiClient.post = async (path, body) => {
      assert.equal(path, transfer ? '/tickets/organizer/event/42/gates/refuse/' : '/tickets/gate/refuse/');
      assert.equal(body.client_nonce, receipt.client_nonce);
      return { data: receipt };
    };
    const result = await sync();
    assert.equal(result.refusalConflicts, 1);
    assert.equal(result.synced, 1);
    assert.equal(result.review, 0);
    assert.equal(gate.getQueueLength(42), 0);
    assert.equal(gate.getCachedManifest(42), null);
    assert.equal(localStorage.getItem('gate_refusals_42'), null);
    await sync();
    assert.equal(gate.conflicts(42).refusalConflicts, 1);
    assert.deepEqual(JSON.parse(localStorage.gate_conflicts_42), { duplicates: 0, rejected: 0, refusalConflicts: 1 });
    gate.dismissConflicts(42);
    assert.equal(gate.conflicts(42).refusalConflicts, undefined);
  });
}

test('a changed gate, invalid QR, token or unsupported reason never enters the offline refusal queue', async t => {
  const { gate, decision, calls } = await setup(t);
  for (const change of [{code:'broken'}, {tid:'unknown'}, {code:decision.token}, {token:'different'}]) {
    await assert.rejects(gate.refuseEntry(42, {...decision,...change}, 'missing_document','attempt-3'));
  }
  await assert.rejects(gate.refuseEntry(42, decision, 'free text','attempt-3'));
  assert.equal(gate.getQueueLength(42), 0);
  assert.equal(calls.length, 0);
});
