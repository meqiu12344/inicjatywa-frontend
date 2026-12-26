const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const jsx = require('react/jsx-runtime');
const { renderToStaticMarkup } = require('react-dom/server');

const emptyResults = { count: 0, next: null, previous: null, results: [] };

function loader(overrides = {}, globals = {}) {
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
    const code = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2017 },
    }).outputText;
    const module = { exports: {} };
    cache.set(file, module.exports);
    vm.runInNewContext(code, { module, exports: module.exports, Date, Intl, URLSearchParams, setTimeout, clearTimeout, ...globals,
      require: name => {
        if (name in overrides) return overrides[name];
        if (name === '@/lib/classification') return load('lib/classification.ts');
        if (name === '@/components/events/ClassificationPicker') return load('components/events/ClassificationPicker.tsx');
        if (name === '@/components/events/EventPoster') return load('components/events/EventPoster.tsx');
        if (name === '@/lib/utils/polish') return load('lib/utils/polish.ts');
        if (name === '@/lib/searchView') return load('lib/searchView.ts');
        if (name === '@/lib/searchFilters') return load('lib/searchFilters.ts');
        if (name === '@/lib/eventCalendar') return load('lib/eventCalendar.ts');
        if (name === '@/lib/eventUtils') return load('lib/eventUtils.ts');
        if (name === '@/lib/eventWhen') return load('lib/eventWhen.ts');
        if (name === '@/lib/returnContext') return load('lib/returnContext.ts');
        if (name === './SearchPageClient') return { default: () => null, __esModule: true };
        return require(name);
      },
    });
    return module.exports;
  }
  return load;
}

const utils = loader()('lib/searchFilters.ts');
const location = query => utils.readSearchLocation(new URLSearchParams(query));
const apiQuery = query => new URLSearchParams(utils.searchFiltersKey(utils.searchFiltersFromParams(Object.fromEntries(new URLSearchParams(query)))));

test('a region is local by default and old nationwide=false links remain local', () => {
  for (const query of ['region=Dolnośląskie', 'region=Dolnośląskie&nationwide=false']) {
    const filters = utils.searchLocationFilters(location(query));
    assert.equal(filters.region, 'Dolnośląskie');
    assert.equal(filters.include_nationwide, undefined);
    assert.equal(filters.location_type, undefined);
  }
});

test('adding nationwide events requires an explicit flag and survives URL round trips', () => {
  const state = location('region=Dolnośląskie&nationwide=true');
  assert.equal(utils.searchLocationFilters(state).include_nationwide, true);
  const params = new URLSearchParams();
  utils.writeSearchLocation(params, state);
  assert.equal(params.get('nationwide'), 'true');
  assert.equal(apiQuery(params.toString()).get('include_nationwide'), 'true');
  assert.equal(apiQuery('nationwide=true').has('include_nationwide'), false);
});

test('nationwide-only mode clears geographical and online constraints consistently', () => {
  const state = location('location_type=nationwide&region=Dolnośląskie&city=Wrocław&radius_km=25&radius_city=Wrocław&online=true&nationwide=true');
  assert.equal(state.region, '');
  assert.equal(state.city, '');
  assert.equal(state.useRadius, false);
  assert.equal(state.onlineOnly, false);
  const filters = utils.searchLocationFilters(state);
  assert.deepEqual(Object.keys(filters), ['location_type']);
  assert.equal(filters.location_type, 'nationwide');
  const params = new URLSearchParams();
  utils.writeSearchLocation(params, state);
  assert.equal(params.toString(), 'location_type=nationwide');
});

test('nationwide-only and regional queries preserve date, category, search, ordering and page filters', () => {
  const params = apiQuery('location_type=nationwide&categories=1,%202,invalid&q=Rekolekcje&date_from=2026-11-01&date_to=2026-12-01&event_type=free&ordering=-start_date&page=3');
  assert.equal(params.get('location_type'), 'nationwide');
  assert.deepEqual(params.getAll('categories'), ['1', '2']);
  assert.equal(params.get('search'), 'Rekolekcje');
  assert.equal(params.get('date_from'), '2026-11-01');
  assert.equal(params.get('date_to'), '2026-12-01');
  assert.equal(params.get('event_type'), 'free');
  assert.equal(params.get('ordering'), '-start_date');
  assert.equal(params.get('page'), '3');
});

