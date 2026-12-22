const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/lib/calendarMonth.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const calendar = {};
new Function('exports', 'require', outputText)(calendar, require);
const january = new Date(2027, 0, 1);
const item = id => ({ id, title: 'Test ' + id, is_permanent: id > 200,
  recurrence: id === 101 ? 'weekly' : undefined,
  occurrences: id === 101 ? [{ start: '2027-01-03T11:00:00Z' }] : [],
  organizer_id: 7, promotion_id: 12, image: '/not-used.jpg' });

for (const count of [0, 99, 100, 101, 244]) {
  test('calendar loads all ' + count + ' items, including recurring and permanent events', async () => {
    const records = Array.from({ length: count }, (_, i) => item(i + 1));
    const pages = [];
    const data = await calendar.fetchCalendarMonth(january, async params => {
      const { date_from, date_to, page, page_size } = params;
      assert.equal(date_from, '2027-01-01');
      assert.equal(date_to, '2027-01-31');
      assert.equal(page_size, 100);
      pages.push(page);
      return { count, results: records.slice((page - 1) * 100, page * 100),
        next: page * 100 < count ? '/events/?page=' + (page + 1) : null };
    });
    assert.deepEqual(data.map(x => x.id), records.map(x => x.id));
    assert.deepEqual(pages, Array.from({ length: Math.max(1, Math.ceil(count / 100)) }, (_, i) => i + 1));
    if (count > 100) {
      assert.deepEqual(data[100].occurrences, records[100].occurrences);
      assert.equal(data[100].promotion_id, 12);
      assert.equal(data[100].organizer_id, 7);
      assert.equal(data[100].image, undefined);
    }
    if (count > 200) assert.ok(data.at(-1).is_permanent);
  });
}

test('calendar rejects failed, missing and repeated pages instead of displaying partial data', async () => {
  for (const reason of ['failed', 'missing', 'repeated', 'changed']) {
    await assert.rejects(calendar.fetchCalendarMonth(january, async ({ page }) => {
      if (page > 2) throw new Error('Loop');
      if (page === 2 && reason === 'failed') throw new Error('offline');
      return { count: reason === 'changed' && page === 2 ? 3 : 2,
        results: [item(reason === 'repeated' ? 1 : page)],
        next: reason === 'missing' || page === 2 ? null : 'next' };
    }), /offline|pełnego miesiąca/);
  }
});

test('selected day stays inside the displayed month, including on return and leap days', () => {
  const day = (date, preferred) => calendar.dayForMonth(date, '2026-12-22', preferred).getDate();
  assert.equal(day(january, '2026-12-22'), 1);
  assert.equal(day(january, '2027-01-17'), 17);
  assert.equal(day(new Date(2026, 11, 1)), 22);
  assert.equal(day(new Date(2027, 1, 1), '2027-02-29'), 1);
  assert.equal(day(new Date(2028, 1, 1), '2028-02-29'), 29);
});
