const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function transpile(file) {
  return ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
}

const envCode = transpile('lib/env.ts');
const salesCode = transpile('lib/ticketSales.ts');
const guideCode = transpile('app/bilety/organizator/centrum/guide.ts');

function loadGuide(testMode, origin, live = false) {
  const site = 'https://' + (testMode ? 'test.' : '') + 'inicjatywakatolicka.pl';
  const env = {
    NEXT_PUBLIC_APP_ENV: testMode ? 'test' : 'production',
    NEXT_PUBLIC_SITE_URL: site,
    NEXT_PUBLIC_API_BASE_URL: 'https://' + (testMode ? 'api-test.' : 'api.') + 'inicjatywakatolicka.pl',
    NEXT_PUBLIC_TICKET_SALES_ENABLED: String(testMode),
    NEXT_PUBLIC_TICKET_SALES_LIVE_ENABLED: String(live),
  };
  const settings = {}, sales = {}, guide = {};
  vm.runInNewContext(envCode, { exports: settings, process: { env } });
  vm.runInNewContext(salesCode, {
    exports: sales, URL, process: { env }, window: { location: { origin: origin ?? site } },
    require(id) { assert.equal(id, '@/lib/env'); return settings; },
  });
  // No network, navigation or mail API is available to the guide builder.
  vm.runInNewContext(guideCode, {
    exports: guide, require(id) { assert.equal(id, '@/lib/ticketSales'); return sales; },
  });
  return guide.buildGuide;
}

const production = loadGuide(false);
const sandbox = loadGuide(true);
const ready = {
  connected: true, is_ready: true, details_submitted: true, charges_enabled: true, payouts_enabled: true,
};

function data(event = {}, account = {}) {
  return {
    email_verified: true, organizer_approved: true, stripe_available: true, payout_account: ready,
    checkout_mode: 'stripe_test', connect_mode: 'stripe_test',
    event: {
      id: 41, platform: true, published: true, single_date: true, in_time: true, has_signups: false,
      can_configure_tickets: true, ticket_types: 2, visible_types: 2, available: 9, seller_approved: true,
      checkout_mode: 'stripe_test', checkout_enabled: true, checkout_message: '', ...event,
    },
    ...account,
  };
}

test('zamknięta produkcja nie udostępnia konfiguracji Stripe ani puli', () => {
  const closed = data({
    can_configure_tickets: false, checkout_enabled: false, checkout_mode: 'disabled', available: 0,
    seller_approved: false, ticket_types: 0, visible_types: 0,
  }, { checkout_mode: 'disabled', connect_mode: 'disabled', stripe_available: false, payout_account: null });
  const result = production(closed);
  assert.equal(result.enabled, false);
  for (const index of [1, 3, 4]) {
    assert.equal(result.steps[index].state, 'locked');
    assert.equal(result.steps[index].action, undefined);
  }
  const empty = production({ ...closed, event: null });
  assert.equal(empty.next.action.href, '/wydarzenia/dodaj');
  assert.doesNotMatch(empty.next.detail, /Bilety przez naszą platformę/);
});

test('po zamknięciu sprzedaży organizator ma wgląd w rozliczenia bez edycji puli', () => {
  const closed = data({ can_configure_tickets: false, checkout_enabled: false, checkout_mode: 'disabled' },
    { checkout_mode: 'disabled', connect_mode: 'disabled', stripe_available: false });
  const result = production(closed);
  assert.equal(result.enabled, false);
  assert.equal(result.steps[1].state, 'locked');
  assert.equal(result.steps[1].action.href, '/bilety/organizator/wyplaty?event=41');
  assert.equal(result.steps[3].action, undefined);
  assert.equal(production({ ...closed, organizer_approved: false }).steps[1].action, undefined);
  assert.equal(loadGuide(false, 'https://other.invalid')(closed).steps[1].action, undefined);
});