test('radius queries keep region constraints and online queries never claim nationwide inclusion', () => {
  const radius = apiQuery('region=Małopolskie&city=Kraków&radius_km=30');
  assert.equal(radius.get('radius_city'), 'Kraków');
  assert.equal(radius.get('radius_km'), '30');
  assert.equal(radius.get('region'), 'Małopolskie');
  assert.equal(radius.has('city'), false);
  const online = apiQuery('region=Pomorskie&online=true&nationwide=true');
  assert.equal(online.get('online'), 'true');
  assert.equal(online.has('include_nationwide'), false);
});

function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  if (React.isValidElement(node)) return textOf(node.props.children);
  return typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}

function searchView(query = '', initialOverrides = {}, classificationState = {}, cities = {}, now = '2026-12-25T23:15:00Z') {
  const states = [];
  const nodes = [];
  const effects = [];
  let stateIndex = 0;
  let searchOptions;
  let classificationOptions;
  const urlParams = new URLSearchParams(query);
  const location = new URL('/szukaj' + (query ? '?' + query : ''), 'https://example.com');
  const history = { replaceState: (_state, _unused, url) => { location.href = new URL(url, location).href; } };
  const apiCalls = [];
  const overrides = {
    react: { ...React,
      useState: initial => {
        const index = stateIndex++;
        if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial;
        return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
      },
      useMemo: callback => callback(), useCallback: callback => callback,
      useRef: value => ({ current: value }), useEffect: callback => effects.push(callback),
    },
    'react/jsx-runtime': {
      ...jsx,
      jsx: (...args) => { const node = jsx.jsx(...args); nodes.push(node); return node; },
      jsxs: (...args) => { const node = jsx.jsxs(...args); nodes.push(node); return node; },
    },
    'next/navigation': { usePathname: () => '/szukaj', useSearchParams: () => urlParams },
    'next/link': { __esModule: true, default: ({ children, ...rest }) => React.createElement('a', rest, children) },
    'next/image': { __esModule: true, default: () => null },
    '@/components/initiative/WatchButtons': { WatchableEventLink: ({ event, children, ...rest }) => React.createElement('a', rest, children) },
    '@/components/events/EventCard': { EventCard: ({ event }) => React.createElement('p', null, event.title), EventCardSkeleton: () => null },
    '@/lib/api/events': {
      eventsApi: { getEvents: async filters => { apiCalls.push(filters); return emptyResults; } },
      categoriesApi: { getCategories: async () => categoryList },
      classificationApi: { getDimensions: async () => dimensions },
    },
    '@tanstack/react-query': { useQuery: config => {
      if (config.queryKey[0] === 'event-cities') {
        return { data: cities[config.queryKey[1]] ?? [], isFetching: false, isError: false };
      }
      if (config.queryKey[0] === 'search') {
        searchOptions = config;
        return { data: config.initialData || emptyResults, isLoading: false, isFetching: false, refetch: () => {} };
      }
      if (config.queryKey[0] === 'classification') {
        classificationOptions = config;
        return { data: config.initialData, isFetching: false, isError: false, refetch: () => {}, ...classificationState };
      }
      if (config.queryKey[0] === 'categories') return { data: config.enabled ? categoryList : undefined };
      return { data: [] };
    } },
  };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return Date.parse(now); }
  }
  const callbacks = {};
  const window = { location, history, addEventListener(name, fn) { callbacks[name] = fn; }, removeEventListener() {} };
  const load = loader(overrides, { window, document: window, Date: Clock });
  const Page = load('app/szukaj/SearchPageClient.tsx').default;
  const props = { initialResults: emptyResults, initialResultsKey: apiQuery(query).toString(), initialClassification: [], today: load('lib/eventCalendar.ts').warsawToday(), ...initialOverrides };
  let html;
  function render() {
    stateIndex = 0; nodes.length = 0; effects.length = 0;
    html = renderToStaticMarkup(React.createElement(Page, props));
    effects.forEach(callback => { const cleanup = callback(); if (typeof cleanup === 'function') cleanup(); });
    return html;
  }
  render();
  return {
    get html() { return html; }, get options() { return searchOptions; }, get classificationOptions() { return classificationOptions; }, get url() { return location.pathname + location.search; }, apiCalls,
    click(label) {
      const button = nodes.find(node => node.type === 'button' && textOf(node.props.children).trim().startsWith(label));
      assert.ok(button, `Button ${label}`); button.props.onClick(); render();
    },
    editCity(value) {
      nodes.find(node => node.type === 'input' && node.props['aria-label'] === 'Miasto').props.onChange({ target: { value } });
      render();
    },
    focusAt(instant) { now = instant; callbacks.focus?.(); render(); },
    editDate(index, value) {
      nodes.filter(node => node.type === 'input' && node.props.type === 'date')[index].props.onChange({ target: { value } });
      render();
    },
    submit() {
      nodes.find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
      render(); // Suggestions for the submitted text, even before debounce.
      render(); // Selection applied after the query resolves.
    },
    selectRegion(region) {
      if (!nodes.some(node => node.type === 'select' && node.props.id === 'search-region')) this.click('Więcej filtrów');
      nodes.find(node => node.type === 'select' && node.props.id === 'search-region').props.onChange({ target: { value: region } });
      render();
    },
  };
}

