// Render the real price list locally. Only the shell, navigation and authentication are simulated.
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
  vm.runInNewContext(outputText, { exports, require: name => imports[name] ?? require(name) });
  return exports;
}

const copy = load('components/events/promotionCopy.ts');
const offers = [['Bronze', 29, 7], ['Silver', 59, 14], ['Gold', 99, 30]];

function render(authenticated) {
  const { default: Page } = load('app/promocja/page.tsx', {
    '@/components/account/LightPage': {
      account: {}, light: {},
      LightPage: ({ title, description, actions, children }) =>
        React.createElement('main', {}, title, description, actions, children),
    },
    '@/components/events/promotionCopy': copy,
    '@/lib/promotionSelection': load('lib/promotionSelection.ts'),
    '@/hooks/useAuth': { useAuth: () => ({ isAuthenticated: authenticated }) },
    'next/link': { default: props => React.createElement('a', props) },
  });
  return renderToStaticMarkup(React.createElement(Page));
}

test('Cennik odróżnia zakup od przygotowania materiałów i nie obiecuje wyników bez pomiaru', () => {
  const html = render(true);
  assert.match(html, /Płatna promocja wydarzenia/);
  assert.match(html, /nie gwarantuje określonej liczby/);
  assert.doesNotMatch(html, /3x więcej|2x więcej|Najpopularniejszy|tysięcy katolików|natychmiast|automatycznie na adres e-mail/i);
  assert.match(html, /Wybierz najpierw pakiet albo wydarzenie/);
  assert.match(html, /href="\/moje-wydarzenia\/promocja"[^>]*>Materiały i QR/);
});

test('Cennik zachowuje ceny, czas trwania, wybór i powrót z logowania bez przejścia do płatności', () => {
  for (const authenticated of [true, false]) {
    const html = render(authenticated);
    const cards = [...html.matchAll(/<article\b[^>]*>(.*?)<\/article>/gs)];
    assert.equal(cards.length, offers.length);
    for (const [i, [name, price, days]] of offers.entries()) {
      const card = cards[i][1];
      assert.ok(card.includes('>' + name + '</h3>'));
      assert.ok(card.includes('>' + price + '</span> PLN'));
      assert.ok(card.includes(' ' + days + ' dni promocji'));
      const link = new URL(card.match(/<a [^>]*href="([^"]+)"/)[1], 'https://portal.invalid');
      const target = '/moje-wydarzenia' + '?plan=' + name.toLowerCase();
      assert.equal(link.origin, 'https://portal.invalid');
      if (authenticated) assert.equal(link.pathname + link.search, target);
      else {
        assert.equal(link.pathname, '/logowanie');
        assert.equal(link.searchParams.get('redirect'), target);
      }
    }
  }
});

test('Opisy starszych ofert nie gwarantują pierwszej pozycji ani miejsca w każdym newsletterze', () => {
  assert.match(copy.promotionFeature('Najwyższa pozycja w wynikach wyszukiwania'), /priorytet/);
  assert.match(copy.promotionFeature('Wyróżnienie w cotygodniowym newsletterze'), /do 3 nadchodzących/);
  assert.equal(copy.promotionFeature('Odznaka Bronze'), 'Odznaka Bronze');
});
