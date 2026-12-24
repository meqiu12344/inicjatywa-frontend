const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src/lib', file + '.ts'), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', js)(exports, name => {
    assert.ok(Object.hasOwn(dependencies, name), name);
    return dependencies[name];
  });
  return exports;
}

const filters = load('areaFilters');
const { defaultArea, matchArea, scopeFor, multipleFilters } = filters;
const combo = { period: 'weekend', free: true, newest: true };

test('Date, price and order can be combined without changing recurring event dates', () => {
  const rows = [{ id: 8, event_type: 'free', start: 'Saturday' }, { id: 6, event_type: 'paid' }, { id: 4, event_type: 'free', start: 'Sunday' }];
  const rank = [{ id: 4, start: 'Monday' }, { id: 6 }, { id: 8 }];
  for (const period of ['all', 'today', 'weekend']) for (const free of [false, true]) for (const newest of [false, true]) {
    const f = { period, free, newest };
    assert.equal(scopeFor(f), period !== 'all' ? period : newest ? 'new' : free ? 'free' : 'all');
    assert.equal(multipleFilters(f), [period !== 'all', free, newest].filter(Boolean).length > 1);
    const results = matchArea(rows, f, rank);
    assert.deepEqual(results.map(e => e.id), (newest ? [4, 6, 8] : [8, 6, 4]).filter(id => id !== 6 || !free));
    assert.equal(results.find(e => e.id === 4).start, 'Sunday');
  }
  assert.deepEqual(rows.map(e => e.id), [8, 6, 4]);
  assert.equal(multipleFilters(defaultArea), false);
});

function endpoints(get) {
  const deps = { './client': { apiClient: { get } }, '../areaFilters': filters,
    '../eventCalendar': { warsawToday: () => '2026-12-25' }, '@tanstack/react-query': { queryOptions: q => q } };
  const map = load('api/eventMap', deps);
  const home = load('api/homeDiscovery', { ...deps, './eventMap': map });
  return { ...map, ...home };
}

const signal = new AbortController().signal;

test('Test map uses only pins from the test server, requested dates, distance and current prices', async () => {
  const { localEvents } = endpoints(async (url, { params }) => {
    if (url === '/events/globe/') return { data: [1, 2, 3].map(id => ({ id, lat: id === 3 ? 53 : 50, lng: 20 })) };
    if (url === '/events/city-coords/') return { data: { lat: 50, lng: 20 } };
    assert.equal(url, '/events/');
    assert.equal(params.ordering, '-created_at');
    assert.equal(params.date_from, '2026-12-26');
    assert.equal(params.date_to, '2026-12-27');
    return { data: { results: [4, 3, 2, 1].map(id => ({ id, event_type: id === 1 ? 'paid' : 'free' })), next: null } };
  });
  const result = await localEvents(undefined, 'Kraków', 25, combo).queryFn({ signal });
  assert.deepEqual(result.events.map(event => event.id), [2]);
});

test('An expired visit is not replaced with the next occurrence outside the selected period', async () => {
  const past = { start: '2000-01-01T10:00:00Z', end: '2000-01-01T11:00:00Z' };
  const later = { start: '2100-01-01T10:00:00Z', end: '2100-01-01T11:00:00Z' };
  const { readArea } = endpoints(async url => {
    if (url === '/events/globe/') return { data: [1, 2].map(id => ({ id, lat: 50, lng: 20 })) };
    return { data: { results: [1, 2].map(id => ({ id, recurrence: 'weekly', next_occurrence: later,
      occurrences: id === 1 ? [past] : [past, later] })), next: null } };
  });
  const result = await readArea('', 25, { ...defaultArea, period: 'today' }, signal);
  assert.deepEqual(result.events.map(event => [event.id, event.start]), [[2, later.start]]);
});