test('promoted search preserves the same filter while hydrating, paging and narrowing a region', async () => {
  const view = searchView('promoted=true&page=2&q=Spotkanie&ordering=-start_date');
  const filters = view.options.queryKey[1];
  assert.equal(filters.promoted, true);
  assert.equal(filters.page, 2);
  assert.equal(view.options.initialData, emptyResults);
  assert.equal(view.options.placeholderData, undefined);
  assert.ok(view.html.includes('aria-label="Usuń filtr Tylko promowane"'));
  const params = new URL(view.url, 'https://example.com').searchParams;
  assert.equal(params.get('promoted'), 'true');
  assert.equal(params.get('page'), '2');
  await view.options.queryFn();
  assert.equal(view.apiCalls[0].promoted, true);
  view.selectRegion('Pomorskie');
  assert.equal(view.options.queryKey[1].page, 1);
  assert.equal(view.options.queryKey[1].promoted, true);
  assert.equal(view.options.queryKey[1].ordering, '-start_date');
  assert.equal(view.options.queryKey[1].search, 'Spotkanie');
});

test('removing the promoted chip keeps the other filters and clear-all also removes promoted', () => {
  const view = searchView('promoted=true&page=2&region=Pomorskie');
  view.click('Tylko promowane');
  assert.equal(view.options.queryKey[1].promoted, undefined);
  assert.equal(view.options.queryKey[1].page, 1);
  assert.equal(view.options.queryKey[1].region, 'Pomorskie');
  assert.equal(view.url, '/szukaj?region=Pomorskie');
  const promoted = searchView('promoted=true');
  promoted.click('Wyczyść filtry');
  assert.equal(promoted.url, '/szukaj');
  assert.equal(promoted.options.queryKey[1].promoted, undefined);
  assert.equal(apiQuery('promoted=false').has('promoted'), false);
});

test('region UI explains exclusion and only offers nationwide inclusion as an unselected option', () => {
  const view = searchView('region=Dolnośląskie');
  assert.ok(view.html.includes('Wydarzenia ogólnopolskie są pomijane'));
  assert.ok(view.html.includes('Dołącz ogólnopolskie'));
  assert.equal(view.options.queryKey[1].include_nationwide, undefined);
  assert.equal(view.options.initialData, emptyResults);
  assert.equal(new URL(view.url, 'https://example.com').searchParams.has('nationwide'), false);
});

test('selecting a different region cannot seed its query with the previous region results', async () => {
  const view = searchView('region=Pomorskie', { initialResults: { ...emptyResults, count: 1, results: [{ id: 1, title: 'Wydarzenie z Pomorza' }] } });
  assert.ok(view.html.includes('Wydarzenie z Pomorza'));
  view.selectRegion('Dolnośląskie');
  assert.equal(view.options.queryKey[1].region, 'Dolnośląskie');
  assert.equal(view.options.initialData, undefined);
  assert.equal(view.options.placeholderData, undefined);
  await view.options.queryFn();
  assert.equal(view.apiCalls[0].region, 'Dolnośląskie');
  assert.ok(!view.html.includes('Wydarzenie z Pomorza'));
});

