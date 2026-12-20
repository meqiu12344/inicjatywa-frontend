const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/app/moje-wydarzenia/promocja/content.ts'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
}).outputText;
const api = {};
vm.runInNewContext(code, { exports: api });

const link = 'https://inicjatywakatolicka.pl/wydarzenia/123';
const event = {
  title: '  Koncert    kolęd ',
  start_date: '2027-01-09T18:00:00',
  end_date: '2027-01-09T20:00:00',
  location: { city: 'Kraków', address: 'Rynek 2' },
  organizer_profile: { name: 'Chór parafialny' },
  meta_description: 'W programie tradycyjne kolędy i pastorałki.',
  event_type: 'free', status: 'public',
};
const prepare = changes => api.materialContent({ ...event, ...changes }, link);

test('Post and bulletin include the public event URL and Polish event details', () => {
  const materials = prepare({});
  assert.equal(materials.date, '9 stycznia 2027 · 18:00–20:00');
  assert.equal(materials.place, 'Kraków, Rynek 2');
  assert.equal(materials.organizer, 'Chór parafialny');
  for (const copy of [materials.invitation, materials.announcement]) {
    assert.ok(copy.includes('Koncert kolęd'));
    assert.ok(copy.includes(materials.date));
    assert.ok(copy.includes(materials.place));
    assert.ok(copy.includes(materials.organizer));
    assert.ok(copy.endsWith(link));
    assert.ok(copy.includes('Wstęp wolny.'));
  }
  assert.ok(materials.invitation.includes(event.meta_description));
  assert.ok(materials.announcement.length < materials.invitation.length);
});

test('Local times stay local and offsets are converted to Warsaw time with the correct day', () => {
  assert.equal(prepare({ start_date: '2027-06-30T22:15:00Z', end_date: null }).date, '1 lipca 2027 · 00:15');
  assert.equal(prepare({ start_date: '2027-01-09T17:00:00Z', end_time_unknown: true }).date, '9 stycznia 2027 · 18:00');
  assert.equal(prepare({ start_time_unknown: true }).date, '9 stycznia 2027');
  assert.equal(prepare({ end_date: '2027-01-11T23:59:00', end_time_unknown: true }).date, '9–11 stycznia 2027 · od 18:00');
  assert.equal(prepare({ is_permanent: true }).date, 'Wydarzenie stałe');
});

test('Series promote only the next meeting and do not invent the end or reuse an old date', () => {
  const series = { recurrence: 'weekly', next_occurrence: { start: '2027-03-05T16:00:00+01:00', end: '2027-03-05T23:59:00+01:00' } };
  assert.equal(prepare(series).date, '5 marca 2027 · 16:00');
  assert.equal(prepare({ ...series, next_occurrence: null }).date, 'Wydarzenie cykliczne');
});

test('Online and hybrid formats, nationwide and unknown places avoid misleading addresses', () => {
  assert.equal(prepare({ online_event: true }).place, 'Online');
  assert.equal(prepare({ location_type: 'broadcast' }).place, 'Transmisja online');
  assert.equal(prepare({ location_type: 'hybrid' }).place, 'Kraków, Rynek 2 i online');
  assert.equal(prepare({ location_type: 'nationwide' }).place, 'Cała Polska');
  assert.equal(prepare({ location: { city: 'Kraków', address: 'Nieznany' } }).place, 'Kraków');
  assert.equal(prepare({ location: null }).place, '');
});

test('Sold out or closed events never encourage registration or repeat misleading meta text', () => {
  for (const changes of [{ is_fully_booked: true }, { registration_full: true, is_fully_booked: false }, { status: 'closed' }]) {
    const copy = prepare({ ...changes, meta_description: 'Zapraszamy do zapisów!' });
    for (const text of [copy.announcement, copy.invitation]) {
      assert.doesNotMatch(text, /zapraszamy|zapisy|wstęp wolny/i);
      assert.match(text, /Brak wolnych miejsc|Wydarzenie zamknięte/);
    }
  }
});

