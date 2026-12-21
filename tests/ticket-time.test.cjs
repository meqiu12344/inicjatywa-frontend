const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/lib/ticketTime.ts'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

for (const zone of ['Europe/Warsaw', 'Europe/London', 'America/New_York']) {
  test(`ticket and PNG keep Polish wall time for a device in ${zone}`, () => {
    const saved = process.env.TZ;
    try {
      process.env.TZ = zone;
      const api = {};
      vm.runInNewContext(code, { exports: api });
      const label = (start_date, start_time_unknown = false) => api.ticketStartLabel({start_date, start_time_unknown});
      assert.equal(label('2027-01-03T18:00:00+01:00'), '3 stycznia 2027, 18:00 (czas polski)');
      assert.equal(label('2027-07-01T22:05:00Z'), '2 lipca 2027, 00:05 (czas polski)');
      assert.equal(label('2027-03-28T00:30:00Z'), '28 marca 2027, 01:30 (czas polski)');
      assert.equal(label('2027-03-28T01:30:00Z'), '28 marca 2027, 03:30 (czas polski)');
      assert.equal(label('2027-10-31T02:30:00Z'), '31 października 2027, 03:30 (czas polski)');
      assert.equal(label('2027-07-02T00:00:00+02:00', true), '2 lipca 2027 (godzina niepodana)');
      assert.equal(label('2027-07-02T00:00:00+02:00'), '2 lipca 2027, 00:00 (czas polski)');
      assert.match(label('2027-07-02T12:30:00'), /^Sprawdź termin/);
      assert.match(label('invalid'), /^Sprawdź termin/);
    } finally {
      if (saved === undefined) delete process.env.TZ;
      else process.env.TZ = saved;
    }
  });
}
