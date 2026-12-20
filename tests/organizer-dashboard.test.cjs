const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load() {
  const file = path.join(__dirname, '../src/app/moje-wydarzenia/statystyki/report.ts');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  const anchor = { click() { anchor.clicked = true; } };
  vm.runInNewContext(code, {
    exports, Blob, setTimeout() {},
    document: { createElement: () => anchor },
    URL: { createObjectURL(blob) { anchor.blob = blob; return 'blob:report'; } },
  });
  return { ...exports, anchor };
}

test('Organizer dashboard distinguishes missing denominators from zero activity', () => {
  const { rate } = load();
  assert.equal(rate(0, 0), '—');
  assert.equal(rate(0, 3), '0%');
  assert.equal(rate(1, 8), '12,5%');
});

test('Comparison labels preserve both years and hidden events are not marked public', () => {
  const { dates, status } = load();
  assert.equal(dates([{ date: '2025-12-29' }, { date: '2026-01-04' }]), '29 gru 2025 – 4 sty 2026');
  assert.equal(status({ status: 'public', visible: false }), 'Ukryte');
});

test('Organizer CSV contains the selected dates, safely quoted titles and no private fields', async () => {
  const { downloadReport, anchor, metrics } = load();
  const event = { id: 11, quality: { score: 75 }, status: 'public', visible: true, title: '  =SUM(2;3) "A"\r\nB', email: 'private@example.test' };
  for (const key of Object.keys(metrics)) event[key] = 4;
  downloadReport([event], [{ date: '2026-03-01' }, { date: '2026-03-07' }]);
  assert.ok(anchor.clicked);
  assert.equal(anchor.download, 'wydarzenia-2026-03-01-2026-03-07.csv');
  const output = await anchor.blob.text();
  assert.equal(output.split('\n').length, 2);
  assert.ok(output.includes(`"2026-03-01";"2026-03-07";"11";"'  =SUM(2;3) ""A""  B"`));
  assert.ok(output.includes('"Jakość (0–100)"') && output.includes('"Opublikowane";"75"'));
  assert.ok(!output.includes('private') && !output.includes('obserwacje profilu'));
});

test('The table and CSV both use the same effective status as the organizer list', async () => {
  const { downloadReport, anchor, metrics, status } = load();
  const rows = [
    { status: 'public', organizer_status: { code: 'ended', label: 'Zakończone' } },
    { status: 'hidden', organizer_status: { code: 'rejected', label: 'Odrzucone — wymaga poprawy' } },
  ].map((item, id) => ({ ...item, id, visible: true, title: 'Próba',
    ...Object.fromEntries(Object.keys(metrics).map(key => [key, 0])) }));
  downloadReport(rows, [{ date: '2026-03-23' }]);
  const output = await anchor.blob.text();
  for (const row of rows) {
    assert.equal(status(row), row.organizer_status.label);
    assert.ok(output.includes('"' + row.organizer_status.label + '"'));
  }
  assert.ok(!output.includes('Ukryte') && !output.includes('Opublikowane'));
});
