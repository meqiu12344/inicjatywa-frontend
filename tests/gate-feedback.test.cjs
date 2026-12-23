const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');
const React = require('react');
const { act } = React;

const file = 'src/lib/gate/useScanFeedback.ts';
const script = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

// Nie uruchamiaj prawdziwego dźwięku ani wibracji w czasie testów.
async function phone(t, options = {}) {
  const { window } = new JSDOM('<main/>', { url: 'https://example.invalid/', pretendToBeVisual: true });
  const { document, navigator } = window;
  Object.assign(globalThis, { document, window, IS_REACT_ACT_ENVIRONMENT: true });
  const root = require('react-dom/client').createRoot(document.querySelector('main'));
  const s = { contexts: [], sounds: [], vibrations: [] };
  if (!options.unsupported) {
    window.AudioContext = class {
      state = 'suspended';
      currentTime = 0;
      constructor() { s.contexts.push(this); }
      async resume() {
        if (options.block) throw new Error('denied');
        this.state = 'running';
        this.onstatechange?.();
      }
      async close() { this.state = 'closed'; }
      createOscillator() {
        return { frequency: {}, connect() {}, disconnect() {},
          start() { s.sounds.push(this.frequency.value); }, stop() {} };
      }
      createGain() {
        return { connect() {}, disconnect() {},
          gain: { setValueAtTime() {}, linearRampToValueAtTime() {} } };
      }
    };
    navigator.vibrate = value => {
      if (options.block) throw new Error('denied');
      s.vibrations.push(Array.isArray(value) ? [...value] : value);
      return true;
    };
  }
  if (options.storageBlocked) Object.defineProperty(window, 'localStorage', {
    get() { throw new Error('storage disabled'); },
  });
  if (options.muted) {
    window.localStorage.setItem('ik:scanner:sound', 'off');
    window.localStorage.setItem('ik:scanner:vibration', 'off');
  }
  const exports = {};
  vm.runInNewContext(script, { exports, document, navigator, window, require });
  function Scanner({ phase, active }) {
    s.controls = exports.useScanFeedback(active, phase);
    return null;
  }
  s.render = (phase, active = true) => act(async () => root.render(
    React.createElement(React.StrictMode, null, React.createElement(Scanner, { phase, active })),
  ));
  s.tap = () => act(async () => { window.dispatchEvent(new window.Event('pointerup')); });
  s.visible = value => act(async () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: !value });
    document.dispatchEvent(new window.Event('visibilitychange'));
  });
  s.storage = () => ({ ...window.localStorage });
  s.unmount = () => act(() => root.unmount());
  t.after(() => { s.unmount(); window.close(); });
  await s.render(options.phase || 'scanning', !options.pairing);
  return s;
}

test('gest przy parowaniu odblokowuje sygnały, każdy wynik jest sygnalizowany tylko raz', async t => {
  const p = await phone(t, { pairing: true });
  assert.equal(p.contexts.length, 0);
  await p.tap();
  assert.equal(p.controls.soundReady, true);
  await p.render('scanning');
  for (const phase of ['loading', 'document', 'document', 'loading', 'success', 'success',
    'scanning', 'loading', 'error', 'scanning', 'document', 'denied']) await p.render(phase);
  assert.deepEqual(p.sounds, [620, 940, 215, 620, 215]);
  assert.deepEqual(p.vibrations, [[65, 65, 65], 80, 300, [65, 65, 65], 300]);
  assert.equal(p.contexts.length, 1);
  assert.deepEqual(p.storage(), {});
});

test('brak gestu i odmowa odtwarzania nie powodują opóźnionego odtworzenia sygnału', async t => {
  const options = { block: true };
  const p = await phone(t, options);
  await p.render('success');
  await p.tap();
  await p.render('error');
  assert.equal(p.controls.soundReady, false);
  options.block = false;
  await act(async () => p.controls.activateSound());
  assert.equal(p.controls.soundReady, true);
  assert.deepEqual(p.sounds, []);
  await p.render('scanning');
  await p.render('success');
  assert.deepEqual(p.sounds, [940]);
  assert.deepEqual(p.vibrations, [80]);
});

test('wyciszenie dźwięku i wibracji jest niezależne, zapamiętuje wyłącznie preferencje', async t => {
  const p = await phone(t, { muted: true });
  await p.tap();
  await p.render('success');
  assert.equal(p.contexts.length, 0);
  assert.deepEqual(p.vibrations, []);
  await act(async () => p.controls.toggleSound());
  await p.render('error');
  await act(async () => p.controls.toggleSound());
  await act(async () => p.controls.toggleVibration());
  await p.render('success');
  assert.deepEqual(p.sounds, [215]);
  assert.deepEqual(p.vibrations, [80]);
  assert.deepEqual(p.storage(), { 'ik:scanner:sound': 'off', 'ik:scanner:vibration': 'on' });
  assert.equal(p.contexts[0].state, 'closed');
});

test('powrót do karty, odłączenie i ponowne otwarcie nie odtwarzają starych wyników', async t => {
  const p = await phone(t, { phase: 'success' });
  await p.tap();
  await p.visible(false);
  await p.render('error');
  await p.visible(true);
  await p.tap();
  await p.render('success', false);
  await p.render('success');
  assert.deepEqual(p.sounds, []);
  assert.deepEqual(p.vibrations, []);
  assert.ok(p.contexts.every(c => c.state === 'closed'));
  await p.tap();
  await p.render('document');
  p.unmount();
  assert.equal(p.contexts.at(-1).state, 'closed');
  assert.equal(p.vibrations.at(-1), 0);
  const count = p.contexts.length;
  await p.tap();
  assert.equal(p.contexts.length, count);
});

test('telefon bez Web Audio i wibracji nie zgłasza obsługi tych funkcji', async t => {
  const p = await phone(t, { unsupported: true });
  assert.equal(p.controls.soundSupported, false);
  assert.equal(p.controls.vibrationSupported, false);
  await p.tap();
  await p.render('document');
  await p.render('denied');
  assert.equal(p.controls.soundReady, false);
});

test('zablokowana pamięć przeglądarki nie blokuje działania ani zmiany ustawień', async t => {
  const p = await phone(t, { storageBlocked: true });
  await p.tap();
  await p.render('success');
  await act(async () => p.controls.toggleVibration());
  await p.render('denied');
  assert.deepEqual(p.sounds, [940, 215]);
  assert.deepEqual(p.vibrations, [80, 0]);
});