test('user can explicitly add nationwide events and a new region returns to local-only results', () => {
  const view = searchView('region=Pomorskie');
  view.click('Dołącz ogólnopolskie');
  assert.equal(view.options.queryKey[1].include_nationwide, true);
  assert.ok(view.html.includes('włączono opcję „Dołącz ogólnopolskie”'));
  assert.equal(new URL(view.url, 'https://example.com').searchParams.get('nationwide'), 'true');
  view.selectRegion('Śląskie');
  assert.equal(view.options.queryKey[1].include_nationwide, undefined);
  assert.ok(view.html.includes('Wydarzenia ogólnopolskie są pomijane'));
});

test('nationwide-only button clears geographical constraints, preserves other filters and resets page', () => {
  const view = searchView('region=Pomorskie&radius_km=30&radius_city=Gdańsk&online=true&categories=2&date_from=2026-11-01&page=4');
  view.click('Tylko ogólnopolskie');
  const filters = view.options.queryKey[1];
  assert.equal(filters.location_type, 'nationwide');
  for (const key of ['region', 'city', 'radius_km', 'radius_city', 'online']) assert.equal(filters[key], undefined, key);
  assert.equal(filters.categories[0], 2);
  assert.equal(filters.date_from, '2026-11-01');
  assert.equal(filters.page, 1);
  assert.ok(view.html.includes('Nie są przypisane do jednego województwa'));
});

test('clear filters restores the unfiltered list without implicitly adding nationwide to a later region', () => {
  const view = searchView('location_type=nationwide');
  view.click('Wyczyść filtry');
  assert.equal(view.options.queryKey[1].location_type, undefined);
  view.selectRegion('Pomorskie');
  assert.equal(view.options.queryKey[1].include_nationwide, undefined);
});

test('server-rendered search passes the exact filter key used to request regional and nationwide data', async () => {
  for (const query of ['region=Dolnośląskie', 'region=Śląskie&nationwide=true', 'location_type=nationwide&region=Pomorskie&online=true']) {
    const requests = [];
    const load = loader({ '@/lib/env': { getBackendUrl: () => 'https://backend.example' } }, {
      fetch: async url => { requests.push(url); return { ok: true, json: async () => url.includes('/classification/') ? { fields: dimensions } : emptyResults }; },
    });
    const Page = load('app/szukaj/page.tsx').default;
    const element = await Page({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))) });
    assert.equal(element.props.initialResultsKey, apiQuery(query).toString());
    assert.equal(element.props.initialClassification, dimensions);
    assert.equal(requests.find(url => url.includes('/events/')), `https://backend.example/api/events/?${element.props.initialResultsKey}`);
    const view = searchView(query, { initialResultsKey: element.props.initialResultsKey });
    assert.equal(view.options.initialData, emptyResults);
  }
});

test('Zapisana data ma pierwszeństwo przed nieaktualnym lub nieznanym skrótem terminu', () => {
  for (const preset of ['today', 'tomorrow', 'weekend', 'month', 'obcy']) {
    const view = searchView('date_from=2026-12-24&date_to=2026-12-24&preset=' + preset + '&q=Msza&page=2');
    assert.doesNotMatch(view.url, /preset=/);
    assert.match(view.html, /24 gru 2026/);
    assert.doesNotMatch(view.html, /aria-label="Dziś" aria-pressed="true"/);
    assert.equal(view.options.queryKey[1].date_from, '2026-12-24');
    assert.equal(view.options.queryKey[1].date_to, '2026-12-24');
    assert.equal(view.options.queryKey[1].search, 'Msza');
    assert.equal(view.options.queryKey[1].page, 2);
    assert.equal(view.options.initialData, emptyResults);
  }
});

test('Skróty liczą daty według Warszawy również w otwartej karcie i podczas zmiany czasu', () => {
  const view = searchView('city=Kraków&page=3');
  view.click('Dziś');
  assert.equal(view.options.placeholderData, undefined);
  assert.equal(view.options.queryKey[1].date_from, '2026-12-26');
  assert.equal(view.options.queryKey[1].page, 1);
  assert.match(view.url, /preset=today/);
  view.focusAt('2026-12-26T23:01:00Z');
  assert.doesNotMatch(view.url, /preset=/);
  assert.match(view.html, /26 gru 2026/);
  view.click('Dziś');
  assert.equal(view.options.queryKey[1].date_to, '2026-12-27');
  view.focusAt('2027-03-28T22:01:00Z');
  view.click('Jutro');
  assert.equal(view.options.queryKey[1].date_from, '2027-03-30');
  view.click('Ten miesiąc');
  assert.equal(view.options.queryKey[1].date_from, '2027-03-29');
  assert.equal(view.options.queryKey[1].date_to, '2027-03-31');
  view.click('Ten weekend');
  assert.equal(view.options.queryKey[1].date_from, '2027-04-03');
  assert.equal(view.options.queryKey[1].date_to, '2027-04-04');
});

