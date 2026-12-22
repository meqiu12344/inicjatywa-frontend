const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const ts = require('typescript');
const file = path.join(__dirname, '../src/app/bilety/organizator/zarzadzaj/[eventId]/saleWindow.ts');
const mod = {};
new Function('exports', ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(mod);
const form = { sales_start_date: '2027-01-01', sales_start_time: '10:10',
  sales_end_date: '2027-01-01', sales_end_time: '20:00' };

test('wyczyszczenie daty lub godziny nie wysyła częściowej zmiany', () => {
  for (const key of Object.keys(form)) {
    const result = mod.saleWindow({ ...form, [key]: '' });
    assert.match(result.error, /datę i godzinę/);
    assert.equal(result.values, undefined);
  }
  assert.match(mod.saleWindow({ ...form, sales_start_time: '20:00' }).error, /Koniec/);
});

test('zmiana godziny zachowuje polski czas, a pozostałe pola nie tracą sekund', () => {
  const saved = { sales_start: '2027-01-01T10:10:42+01:00', sales_end: '2027-01-01T19:00:00+01:00' };
  assert.deepEqual(mod.saleWindow(form, saved).values, { ...saved, sales_end: '2027-01-01T20:00' });
  assert.equal(mod.saleWindow(form).values.sales_start, '2027-01-01T10:10');
});
