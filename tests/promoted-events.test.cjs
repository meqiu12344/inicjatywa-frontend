const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const stubs = {
  '@/lib/api/initiative': { useInitiativeState: () => ({}), useWatchToggle: () => ({}) },
  '@/lib/api/client': {},
  '@/stores/authStore': { useAuthStore: () => undefined, useHydration: () => true },
  'next/navigation': { useRouter: () => ({}) },
  'next/link': { default: 'a' },
  'next/image': { default: ({ src, alt, className }) => React.createElement('img', { src, alt, className }) },
  '@/components/events/TrackedEventLink': {
    TrackedEventLink: ({ event, ...props }) => React.createElement('a', { ...props, 'data-tracked': event.id }),
  },
};

function load(name) {
  if (stubs[name]) return stubs[name];
  if (!name.startsWith('@/')) return require(name);
  const base = path.join(__dirname, '../src', name.slice(2));
  const filename = fs.existsSync(base + '.tsx') ? base + '.tsx' : base + '.ts';
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2017 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: load, Date, Intl }, { filename });
  return exports;
}

const { EventSlider } = load('@/components/events/EventSlider');
const event = id => ({
  id, slug: `spotkanie-${id}`, title: `Spotkanie ${id}`, short_description: `Opis ${id}`,
  image_thumbnail: `/plakat-${id}.jpg`, start_date: '2027-05-10T18:00:00+02:00',
  location: { city: 'Kraków' }, event_type: 'paid', ticket_price: '29.90',
  is_promoted: true, promotion_level: 'bronze',
});
const render = (events, props = {}) => renderToStaticMarkup(React.createElement(EventSlider, {
  title: 'Promowane wydarzenia', variant: 'promoted', events, viewAllLink: '/szukaj?promoted=true', ...props,
}));

test('empty promotions are hidden and duplicates do not change the layout', () => {
  assert.equal(render([]), '');
  for (const count of [1, 2, 4]) {
    const events = Array.from({ length: count }, (_, i) => event(i + 1));
    assert.equal(render([...events, event(1)]), render(events));
  }
});

test('one or two promoted events show full details with one tracked link per card', () => {
  for (const events of [[event(1)], [event(1), event(2)]]) {
    const html = render(events);
    for (const item of events) {
      assert.ok(html.includes(`href="/wydarzenia/${item.slug}"`));
      assert.ok(html.includes(`src="${item.image_thumbnail}"`));
      assert.ok(html.includes(item.short_description));
    }
    for (const pattern of [/data-tracked=/g, /Zobacz wydarzenie/g, /Kraków/g, /10 maja 2027/g, /29,90\s*zł/g]) {
      assert.equal(html.match(pattern)?.length, events.length, String(pattern));
    }
  }
});

test('expanded promotions show one complete image per event, preferring the original', () => {
  const full = { ...event(1), image: '/original.jpg' };
  for (const events of [[full], [full, event(2)]]) {
    const html = render(events);
    const images = html.match(/<img [^>]+>/g) ?? [];
    assert.equal(images.length, events.length);
    assert.ok(images[0].includes('src="/original.jpg"'));
    if (events.length === 2) assert.ok(images[1].includes('src="/plakat-2.jpg"'));
    for (const img of images) {
      assert.match(img, /object-contain/);
      assert.doesNotMatch(img, /object-cover|blur-|scale-/);
    }
  }
});

test('a late UTC start and end on the same Polish day show the local time', () => {
  const html = render([{ ...event(1), start_date: '2027-05-09T22:30:00Z', end_date: '2027-05-10T01:00:00Z' }]);
  assert.match(html, /10 maja 2027 • 00:30/);
});

test('online events still display a location and entry type without poster, description or price', () => {
  const html = render([{ ...event(1), image_thumbnail: null, short_description: '', ticket_price: null,
    location: null, location_type: 'online' }]);
  assert.match(html, /Online/);
  assert.match(html, /Płatne/);
  assert.doesNotMatch(html, /Bezpłatne|0,00\s*zł|src="(?:null|undefined)"/);
});

test('only paid events show the supplied external ticket price', () => {
  for (const [event_type, label] of [['free', 'Bezpłatne'], ['platform', 'Płatne'], ['voluntary', 'Dobrowolna opłata']]) {
    const html = render([{ ...event(1), event_type }]);
    assert.ok(html.includes(label));
    assert.doesNotMatch(html, /29,90/);
  }
});

test('three or more promotions keep all cards compact and the carousel supports five or more', () => {
  for (const count of [3, 4, 5, 6]) {
    const html = render(Array.from({ length: count }, (_, i) => event(i + 1)));
    assert.equal(html.match(/data-tracked=/g)?.length, count);
    assert.doesNotMatch(html, /Opis \d/);
    assert.equal(html.includes('href="/szukaj?promoted=true"'), count >= 5);
    if (count >= 5) assert.match(html, /Przesuń w prawo/);
  }
});

test('other sliders do not expand when only one event is available', () => {
  const html = render([event(1)], { title: 'Najnowsze wydarzenia', variant: undefined });
  assert.match(html, /Najnowsze wydarzenia/);
  assert.match(html, /href="\/wydarzenia\/spotkanie-1"/);
  assert.doesNotMatch(html, /Opis 1|Zobacz wydarzenie/);
});

test('a regular event card keeps its watch button outside the tracked link', () => {
  const item = { ...event(1), status: 'public', is_permanent: true };
  const regular = event => render([event], { variant: 'default' });
  const html = regular(item);
  assert.match(html, /data-tracked="1".*?<\/a><button [^>]+data-watch-kind="event"[^>]+data-watch-key="1"/);
  assert.match(html, /aria-label="Obserwuj wydarzenie „Spotkanie 1”"/);
  assert.doesNotMatch(regular({ ...item, status: 'closed' }), /data-watch-kind/);
  assert.doesNotMatch(regular({ ...item, is_permanent: false, start_date: '2000-01-01T10:00:00Z' }), /data-watch-kind/);
});

test('cards and calendar agree on Warsaw dates across midnight and daylight saving time', () => {
  const { eventStamp } = load('@/lib/eventCalendar');
  for (const [value, day, time] of [
    ['2027-01-31T23:15:00Z', '2027-02-01', '00:15'],
    ['2027-06-30T22:30:00Z', '2027-07-01', '00:30'],
    ['2027-03-28T01:10:00Z', '2027-03-28', '03:10'],
    ['2027-05-01T10:00:00', '2027-05-01', '10:00'],
  ]) {
    assert.equal(eventStamp(value).day, day);
    assert.equal(eventStamp(value).time, time);
  }
  const html = render([{ ...event(1), start_date: '2027-06-30T22:30:00Z' }], { variant: 'default' });
  assert.ok(html.includes('1.07.2027'));
});