test('Błędny zakres w adresie nie trafia do API ani z SSR, ani z przeglądarki', () => {
  for (const range of ['date_from=nie-data', 'date_to=2026-02-29', 'date_from=0000-01-01', 'date_from=2026-02-30', 'date_from=2026-02-28&date_to=2026-02-01']) {
    const query = range + '&city=Kraków&preset=today';
    const view = searchView(query);
    assert.equal(view.options.initialData, emptyResults);
    assert.equal(view.options.queryKey[1].date_from, undefined);
    assert.equal(view.options.queryKey[1].date_to, undefined);
    assert.equal(view.options.queryKey[1].city, 'Kraków');
    assert.doesNotMatch(apiQuery(query).toString(), /date_from|date_to/);
    assert.doesNotMatch(view.url, /date_from|date_to|preset/);
    assert.match(view.html, /Pominięto nieprawidłowy zakres dat/);
  }
  assert.equal(apiQuery('date_to=2028-02-29').get('date_to'), '2028-02-29');
});

test('Wpisanie początku po końcu zachowuje oba pola, bez zmiany zapytania do poprawienia zakresu', () => {
  const view = searchView('date_from=2026-12-24&date_to=2026-12-25&page=2');
  view.click('Więcej filtrów');
  const before = view.url;
  view.editDate(0, '2026-12-28');
  assert.match(view.html, /value="2026-12-28"/);
  assert.match(view.html, /value="2026-12-25"/);
  assert.match(view.html, /role="alert"/);
  assert.equal(view.url, before);
  assert.equal(view.options.queryKey[1].date_from, '2026-12-24');
  view.editDate(1, '2026-12-30');
  assert.equal(view.options.queryKey[1].date_from, '2026-12-28');
  assert.equal(view.options.queryKey[1].date_to, '2026-12-30');
  assert.equal(view.options.queryKey[1].page, 1);
});

test('participation form is a separate filter from categories and ignores unknown forms', () => {
  assert.deepEqual([...utils.readParticipation('hybrid,broadcast,nationwide,nieznana')], ['hybrid', 'broadcast']);
  const params = apiQuery('categories=4&participation=online,hybrid');
  assert.deepEqual(params.getAll('participation'), ['online', 'hybrid']);
  assert.deepEqual(params.getAll('categories'), ['4']);
  assert.equal(apiQuery('categories=4').has('participation'), false);
});

test('resources without a date get their own section only when results are sorted by date', () => {
  const events = [{ is_resource: false }, { is_resource: false }, { is_resource: true }, { is_resource: true }];
  assert.equal(utils.resourceSectionIndex(events, 'start_date'), 2);
  assert.equal(utils.resourceSectionIndex(events, '-start_date'), 2);
  assert.equal(utils.resourceSectionIndex(events, 'title'), -1);
  assert.equal(utils.resourceSectionIndex([{ is_resource: false }], 'start_date'), -1);
});

const categoryList = [{ id: 4, name: 'rekolekcje' }, { id: 7, name: 'koncerty' }];
const dimensions = [{
  field: 'event_types', label: 'Rodzaj',
  values: categoryList.map(item => ({ ...item, slug: item.name, event_count: 2 })),
}];

test('classification is fetched immediately when server rendering supplied an empty fallback', async () => {
  const { QueryClient, QueryObserver } = require('@tanstack/react-query');
  for (const cachedEmpty of [false, true]) {
    const view = searchView();
    const client = new QueryClient();
    if (cachedEmpty) client.setQueryData(['classification'], []);
    let calls = 0;
    const observer = new QueryObserver(client, {
      ...view.classificationOptions, retry: false,
      queryFn: async () => { calls++; return view.classificationOptions.queryFn(); },
    });
    const unsubscribe = observer.subscribe(() => {});
    try {
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(calls, 1, `classification fetch with cachedEmpty=${cachedEmpty}`);
      assert.deepEqual(observer.getCurrentResult().data, dimensions);
      assert.equal(observer.getCurrentResult().data[0].values.length, 2);
    } finally {
      unsubscribe();
      client.clear();
    }
  }
});

