const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { QueryClient, QueryObserver } = require('@tanstack/react-query');

function load(file, stubs, env = {}) {
  const name = path.join(__dirname, '../src', file);
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(name, 'utf8'), {
    fileName: name,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(code, { exports, require: key => stubs[key] ?? require(key), ...env }, { filename: name });
  return exports;
}

const keys = ['gold', 'promoted', 'latest', 'top10', 'category-sliders'];
const names = ['goldEvents', 'promotedEvents', 'latestEvents', 'top10Events', 'categorySliders'];

function setup() {
  const calls = [];
  const observed = {};
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const listeners = [];
  const get = key => async () => { calls.push(key); return []; };
  const nothing = () => null;
  const stubs = {
    'next/dynamic': { default: () => nothing }, 'next/link': { default: nothing },
    '@/lib/api/client': {}, '@/lib/classification': { searchHref: () => '/' },
    '@/components/events/HomeSearch': { HomeSearch: nothing },
    '@/lib/returnContext': { useRestoreListingScroll() {} },
    '@/components/events': { EventSlider: nothing, GoldBanner: nothing, CategoryGrid: nothing },
    '@/components/ads/AdBanner': { default: nothing },
    '@/components/ads/PopupAd': { default: nothing },
    '@/components/initiative/HomeDiscovery': { HomeDiscovery: nothing },
    './useAuth': { useAuth: () => ({}) },
    '@/hooks/useAuth': { useAuth: () => ({}) }, '@/stores/authStore': { useAuthStore: () => null },
    '@/lib/api/events': {
      eventsApi: {
        getGoldEvents: get('gold'), getPromotedEvents: get('promoted'), getLatestEvents: get('latest'),
        getTop10Events: get('top10'), getCategorySliders: get('category-sliders'),
      },
      classificationApi: { getDimensions: get('classification') },
    },
    '@tanstack/react-query': { useQuery(config) {
      const key = config.queryKey[1] ?? config.queryKey[0];
      if (!keys.includes(key) && key !== 'classification') return {};
      const observer = new QueryObserver(client, config);
      listeners.push(observer.subscribe(() => {}));
      observed[key] = observer;
      return observer.getCurrentResult();
    } },
  };
  stubs['@/hooks/useEvents'] = load('hooks/useEvents.ts', stubs);
  const Home = load('app/HomePageContent.tsx', stubs).default;
  const render = data => renderToStaticMarkup(React.createElement(Home, { data }));
  const close = () => { for (const unsubscribe of listeners) unsubscribe(); client.clear(); };
  return { calls, render, observed, close };
}

test('pięć aktualnych sekcji, również pustych, korzysta z danych serwera do czasu utraty świeżości', async () => {
  for (const items of [[], [{ id: 1, title: 'Wydarzenie', value_slug: 'wydarzenie', events: [] }]]) {
    const { calls, render, observed, close } = setup();
    try {
      render(Object.fromEntries([...names, 'classification'].map(k => [k, items])));
      assert.deepEqual(calls, []);
      for (const key of keys) {
        const observer = observed[key];
        assert.deepEqual(observer.getCurrentResult().data, items);
        assert.equal(observer.shouldFetchOnWindowFocus(), false);
        await observer.getCurrentQuery().invalidate();
        assert.equal(observer.shouldFetchOnWindowFocus(), true);
        await observer.refetch();
        assert.deepEqual(observer.getCurrentResult().data, []);
      }
      assert.deepEqual(calls, keys);
    } finally { close(); }
  }
});

test('503 oraz odpowiedź HTML z kodem 200 powodują odzyskanie tylko brakujących sekcji', async () => {
  const Page = load('app/page.tsx', {
    '@/lib/env': { getBackendUrl: () => 'https://test.invalid' },
    './HomePageContent': { default: () => null },
  }, { fetch: async url => {
    if (url.endsWith('gold/')) return new Response('', { status: 503 });
    if (url.endsWith('promoted/')) return new Response('<!DOCTYPE html>');
    if (url.endsWith('classification/')) return Response.json({ fields: [] });
    return Response.json([]);
  } }).default;
  const { calls, render, close } = setup();
  try {
    render((await Page()).props.data);
    assert.deepEqual(calls, ['gold', 'promoted']);
  } finally { close(); }
});

test('plakat spoza ekranu ma tekst alternatywny i wariant bez skryptów, bez wczesnego żądania', () => {
  const { EventPoster } = load('components/events/EventPoster.tsx', {
    'next/image': { default: ({ src, alt }) => React.createElement('img', { src, alt }) },
  });
  const html = renderToStaticMarkup(React.createElement(EventPoster, {
    src: '/plakat.jpg', alt: 'Plakat spotkania', sizes: '288px',
  }));
  assert.match(html, /<noscript>.*alt="Plakat spotkania".*<\/noscript>/);
  assert.doesNotMatch(html.replace(/<noscript>.*<\/noscript>/g, ''), /<img /);
});

test('miniatury Cloudinary zachowują proporcje i nie nadpisują prywatnych lub podpisanych adresów', () => {
  const { posterLoader } = load('components/events/EventPoster.tsx', { 'next/image': { default: () => null } });
  const src = 'https://res.cloudinary.com/demo/image/upload/v456/events/plakat.webp';
  const loader = posterLoader(src);
  for (const width of [256, 384, 640]) {
    assert.equal(loader({ src, width }), src.replace('/upload/', '/upload/w_' + width + ',c_limit,q_auto:good,f_auto/'));
  }
  for (const url of ['/media/plakat.jpg', 'https://api.inicjatywakatolicka.pl/media/plakat.jpg',
    src + '?signed=1', src.replace('/v456/', '/s--token--/v456/'), src.replace('/upload/', '/authenticated/'),
    src.replace('res.cloudinary.com', 'res.cloudinary.com.example.org')]) {
    assert.equal(posterLoader(url), undefined);
  }
});
