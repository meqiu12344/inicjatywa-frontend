// Real hooks in the isolated jsdom window of each scanner-page test.
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

module.exports = window => Object.fromEntries(['useScanFeedback', 'useScannerWakeLock'].map(name => {
  const fileName = 'src/lib/gate/' + name + '.ts';
  const code = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), {
    fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { window, document: window.document, navigator: window.navigator, exports, require });
  return ['@/lib/gate/' + name, exports];
}));