test('valid server classification remains visible without an unnecessary initial request', async () => {
  const { QueryClient, QueryObserver } = require('@tanstack/react-query');
  const view = searchView('', { initialClassification: dimensions });
  const client = new QueryClient();
  let calls = 0;
  const observer = new QueryObserver(client, {
    ...view.classificationOptions, queryFn: async () => { calls++; return view.classificationOptions.queryFn(); },
  });
  const unsubscribe = observer.subscribe(() => {});
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls, 0);
    view.click('Więcej filtrów');
    assert.ok(view.html.includes('rekolekcje'));
    assert.ok(view.html.includes('koncerty'));
  } finally {
    unsubscribe();
    client.clear();
  }
});

test('classification loading and failures are explained and a failed request can be retried', () => {
  const loading = searchView('', {}, { isFetching: true });
  loading.click('Więcej filtrów');
  assert.ok(loading.html.includes('Ładowanie listy wartości'));
  let retries = 0;
  const failure = searchView('categories=4', {}, { isError: true, refetch: () => { retries++; } });
  failure.click('Więcej filtrów');
  assert.ok(failure.html.includes('Nie udało się pobrać listy wartości'));
  failure.click('Spróbuj ponownie');
  assert.equal(retries, 1);
  assert.equal(failure.options.queryKey[1].categories[0], 4);
});

test('event types can be selected, preserved on refresh and deselected independently of region and legacy categories', () => {
  const view = searchView('region=Pomorskie&categories=7', { initialClassification: dimensions });
  view.click('Więcej filtrów');
  view.click('rekolekcje');
  assert.equal(view.options.queryKey[1].event_types[0], 'rekolekcje');
  const url = new URL(view.url, 'https://example.com');
  assert.equal(url.searchParams.get('rodzaj'), 'rekolekcje');
  assert.equal(url.searchParams.get('categories'), '7');
  const refreshed = searchView(url.search.slice(1), { initialClassification: dimensions });
  refreshed.click('Więcej filtrów');
  assert.ok(refreshed.html.includes('aria-pressed="true"'));
  assert.equal(refreshed.options.queryKey[1].event_types[0], 'rekolekcje');
  refreshed.click('rekolekcje');
  assert.equal(refreshed.options.queryKey[1].event_types, undefined);
  assert.equal(refreshed.options.queryKey[1].categories[0], 7);
  assert.equal(new URL(refreshed.url, 'https://example.com').searchParams.has('rodzaj'), false);
  assert.equal(refreshed.options.queryKey[1].region, 'Pomorskie');
});

test('city submit applies the current text immediately and drops the former city, page and nationwide flag', () => {
  const view = searchView('city=Kraków&page=3&nationwide=true&region=Pomorskie', {}, {}, {
    '': ['Kraków'], 'gdańsk': ['Gdańsk Oliwa', 'Gdańsk'], 'Sopo': ['Sopot'],
  });
  view.editCity('  gdańsk ');
  assert.equal(view.options.enabled, false);
  assert.equal(view.options.queryKey[1].city, undefined);
  assert.equal(new URL(view.url, 'https://example.com').searchParams.has('city'), false);
  view.submit();
  assert.equal(view.options.queryKey[1].city, 'Gdańsk');
  assert.equal(view.options.queryKey[1].page, 1);
  assert.equal(view.options.queryKey[1].region, 'Pomorskie');
  assert.equal(view.options.queryKey[1].include_nationwide, undefined);
  assert.equal(new URL(view.url, 'https://example.com').searchParams.get('city'), 'Gdańsk');
  view.editCity('Sopo');
  view.submit();
  assert.equal(view.options.queryKey[1].city, 'Sopot');
  view.editCity('');
  assert.equal(view.options.queryKey[1].city, undefined);
  assert.equal(view.options.enabled, true);
});

