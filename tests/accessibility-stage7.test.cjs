const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const read = file => fs.readFileSync(file, 'utf8');
const colors = require('tailwindcss/resolveConfig')(
  require('tailwindcss/loadConfig')(require('node:path').resolve('tailwind.config.ts'))
).theme.colors;

function contrast(background) {
  const [name, shade] = background.split('-');
  const hex = colors[name][shade];
  const [r, g, b] = hex.match(/[\da-f]{2}/gi).map(pair => {
    const n = parseInt(pair, 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

test('Przyciski z białym tekstem mają kontrast 4,5 zarówno przed najechaniem, jak i po nim', () => {
  const css = read('src/app/globals.css');
  const navbar = read('src/components/layout/Navbar.tsx');
  const primary = css.match(/\.btn-primary\s*\{([^}]+)}/)[1];
  const outline = css.match(/\.btn-outline\s*\{([^}]+)}/)[1];
  const home = read('src/components/events/HomeSearch.tsx').match(/aria-label="Szukaj"[^]*?className="([^"]+)"/)[1];
  const footer = read('src/components/layout/Footer.tsx').match(/type="submit"[^]*?className="([^"]+)"/)[1];
  const cases = [primary, home, footer].flatMap(item =>
    [item.match(/\sbg-(primary-\d+)/)[1], item.match(/hover:bg-(primary-\d+)/)[1]]
  );
  cases.push(outline.match(/\stext-(primary-\d+)/)[1], outline.match(/hover:bg-(primary-\d+)/)[1]);
  for (const token of cases) assert.ok(contrast(token) >= 4.5, token + ': ' + contrast(token).toFixed(2));
  assert.match(navbar, /href="\/rejestracja\?redirect=\/wydarzenia\/dodaj" className="btn-primary"/);
});

function landmarks(file) {
  const tree = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const elements = [];
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (node.tagName.getText(tree) === 'main' || /\brole="main"/.test(node.getText(tree))) elements.push(node.getText(tree));
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return elements;
}

for (const file of ['bilety/skaner/page.tsx', 'bilety/skaner/[eventId]/page.tsx', 'organizatorzy/[slug]/OrganizerProfileClient.tsx']) {
  test(file + ' korzysta z jednego obszaru głównego niezależnie od stanu widoku', () => {
    assert.equal(landmarks('src/app/layout.tsx').length, 1);
    assert.deepEqual(landmarks('src/app/' + file), []);
  });
}
