const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/lib/eventLocation.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const helpers = {};
new Function('exports', outputText)(helpers);
const { venueFields, venuePatch, selectedPoint } = helpers;

test('zmiana pinezki i korekta ulicy zachowują kraj i współrzędne po ponownym otwarciu', () => {
  const place = { country: 'AT', address: 'Testgasse 1', city: 'Wien', region: 'Wien',
    postal_code: '1010', latitude: 48.2, longitude: 16.3 };
  const moved = venuePatch({ ...venueFields(place), location_lat: 48.21, location_lng: 16.31 });
  assert.deepEqual(moved, { ...place, latitude: 48.21, longitude: 16.31 });
  const corrected = venuePatch({ ...venueFields(moved), location_address: 'Testgasse 2' });
  assert.deepEqual(corrected, { ...moved, address: 'Testgasse 2' });
  assert.deepEqual(venuePatch(venueFields(corrected)), corrected);
});

test('współrzędne wymagają pary, zero jest prawidłową wartością', () => {
  const fields = venueFields();
  assert.equal(venuePatch(fields).latitude, undefined);
  assert.equal(venuePatch({ ...fields, location_lat: 0, location_lng: 10 }).latitude, 0);
  assert.throws(() => venuePatch({ ...fields, location_lat: 0 }));
  assert.throws(() => venuePatch({ ...fields, location_lat: 91, location_lng: 10 }));
  assert.throws(() => venuePatch({ ...fields, location_country: '' }));
  assert.deepEqual(selectedPoint({ lat: '0', lon: '-16.5' }), { lat: 0, lng: -16.5 });
  assert.deepEqual(selectedPoint({ lat: '48.2', lon: '' }), { lat: null, lng: null });
});
