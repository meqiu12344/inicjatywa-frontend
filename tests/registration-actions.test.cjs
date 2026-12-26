const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/app/moje-wydarzenia/[id]/rejestracje/registrationActions.ts'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const actions = {};
new Function('exports', code)(actions);
const { registrationSummary, messageResult, validCsv } = actions;

test('liczniki są niezależne od ograniczenia strony, wyszukania i filtra statusu', () => {
  for (const total of [101, 201]) {
    const status_counts = { total, pending: 0, confirmed: total, cancelled: 0 };
    for (const count of [1, total]) {
      assert.deepEqual(registrationSummary({ status_counts, count, results: [{}], active_count: total }),
        { ...status_counts, recipients: total });
    }
  }
  const status_counts = { total: 205, confirmed: 201, pending: 1, cancelled: 3 };
  assert.deepEqual(registrationSummary({ count: 3, status_counts, active_count: 202 }),
    { ...status_counts, recipients: 202 });
});

test('nie zastępuj nieznanych danych zerem ani liczbami z pierwszej strony', () => {
  const valid = { total: 101, pending: 0, confirmed: 100, cancelled: 1 };
  assert.equal(registrationSummary(), null);
  assert.equal(registrationSummary({ count: 101, results: Array(100), active_count: 100 }), null);
  for (const invalid of [{ total: 100 }, { cancelled: -1 }, { confirmed: '100' }]) {
    assert.equal(registrationSummary({ active_count: 100, status_counts: { ...valid, ...invalid } }), null);
  }
  assert.equal(registrationSummary({ active_count: 101, status_counts: valid }), null);
});

test('zapisuj tylko właściwy plik CSV, nigdy HTML ani treść odmowy z serwera', () => {
  assert.ok(validCsv(new Blob(['\uFEFFWiersz'], { type: 'text/csv; charset=utf-8' })));
  assert.ok(!validCsv(new Blob([], { type: 'text/csv' })));
  for (const type of ['text/html', 'application/json', 'text/csv2']) {
    assert.ok(!validCsv(new Blob(['test'], { type })));
  }
});

const original = Object.freeze({ subject: 'Temat', message: 'Treść dla uczestników', message_id: 'sample', attempt: 1 });
function reply(request, status, accepted, failed, skipped = 0) {
  return {
    message_id: request.message_id, attempt: request.attempt, status,
    total: 101, success_count: accepted, fail_count: failed, skipped_count: skipped,
  };
}

test('tylko znane błędy uzasadniają nowy numer próby. Temat, treść i identyfikator pozostają te same', () => {
  const failed = messageResult(original, reply(original, 'failed', 0, 101));
  assert.equal(failed.kind, 'failed');
  assert.match(failed.text, /0 z 101/);
  assert.deepEqual(failed.retry, { ...original, attempt: 2 });
  const partial = messageResult(failed.retry, reply(failed.retry, 'partial', 99, 2));
  assert.equal(partial.kind, 'partial');
  assert.match(partial.text, /99 z 101/);
  assert.deepEqual(partial.retry, { ...original, attempt: 3 });
  const sent = messageResult(partial.retry, reply(partial.retry, 'sent', 101, 0));
  assert.equal(sent.kind, 'sent');
  assert.match(sent.text, /Przekazano do wysyłki 101 z 101 wiadomości/);
  assert.equal(sent.retry, null);
});

test('anulowanych zapisów nie kwalifikuj do ponowienia', () => {
  const final = messageResult(original, reply(original, 'skipped', 100, 0, 1));
  assert.equal(final.kind, 'skipped');
  assert.equal(final.retry, null);
  assert.match(final.text, /Pominięto.*\(1\)/);
});

test('niepotwierdzony wynik nie oznacza sukcesu i nie tworzy nowej próby', () => {
  const success = reply(original, 'sent', 101, 0);
  for (const malformed of [undefined, {}, { ...success, message_id: 'other' }, { ...success, attempt: 2 },
    { ...success, total: 102 }, { ...success, success_count: 102, fail_count: -1 }, { ...success, status: 'failed' },
    reply(original, 'sent', 99, 2), reply(original, 'partial', 0, 101), reply(original, 'skipped', 0, 100, 1)]) {
    assert.equal(messageResult(original, malformed), null);
  }
});
