const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/lib/promotionSelection.ts'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const context = { exports: {} };
vm.runInNewContext(code, context);
const { promotionLevel, promotionLogin, promotionSelection, withPromotionPlan } = context.exports;

const data = {
  is_promoted: false,
  plans: [
    { level: 'bronze', name: 'Bronze', price: 29, days: 7, available: true },
    { level: 'gold', name: 'Gold', price: 99, days: 30, available: false, unavailable_reason: 'Za krótki termin.' },
  ],
};

test('Only known plans survive the login redirect and the event picker', () => {
  for (const tier of ['bronze', 'silver', 'gold']) {
    const path = withPromotionPlan('/moje-wydarzenia', promotionLevel(tier));
    const login = new URL(promotionLogin(path), 'https://example.test');
    assert.equal(login.searchParams.get('redirect'), '/moje-wydarzenia?plan=' + tier);
    assert.equal(withPromotionPlan('/moje-wydarzenia/17/promuj', tier), '/moje-wydarzenia/17/promuj?plan=' + tier);
  }
  for (const invalid of [null, '', 'Gold', 'constructor', 'gold&level=bronze']) {
    assert.equal(withPromotionPlan('/moje-wydarzenia', promotionLevel(invalid)), '/moje-wydarzenia');
  }
});

test('Do not silently substitute another tier when the requested package is unavailable', () => {
  const { selected, options } = promotionSelection(data, 'gold');
  assert.equal(selected, undefined);
  assert.equal(options[1].reason, 'Za krótki termin.');
  assert.equal(promotionSelection(data, null).selected, undefined);
  assert.equal(promotionSelection(data, 'bronze').selected.price, 29);
});

test('Pending checkout takes precedence and allows only an available matching tier', () => {
  const pending = { ...data, pending_checkout: true, pending_level: 'bronze' };
  const plans = data.plans.map(plan => ({ ...plan, available: true }));
  const { options, selected } = promotionSelection({ ...pending, plans }, 'gold');
  assert.equal(selected.level, 'bronze');
  assert.equal(options[1].available, false);
  for (const pending_level of [null, 'gold']) {
    const blocked = promotionSelection({ ...pending, pending_level }, 'bronze');
    assert.equal(blocked.selected, undefined);
    assert.ok(blocked.options.every(plan => !plan.available));
  }
});

test('Upgrades use the quoted difference and duration, never the full price or availability', () => {
  const quote = { level: 'gold', name: 'Gold', price_difference: 70, new_days: 30, available: true };
  const active = { ...data, is_promoted: true, upgrade_options: [quote] };
  assert.equal(promotionSelection(active, 'bronze').selected, undefined);
  const { options, selected } = promotionSelection(active, 'gold');
  assert.equal(options.length, 1);
  assert.equal(selected.price, 70);
  assert.equal(selected.days, 30);
  assert.equal(promotionSelection({ ...active, upgrade_options: null }, 'gold').options.length, 0);
});

test('Older responses without availability still offer the plans returned by the API', () => {
  const legacy = { ...data, plans: [{ level: 'bronze', name: 'Bronze', price: 29, days: 7 }] };
  assert.equal(promotionSelection(legacy, 'bronze').selected.level, 'bronze');
});
