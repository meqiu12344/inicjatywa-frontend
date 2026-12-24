const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const file = path.resolve(__dirname, '../src/app/wydarzenia/dodaj/eventSubmission.ts');
const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const model = {};
vm.runInNewContext(outputText, { exports: model });
const { defaultDonation, eventSubmission } = model;
const form = { ...defaultDonation, needs_poster: false, ai_poster_amount: 10 };

test('zgłoszenie jest domyślnie bezpłatne, także przy ustawionej stałej cenie projektu', () => {
  assert.equal(defaultDonation.make_donation, false);
  assert.equal(defaultDonation.donation_amount, 0);
  for (const trusted of [true, false]) {
    const action = eventSubmission(form, trusted);
    assert.equal(action.kind, 'free');
    assert.equal(action.amount, 0);
    assert.equal(action.label, trusted ? 'Opublikuj bez wpłaty' : 'Wyślij do sprawdzenia bez wpłaty');
  }
});

test('dobrowolne wsparcie wymaga wyboru kwoty, po rezygnacji wraca bezpłatna ścieżka', () => {
  const optedIn = { ...form, make_donation: true };
  assert.equal(eventSubmission(optedIn, false).kind, 'choose_donation');
  for (const amount of [10, 20, 50, 100]) {
    const donation = eventSubmission({ ...optedIn, donation_amount: amount }, false);
    assert.equal(donation.kind, 'donation');
    assert.equal(donation.amount, amount);
    assert.equal(donation.label, 'Przekaż darowiznę · ' + amount + ' zł');
    const reverted = eventSubmission({ ...form, donation_amount: amount }, false);
    assert.equal(reverted.kind, 'free');
    assert.equal(reverted.amount, 0);
  }
});

test('płatny projekt plakatu zastępuje darowiznę, także gdy organizator zmienił wybór w kroku 1', () => {
  for (const amount of [10, 15, 20, 30]) {
    for (const donation of [0, 100]) {
      const action = eventSubmission({
        make_donation: true, donation_amount: donation, needs_poster: true, ai_poster_amount: amount,
      }, true);
      assert.equal(action.kind, 'ai_poster');
      assert.equal(action.amount, amount);
      assert.equal(action.label, 'Zapłać ' + amount + ' zł za plakat');
    }
  }
});
