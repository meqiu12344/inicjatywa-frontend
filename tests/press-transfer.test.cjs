const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const axios = require('axios');

const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/lib/api/press.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText;
const transfer = 'e470095d-b96b-4152-b039-b98af8f4e05e';
const response = size => ({
  data: new Blob(['abcd'.slice(0, size)]),
  headers: { 'x-press-transfer': transfer, 'x-press-bytes': '4' },
});

function setup(get) {
  const events = [];
  const timers = new Map();
  const apiClient = { get, post: async (url, body) => events.push([url, body.bytes]) };
  const exports = {};
  vm.runInNewContext(code, {
    exports, AbortController, Blob, URL, require: name => name === './client' ? { apiClient } : axios,
    setTimeout: (callback, ms) => { timers.set(callback, ms); return callback; },
    clearTimeout: callback => timers.delete(callback),
    window: { setTimeout: fn => fn() },
    document: {
      createElement: () => ({ click: () => events.push('download'), remove() {} }),
      body: { appendChild() {} },
    },
  });
  return { events, timers, download: progress => exports.downloadPressResource('/package/', 'test.zip', undefined, progress) };
}

test('timer resets on new bytes; only a complete blob is confirmed once', async () => {
  const progress = [];
  const h = setup(async (url, config) => {
    const [timer] = h.timers.keys();
    assert.equal(config.timeout, 0);
    assert.equal(h.timers.get(timer), 90000);
    config.onDownloadProgress({ loaded: 2, total: 4 });
    assert.equal(h.timers.has(timer), false);
    assert.equal(h.timers.size, 1);
    config.onDownloadProgress({ loaded: 4, total: 4 });
    return response(4);
  });
  await h.download((loaded, total) => progress.push([loaded, total]));
  assert.deepEqual(progress, [[2, 4], [4, 4]]);
  assert.deepEqual(h.events, ['download', ['/press/transfers/' + transfer + '/receipt/', 4]]);
  assert.equal(h.timers.size, 0);
});

test('half of an archive is neither saved nor reported as received', async () => {
  const h = setup(async () => response(2));
  await assert.rejects(h.download(), /część pliku/);
  assert.deepEqual(h.events, []);
});

test('an idle connection is stopped without reporting success', async () => {
  const h = setup(async (url, config) => {
    const [timeout] = h.timers.keys();
    timeout();
    assert.equal(config.signal.aborted, true);
    throw new Error('aborted');
  });
  await assert.rejects(h.download(), /90 sekund/);
  assert.deepEqual(h.events, []);
  assert.equal(h.timers.size, 0);
});