test('ambiguous and missing cities require a choice or correction and clear removes a draft', () => {
  const view = searchView('', {}, {}, { Nowa: ['Nowa Sól', 'Nowa Ruda'] });
  view.editCity('Nowa');
  view.submit();
  assert.equal(view.options.enabled, false);
  assert.ok(view.html.includes('Wybierz miasto z listy.'));
  view.click('Nowa Ruda');
  assert.equal(view.options.queryKey[1].city, 'Nowa Ruda');
  view.editCity('xyz');
  view.submit();
  assert.ok(view.html.includes('Nie znaleziono miasta'));
  assert.equal(view.options.enabled, false);
  view.click('Wyczyść filtry');
  assert.equal(view.options.enabled, true);
  assert.ok(!view.html.includes('xyz'));
});

test('filter toolbar exposes one sorting control and closes via the result count', () => {
  const view = searchView('city=Gdańsk');
  view.click('Więcej filtrów');
  assert.equal(view.html.match(/aria-label="Sortowanie"/g)?.length, 1);
  assert.ok(view.html.includes('aria-expanded="true"'));
  view.click('Pokaż wyniki (0)');
  assert.ok(!view.html.includes('id="event-filters"'));
  assert.equal(view.options.queryKey[1].city, 'Gdańsk');
});

test('cities without a name never crash the search when the full list arrives after submit', () => {
  const view = searchView('', {}, {}, {
    '': [null, '', '   ', 0, 'Kraków'],
    'Krak': [null, 'Kraków', ' Kraków ', ''],
    'Xyz': [null, ' '],
  });
  view.editCity('');
  view.editCity('Krak');
  view.submit();
  assert.equal(view.options.queryKey[1].city, 'Kraków');
  assert.equal(view.options.enabled, true);
  view.editCity('Xyz');
  view.submit();
  assert.ok(view.html.includes('Nie znaleziono miasta'));
  assert.equal(view.options.queryKey[1].city, undefined);
});

test('Widok wyników pozostawia datę, stronę i filtry. Nie zmienia zapytania do katalogu.', () => {
  const view = searchView('view=list&city=Warszawa&page=2');
  const before = view.options.queryKey;
  assert.match(view.html, /aria-label="Widok wyników"[^>]*><button[^>]*aria-pressed="true"/);
  view.click('Plakaty');
  assert.equal(new URL(view.url, 'https://example.com').searchParams.get('view'), 'grid');
  assert.deepEqual(view.options.queryKey, before);
  view.click('Lista');
  assert.equal(new URL(view.url, 'https://example.com').searchParams.get('view'), 'list');
  assert.deepEqual(view.options.queryKey, before);
});

test('Koszt udziału nie przypisuje wydarzeniom przez IK ceny zewnętrznej', () => {
  const { searchPrice, validView } = loader()('lib/searchView.ts');
  assert.equal(validView('list'), 'list');
  assert.equal(validView('grid'), 'grid');
  assert.equal(validView('other'), null);
  const price = (event_type, ticket_price) => searchPrice({ event_type, ticket_price });
  assert.equal(price('free', 15), 'Bezpłatne');
  assert.equal(price('voluntary'), 'Dobrowolna wpłata');
  assert.match(price('paid', '12.3'), /12,30\s+zł/);
  for (const amount of ['?', 0, null, -1, Infinity]) assert.equal(price('paid', amount), 'Płatne');
  assert.doesNotMatch(price('platform', 12), /zł/);
  assert.match(price('unknown'), /Brak informacji/);
});

test('Błąd SSR nie inicjalizuje wyszukiwarki zerową liczbą wyników', async () => {
  for (const response of [{ ok: false, status: 503 }, { ok: true, json: async () => { throw Error('JSON'); } }]) {
    const load = loader({ '@/lib/env': { getBackendUrl: () => 'https://backend.example' } }, {
      fetch: async () => response,
    });
    const Page = load('app/szukaj/page.tsx').default;
    const element = await Page({ searchParams: Promise.resolve({ ordering: '-views_count' }) });
    assert.equal(element.props.initialResults, null);
    const view = searchView('ordering=-views_count', { initialResults: null });
    assert.equal(view.options.initialData, undefined);
    assert.equal(view.options.queryKey[1].ordering, '-views_count');
    assert.match(view.html, /Najczęściej oglądane/);
  }
});
