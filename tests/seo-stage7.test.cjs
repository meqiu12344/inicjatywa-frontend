const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const site = 'https://portal.example';
function load(file, fetch, testEnv = false) {
  const name = path.join(__dirname, '../src', file);
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(name, 'utf8'), {
    fileName: name, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const env = { getBackendUrl: () => 'https://api.example', getSiteUrl: () => site, IS_TEST_ENV: testEnv };
  vm.runInNewContext(code, { exports, URL, Response, AbortSignal, fetch,
    require: key => key === '@/lib/env' ? env : require(key) });
  return exports;
}

const { eventJsonLd, eventPath } = load('lib/eventSeo.ts');
const event = {
  status: 'public', visible: true, slug: 'koncert', title: 'Koncert', id: 21,
  description: '<p>Opis</p>', start_date: '2027-01-03T14:00:00+01:00',
  end_date: '2027-01-03T16:30:00+01:00', location_type: 'onsite',
  location: { city: 'Wien', address: 'Platz 1', country: 'AT' },
};
const ld = data => JSON.parse(eventJsonLd({ ...event, ...data }, site));

test('Event preserves the verified time, address and the same canonical route as XML', () => {
  const local = ld({ canonical_slug: '21' });
  assert.equal(local['@type'], 'Event');
  assert.equal(local.url, site + '/wydarzenia/21');
  assert.equal(local.location.address.addressCountry, 'AT');
  assert.equal(local.startDate, event.start_date);
  assert.equal(local.endDate, event.end_date);
  assert.equal(local.description, 'Opis');
  assert.equal(eventPath(event), '/wydarzenia/koncert');
  assert.equal(ld({ start_time_unknown: true }).startDate, '2027-01-03');
  assert.equal(ld({ end_time_unknown: true }).endDate, '2027-01-03');
});

test('A recurring event describes the next meeting and not the whole series', () => {
  const next = { start: '2027-06-01T10:00:00+02:00', end: '2027-06-01T12:00:00+02:00' };
  const recurring = ld({ recurrence: 'weekly', next_occurrence: next });
  assert.equal(recurring.startDate, next.start);
  assert.equal(recurring.endDate, next.end);
});

test('Online and hybrid event metadata do not disclose the access link', () => {
  const virtual = ld({ location_type: 'online', online_link: 'https://meeting.example/invite' });
  assert.equal(virtual.location['@type'], 'VirtualLocation');
  assert.equal(virtual.location.url, site + '/wydarzenia/koncert');
  assert.equal(ld({ location_type: 'hybrid' }).location.length, 2);
});

test('No made-up dates and no structured data for hidden events, permanent listings or drafts', () => {
  for (const fields of [{ visible: false }, { status: 'draft' }, { status: 'hidden' }, { is_permanent: true },
    { recurrence: 'weekly', next_occurrence: null }, { start_date: '' }, { start_date: '2027-02-31' },
    { start_date: '2027-02-24T11:00:00' }]) {
    assert.equal(eventJsonLd({ ...event, ...fields }, site), null);
  }
  const title = 'Wydarzenie </script><script>próba</script>';
  const safe = eventJsonLd({ ...event, title }, site);
  assert.ok(!safe.includes('<'));
  assert.equal(JSON.parse(safe).name, title);
});

test('Only production robots advertise the public sitemap', () => {
  assert.equal(load('app/robots.ts').default().sitemap, site + '/sitemap.xml');
  const blocked = load('app/robots.ts', null, true).default();
  assert.equal(blocked.rules.disallow, '/');
  assert.equal(blocked.sitemap, undefined);
});

const xml = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://portal.example/</loc></url></urlset>';
const response = body => new Response(body, { headers: { 'Content-Type': 'application/xml' } });
test('Sitemap forwards the verified XML of the configured API, without caching an old version', async () => {
  const route = load('app/sitemap.xml/route.ts', async (url, opts) => {
    assert.equal(url, 'https://api.example/sitemap.xml');
    assert.equal(opts.cache, 'no-store');
    assert.equal(opts.redirect, 'manual');
    return response(xml);
  });
  const result = await route.GET();
  assert.equal(result.status, 200);
  assert.equal(await result.text(), xml);
});

test('An unavailable, truncated, non-XML or cross-environment sitemap is not published as valid', async () => {
  for (const fetch of [() => response(xml.replace('portal.example', 'test.portal.example')),
    () => response(xml.slice(0, -10)), () => response('<html>brak</html>'),
    () => Response.redirect('https://other.example/sitemap.xml', 302),
    () => new Response('fail', {status: 503}), () => { throw Error('timeout'); }]) {
    const result = await load('app/sitemap.xml/route.ts', fetch).GET();
    assert.equal(result.status, 503);
    assert.equal(result.headers.get('cache-control'), 'no-store');
  }
});