test('Use confirmed capacity, not the viewer permission or raw registration count', () => {
  const full = prepare({ registration_full: true, is_fully_booked: false, meta_description: 'Zapisz się już teraz!' });
  assert.equal(full.fullyBooked, true);
  assert.doesNotMatch(full.invitation, /Zapisz się/);
  const reopened = prepare({ registration_full: false, can_register: false, participant_limit: 20, registrations_count: 21 });
  assert.equal(reopened.fullyBooked, false);
  assert.match(reopened.invitation, /Zapraszamy/);
  assert.doesNotMatch(reopened.announcement, /Brak wolnych miejsc/);
});

test('Copies exclude account details, HTML, external links, contact data and editorial credits', () => {
  const copy = prepare({
    user: { first_name: 'PRIVATE', username: 'secret' },
    description: '<a href="https://private.org">PRIVATE</a>',
    online_link: 'https://private.org/secret', ticket_url: 'https://private.org/secret',
    organizer_profile: { name: 'Redakcja', is_platform: true },
    organizer: 'PRIVATE@example.org',
    meta_description: 'Kontakt +48 555 555 555', event_type: 'unknown',
  });
  assert.equal(copy.organizer, '');
  assert.doesNotMatch(JSON.stringify(copy), /private|secret|redakcja|555|wstęp wolny/i);
  for (const meta_description of ['<i>tekst</i>', 'www.private.org', 'info@example.org', 'Urwany tekst...']) {
    assert.ok(!prepare({ meta_description }).invitation.includes(meta_description));
  }
});

test('Polish abbreviations and street names preserve names without revealing contact details', () => {
  const copy = prepare({ title: 'Spotkanie ks.Jana', location: { city: 'Toruń', address: 'al.Jana Pawła II 14' } });
  assert.equal(copy.title, 'Spotkanie ks. Jana');
  assert.equal(copy.place, 'Toruń, al. Jana Pawła II 14');
  assert.equal(prepare({ location: { city: 'Toruń', address: 'ul. Toruńska 2' } }).place, 'Toruń, ul. Toruńska 2');
  assert.equal(prepare({ location: { city: 'Toruń', address: 'ul. Toruńska 2, 87-100 TORUŃ' } }).place, 'ul. Toruńska 2, 87-100 TORUŃ');
  for (const unsafe of ['ks.Jana@private.pl', 'al.Jana.pl', 'https://al.Jana', 'ks.Jana 500.500.500', 'kontakt.pl']) {
    const filtered = prepare({ title: unsafe, location: { address: unsafe }, meta_description: unsafe });
    assert.equal(filtered.title, 'Wydarzenie');
    assert.equal(filtered.place, '');
    assert.ok(filtered.omitted.includes('adres'));
    assert.ok(!JSON.stringify(filtered).includes(unsafe));
  }
});

test('Synchronising copies only updates the generated schedule and keeps manual edits', () => {
  const from = prepare({});
  const changed = api.materialContent(event, link, { date: 'Niedziela o 19.00', place: 'Łódź, nowa sala' });
  for (const format of ['invitation', 'announcement']) {
    const original = 'Dopisek\n' + from[format] + '\nPoprzednie miejsce – ' + from.place;
    const updated = api.syncSchedule(format, original, from, changed);
    assert.equal(updated, 'Dopisek\n' + changed[format] + '\nPoprzednie miejsce – ' + from.place);
    assert.equal(api.syncSchedule(format, updated, from, changed), updated);
    assert.equal(api.syncSchedule(format, updated, changed, from), original);
    assert.equal(api.syncSchedule(format, from[format].replace(from.date, 'Mój termin'), from, changed), null);
    assert.equal(api.syncSchedule(format, original + '\n' + original, from, changed), null);
    assert.equal(api.syncSchedule(format, 'Własny tekst', from, changed), null);
  }
});
