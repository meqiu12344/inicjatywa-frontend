const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const slot = 'ad-banner-2';
const rows = Array.from({ length: 13 }, (_, index) => ({
  id: index + 1, title: 'Reklama ' + (index + 1), status: 'active', ad_slot: index === 12 ? slot : null,
}));
const first = { results: rows.slice(0, 12), count: 13, next: 'https://api.example/api/advertisements/admin/?page=2' };
const last = { results: rows.slice(12), count: 13, next: null };

function harness(data = [first, last]) {
  const reads = [];
  const writes = [];
  const apiClient = {
    async get(url, options) {
      const parsed = new URL(url, 'https://local.example');
      assert.equal(parsed.origin, 'https://local.example');
      assert.equal(parsed.pathname, '/advertisements/admin/');
      const page = Number(options?.params?.page || parsed.searchParams.get('page') || 1);
      reads.push(page);
      const response = data[page - 1];
      if (response instanceof Error) throw response;
      return { data: response };
    },
    async patch(url, fields) {
      writes.push([url, fields.get('ad_slot')]);
      return { data: rows[0] };
    },
  };
  const filename = path.join(__dirname, '../src/lib/api/ads.ts');
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { FormData, exports, require: () => ({ apiClient }) }, { filename });
  return { api: exports.adsApi, reads, writes };
}

test('biblioteka i zajętość miejsc obejmują trzynastą reklamę z tej samej odpowiedzi', async () => {
  const { api, reads } = harness();
  const ads = await api.getAds();
  assert.equal(ads.length, 13);
  assert.equal(ads[12].id, '13');
  const slots = await api.getSlots(ads);
  assert.equal(slots.find(s => s.id === slot).adId, '13');
  assert.deepEqual(reads, [1, 2]);
});

test('zastąpienie reklamy zwalnia poprzednie przypisanie z drugiej strony', async () => {
  const { api, writes } = harness();
  await api.assignAd(slot, '1');
  assert.deepEqual(writes, [
    ['/advertisements/admin/13/', ''],
    ['/advertisements/admin/1/', slot],
  ]);
});

test('zmiana przypisania lub niedostępna reklama nie zwalnia widocznego miejsca', async () => {
  const { api, writes } = harness();
  await assert.rejects(api.assignAd(slot, '1', null));
  await assert.rejects(api.assignAd(slot, '14', '13'));
  await api.assignAd(slot, '13', '13');
  assert.equal(writes.length, 0);
});

test('wstrzymana reklama na ostatniej stronie nadal zajmuje miejsce', async () => {
  const paused = { ...last, results: [{ ...rows[12], status: 'paused' }] };
  const { api } = harness([first, paused]);
  assert.equal((await api.getSlots()).find(s => s.id === slot).adId, '13');
});

test('błąd, zmiana liczby lub powtórzenie strony blokują przypisanie i pozornie pustą listę', async () => {
  for (const pages of [
    [first, new Error('HTTP 503')],
    [first, { ...last, count: 12 }],
    [first, first],
    [first, { ...last, results: [] }],
    [{ ...first, next: null }],
    [first, { ...last, results: [rows[0]] }],
    ['<html>'],
  ]) {
    const { api, writes } = harness(pages);
    await assert.rejects(api.getAds());
    await assert.rejects(api.assignAd(slot, '1'));
    assert.equal(writes.length, 0);
  }
});

test('pusta lista i starsza odpowiedź bez podziału na strony nadal działają', async () => {
  for (const data of [{ results: [], next: null, count: 0 }, []]) {
    const { api } = harness([data]);
    assert.equal((await api.getAds()).length, 0);
    assert.ok((await api.getSlots()).every(s => s.adId === null));
  }
  assert.equal((await harness([rows]).api.getSlots()).find(s => s.id === slot).adId, '13');
});