test('pilotaż udostępnia tylko zaproszonemu organizatorowi ustawienia, nigdy zakupu', () => {
  const pilot = data({ checkout_mode: 'disabled', checkout_enabled: false, available: 0 },
    { checkout_mode: 'disabled', connect_mode: 'stripe_live' });
  const result = production(pilot);
  assert.equal(result.count, 5);
  assert.equal(result.enabled, false);
  assert.equal(result.steps[1].action.href, '/bilety/organizator/wyplaty?event=41');
  assert.equal(result.steps[3].action.href, '/bilety/organizator/zarzadzaj/41');
  const other = production({ ...pilot, event: { ...pilot.event, can_configure_tickets: false } });
  assert.equal(other.steps[3].action, undefined);
  assert.equal(other.enabled, false);
});

test('Stripe LIVE pozwala przygotować wydarzenie i pulę przed zgodą na zakup', () => {
  const live = loadGuide(false, undefined, true);
  const setup = { checkout_mode: 'disabled', connect_mode: 'stripe_live' };
  const draft = { checkout_mode: 'disabled', checkout_enabled: false, seller_approved: false };
  const account = live(data({ ...draft, platform: false, stripe_required: true }, { ...setup, payout_account: null }));
  assert.equal(account.next.action.href, '/bilety/organizator/wyplaty?event=41');
  assert.equal(account.steps[2].action, undefined);
  assert.equal(account.enabled, false);
  const event = live(data({ ...draft, platform: false }, setup));
  assert.equal(event.next.action.href, '/moje-wydarzenia/41/edytuj');
  const pool = live(data({ ...draft, visible_types: 0 }, setup));
  assert.equal(pool.next.action.href, '/bilety/organizator/zarzadzaj/41');
  assert.equal(pool.enabled, false);
  const offer = live(data(draft, setup));
  assert.equal(offer.steps[1].state, 'done');
  assert.equal(offer.next.state, 'waiting');
  assert.match(offer.next.action.href, /^mailto:/);
  assert.doesNotMatch(offer.steps.map(s => s.detail).join(' '), /pilotaż|zaproszenie/i);
  assert.equal(offer.enabled, false);
  assert.equal(live(data({ ...draft, can_configure_tickets: false }, setup)).steps[3].action, undefined);
  assert.equal(loadGuide(false, 'https://other.invalid', true)(data(draft, setup)).steps[3].action, undefined);
});

test('gotowość LIVE zależy również od zatwierdzenia oferty i bieżącej dostępności', () => {
  const live = loadGuide(false, undefined, true);
  const account = { checkout_mode: 'stripe_live', connect_mode: 'stripe_live' };
  const event = { checkout_mode: 'stripe_live' };
  assert.equal(live(data(event, account)).enabled, true);
  for (const patch of [{ checkout_enabled: false }, { checkout_mode: 'disabled' }, { seller_approved: false },
    { checkout_message: 'Niedostępne' }, { available: 0 }, { published: false }, { stripe_required: true }]) {
    assert.equal(live(data({ ...event, ...patch }, account)).enabled, false);
  }
});

test('gotowy Stripe TEST wymaga pięciu kroków, dostępności i jawnej zgody katalogu', () => {
  const result = sandbox(data());
  assert.equal(result.enabled, true);
  assert.equal(result.count, 5);
  assert.equal(result.next, undefined);
  for (const event of [{ available: 0 }, { checkout_enabled: false }, { checkout_message: 'Zamknięte' },
    { single_date: false }, { in_time: false }, { published: false }, { platform: false }]) {
    assert.equal(sandbox(data(event)).enabled, false);
  }
});

test('brak, niepełne dane i oczekiwanie na Stripe mają różne podpowiedzi', () => {
  for (const [payout_account, state, hint] of [
    [null, 'todo', /Połącz konto Stripe/],
    [{ connected: true, is_ready: false, details_submitted: false }, 'todo', /Kontynuuj w Stripe/],
    [{ connected: true, is_ready: false, details_submitted: true }, 'waiting', /Odśwież status/],
  ]) {
    const result = sandbox(data({ seller_approved: false }, { payout_account }));
    assert.equal(result.enabled, false);
    assert.equal(result.next.state, state);
    assert.match(result.next.detail, hint);
    assert.equal(result.steps[4].state, 'locked');
  }
});

