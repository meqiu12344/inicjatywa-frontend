const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, imports = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync('src/' + file, 'utf8'), {
    fileName: file, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, URL, require: name => imports[name] ?? require(name) });
  return exports;
}

const links = load('lib/eventRegistration.ts');
const imports = {
  '@/lib/eventRegistration': links,
  '@/lib/ticketSales': { MIN_NEW_TICKET_PRICE: 2 },
  '@/lib/utils/polish': load('lib/utils/polish.ts'),
  '@/app/bilety/TicketDocument': load('app/bilety/TicketDocument.tsx'),
  '@/lib/eventUtils': load('lib/eventUtils.ts'),
};
imports['@/components/events/RegistrationLinkField'] = load('components/events/RegistrationLinkField.tsx', imports);
const { eventIssues } = load('app/wydarzenia/dodaj/eventIssues.ts', imports);
const { TicketFeePreview } = load('app/bilety/organizator/TicketFeePreview.tsx', imports);
const now = new Date('2031-02-01T10:00');
const event = {
  title: 'Próba', description: '<p>Opis</p>', start_date: '2031-02-03', start_time: '',
  event_type: 'free', location_type: 'onsite', location_city: 'Kraków', is_limited: true,
};

function issues(changes, flags = {}) {
  return Array.from(eventIssues({ ...event, ...changes }, { classification: {}, ...flags }, now), item => item.field);
}

test('A direct jump to the summary identifies all missing fields in step order, including untouched steps', () => {
  assert.deepEqual(issues({}), []);
  assert.deepEqual(issues({
    title: '   ', description: '<p>&nbsp;</p>', start_date: '', recurrence: 'weekly',
    location_type: 'hybrid', location_city: '', location_postal_code: 'abc', is_limited: false,
  }, { missingPoster: true, classification: { event_types: 'Wybierz rodzaj.' }, polishAddress: true, missingDonation: true }), [
    'title', 'graphic', 'start_date', 'end_date', 'classification-event-event_types',
    'online_link', 'location_city', 'location_postal_code', 'participant_limit', 'description', 'donation',
  ]);
  assert.deepEqual(issues({ location_type: 'online', online_link: 'https://example.invalid', location_city: '' }), []);
  assert.deepEqual(issues({ start_date: '2031-02-01' }), []);
  assert.deepEqual(issues({ start_date: '2031-02-01', start_time: '09:59' }), ['start_date']);
  assert.deepEqual(issues({ start_time: '14:00', end_time: '13:00' }), ['end_time']);
  assert.deepEqual(issues({ start_time: '14:00', end_time: '13:00', is_permanent: true }), []);
});

test('Sign-up URL never replaces a missing description or ticket link, and its own paragraph can be removed or edited', () => {
  assert.deepEqual(issues({ registration_url: 'javascript:unsafe' }), ['registration-url']);
  const url = 'https://example.invalid/registration?a=1&b=2';
  assert.deepEqual(issues({ description: '', registration_url: url }), ['description']);
  assert.deepEqual(issues({ event_type: 'paid', registration_url: url }), ['ticket_url', 'available_from_date', 'available_to_date']);
  const body = event.description + '<p><a href="https://example.invalid">Inny link</a></p>';
  const before = links.withRegistration(body, url);
  const split = links.splitRegistration(before);
  assert.equal(split.url, url);
  assert.equal(split.description, body);
  assert.equal(links.withRegistration(split.description, ''), body);
  assert.equal(links.withRegistration(split.description, url), before);
  const sales = { event_type: 'paid', ticket_url: url, available_from_date: '2031-02-02',
    available_from_time: '10:00', available_to_date: '2031-02-03', available_to_time: '10:00' };
  assert.deepEqual(issues(sales), []);
  assert.deepEqual(issues({ ...sales, available_to_date: '2031-02-01' }), ['available_to_date']);
  assert.deepEqual(issues({ ...sales, available_from_time: '' }), ['available_from_time']);
});

test('Platform tickets need approval, valid amounts, quantity, order limit and any required discount document', () => {
  const ticket = { name: 'Normalny', price: 15.55, quantity: 20, max_per_order: 2 };
  const draft = { event_type: 'platform', ticket_types: [ticket] };
  assert.deepEqual(issues(draft), []);
  assert.deepEqual(issues(draft, { ticketAccessError: 'Stripe' }), ['ticket-access']);
  assert.deepEqual(issues({ ...draft, ticket_types: [] }), ['add-ticket']);
  assert.deepEqual(issues({ ...draft, ticket_types: [ticket, { price: 1.99, max_per_order: 51, required_document: '' }] }),
    ['name', 'price', 'quantity', 'max_per_order', 'required_document'].map(field => 'ticket_types.1.' + field));
  for (const price of [0, NaN, 12.345, 1000000]) {
    assert.deepEqual(issues({ ...draft, ticket_types: [{ ...ticket, price }] }), ['ticket_types.0.price']);
  }
});

test('Ticket previews show minimum commission and half-up per-ticket amounts in an accessible status', () => {
  for (const [price, fee, rest] of [['2', '0,50', '1,50'], ['15.55', '1,56', '13,99'], ['15.54', '1,55', '13,99']]) {
    const html = renderToStaticMarkup(React.createElement(TicketFeePreview, { price }));
    assert.match(html, /role="status"/);
    assert.ok(html.includes('Cena dla kupującego'));
    assert.ok(html.includes('Prowizja IK · ' + fee));
    assert.ok(html.includes('Dla organizatora przed opłatami Stripe · ' + rest));
  }
});
