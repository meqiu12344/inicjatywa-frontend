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

test('Home combines filters before the 12 item limit and keeps paginated map results in sync', async () => {
  const paid = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, event_type: 'paid' }));
  const free = [21, 22].map(id => ({ id, event_type: 'free', start: 'Sunday' }));
  const { localEvents } = endpoints(async (url, { params: p }) => {
    assert.equal(url, '/auth/initiative/map/');
    assert.equal(p.city, 'Kraków');
    assert.equal(p.radius_km, 25);
    if (p.scope === 'new') return { data: { owner_id: 1, events: [{ id: 22 }, { id: 21 }], next: null } };
    assert.equal(p.scope, 'weekend');
    return { data: { owner_id: 1, events: p.page === 1 ? paid : [paid[11], ...free], next: p.page === 1 ? 2 : null } };
  });
  const result = await localEvents(1, 'Kraków', 25, combo).queryFn({ signal });
  assert.deepEqual(result.events, [free[1], free[0]]);
});

test('Do not merge results from different accounts or retry a circular next page', async () => {
  for (const [owner_id, next] of [[2, null], [1, 1]]) {
    const { readArea } = endpoints(async () => ({ data: { owner_id, events: [], next } }));
    await assert.rejects(() => readArea(1, '', 25, defaultArea, signal), /konto|numeracji/);
  }
});