test('niespójne lub nieaktywne konto nie udostępnia dodawania biletów nawet przy starej zgodzie', () => {
  for (const field of Object.keys(ready)) {
    const result = sandbox(data({}, { payout_account: { ...ready, [field]: false } }));
    assert.equal(result.enabled, false);
    assert.equal(result.steps[3].action, undefined);
    assert.notEqual(result.steps[1].state, 'done');
    assert.equal(result.next.action.href, '/bilety/organizator/wyplaty?event=41');
  }
  const blocked = sandbox(data({stripe_required: true}));
  assert.equal(blocked.enabled, false);
  assert.equal(blocked.steps[3].state, 'locked');
  const pending = sandbox(data({platform: false, stripe_required: true}, {payout_account: {...ready, is_ready:false}}));
  assert.equal(pending.steps[2].action, undefined);
  assert.equal(pending.next.action.href, '/bilety/organizator/wyplaty?event=41');
  assert.doesNotMatch(sandbox({...data({}, { payout_account:null }),event:null}).steps[2].detail, /wybierz.*platformę/);
});

test('konto personelu bez zatwierdzenia lub bez weryfikacji e-mail nie daje dostępu do konfiguracji', () => {
  for (const [account, href] of [
    [{ is_staff: true, organizer_approved: false }, '/zostan-organizatorem'],
    [{ email_verified: false }, '/profil'],
  ]) {
    const result = sandbox(data({}, account));
    assert.equal(result.enabled, false);
    assert.equal(result.next.action.href, href);
    assert.equal(result.steps[1].state, 'locked');
    assert.equal(result.steps[3].action, undefined);
  }
});

test('zmiana rodzaju wydarzenia zależy od uprawnień i istniejących zapisów', () => {
  const other = { platform: false, seller_approved: false, checkout_enabled: false };
  assert.equal(sandbox(data(other)).next.action.href, '/moje-wydarzenia/41/edytuj');
  assert.equal(sandbox(data({ ...other, can_configure_tickets: false })).steps[2].state, 'locked');
  const signedUp = sandbox(data({ ...other, has_signups: true }));
  assert.equal(signedUp.steps[2].state, 'waiting');
  assert.equal(signedUp.steps[3].action, undefined);
  assert.match(signedUp.next.action.href, /^mailto:/);
});

test('akceptacja sprzedawcy oferuje wyłącznie link z numerem wydarzenia, bez automatycznej wysyłki', () => {
  const result = sandbox(data({ seller_approved: false, checkout_enabled: false }));
  assert.equal(result.enabled, false);
  assert.equal(result.count, 4);
  const draft = new URL(result.next.action.href);
  assert.equal(draft.protocol, 'mailto:');
  assert.equal(draft.pathname, 'media@inicjatywakatolicka.pl');
  assert.deepEqual([...draft.searchParams.keys()], ['subject']);
  assert.match(draft.searchParams.get('subject'), /sprzedawcy.*41/);
});

test('ukryte pule i wydarzenie oczekujące na zatwierdzenie nie są gotowe', () => {
  const hidden = sandbox(data({ visible_types: 0 }));
  assert.equal(hidden.enabled, false);
  assert.equal(hidden.steps[3].state, 'todo');
  assert.match(hidden.steps[3].detail, /ukryte/);
  const pending = sandbox(data({ published: false }), true);
  assert.equal(pending.steps[2].state, 'waiting');
  assert.equal(pending.enabled, false);
});

test('niespójne tryby i obca domena nie pozwalają ogłosić sprzedaży', () => {
  assert.equal(production(data()).enabled, false);
  assert.equal(loadGuide(true, 'https://other.invalid')(data()).enabled, false);
  for (const account of [{ connect_mode: 'stripe_live' }, { checkout_mode: 'stripe_live' },
    { checkout_mode: 'disabled' }, { stripe_available: false }]) {
    assert.equal(sandbox(data({}, account)).enabled, false);
  }
  assert.equal(sandbox(data({ checkout_mode: 'simulation' })).enabled, false);
  assert.equal(sandbox(data({ checkout_mode: 'stripe_live' })).enabled, false);
});

test('wypłaty przenoszą wybór, bez wydarzenia link nie narzuca wyboru', () => {
  const account = { payout_account: null };
  assert.equal(sandbox(data({id: 42}, account)).steps[1].action.href, '/bilety/organizator/wyplaty?event=42');
  assert.equal(sandbox({ ...data({}, account), event: null }).steps[1].action.href, '/bilety/organizator/wyplaty');
});
