const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { JSDOM } = require('jsdom');

const fileName = 'src/lib/gate/useScannerWakeLock.ts';
const code = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), {
  fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

async function scanner(t, { active = true, supported = true, hidden = false, blocked = false } = {}) {
  const { window } = new JSDOM('<main/>', { pretendToBeVisual: true, url: 'https://example.invalid/' });
  const { document, navigator } = window;
  Object.assign(globalThis, { document, window, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = require('react-dom/client');
  let visible = !hidden;
  Object.defineProperty(document, 'visibilityState', { get: () => visible ? 'visible' : 'hidden' });
  if (blocked) Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  const locks = [];
  const timers = new Map();
  let nextTimer = 0;
  window.setTimeout = fn => { timers.set(++nextTimer, fn); return nextTimer; };
  window.clearTimeout = id => timers.delete(id);
  const api = {
    locks, timers, calls: [],
    request() {
      const item = new window.EventTarget();
      item.released = false;
      item.release = async () => {
        item.released = true;
        item.dispatchEvent(new window.Event('release'));
      };
      locks.push(item);
      return item;
    },
    fire: name => React.act(async () => window.dispatchEvent(new window.Event(name))),
    visibility: value => React.act(async () => {
      visible = value;
      document.dispatchEvent(new window.Event('visibilitychange'));
    }),
    tick: () => React.act(async () => {
      const pending = Array.from(timers.values());
      timers.clear();
      for (const fn of pending) await fn();
    }),
  };
  if (supported) navigator.wakeLock = { request(type) { api.calls.push(type); return api.request(); } };
  const exports = {};
  vm.runInNewContext(code, { window, document, navigator, exports, require });
  function Scanner({ enabled }) {
    api.state = exports.useScannerWakeLock(enabled);
    return null;
  }
  const root = createRoot(document.querySelector('main'));
  api.render = (enabled, key = 'phone') => React.act(async () => root.render(React.createElement(Scanner, { enabled, key })));
  api.toggle = () => React.act(async () => api.state.toggle());
  t.after(() => { React.act(() => root.unmount()); window.close(); });
  await api.render(active);
  return api;
}

test('tylko aktywny, widoczny skaner utrzymuje ekran włączony', async t => {
  const app = await scanner(t, { active: false, hidden: true });
  await app.render(true);
  assert.equal(app.state.enabled, true);
  assert.equal(app.state.status, 'inactive');
  assert.equal(app.calls.length, 0);
  await app.visibility(true);
  await app.fire('pageshow');
  await app.fire('pointerup');
  assert.deepEqual(app.calls, ['screen']);
  assert.equal(app.state.status, 'active');
  await app.visibility(false);
  assert.equal(app.state.status, 'inactive');
  assert.ok(app.locks[0].released);
  await app.visibility(true);
  await app.fire('pagehide');
  assert.ok(app.locks[1].released);
  await app.fire('pointerup');
  assert.equal(app.calls.length, 2);
  await app.fire('pageshow');
  assert.equal(app.state.status, 'active');
  await app.render(false);
  assert.ok(app.locks[2].released);
  await app.fire('pageshow');
  assert.equal(app.calls.length, 3);
  assert.equal(app.timers.size, 0);
});

test('odłączenie przez system daje jedną automatyczną próbę, potem czeka na gest', async t => {
  const app = await scanner(t);
  await React.act(async () => app.locks[0].release());
  assert.equal(app.state.status, 'failed');
  assert.equal(app.timers.size, 1);
  await app.tick();
  assert.equal(app.state.status, 'active');
  await React.act(async () => app.locks[1].release());
  assert.equal(app.timers.size, 0);
  await app.fire('pointerup');
  assert.equal(app.calls.length, 3);
  assert.equal(app.state.status, 'active');
  await React.act(async () => app.locks[2].release());
  await app.toggle();
  assert.equal(app.timers.size, 0);
  assert.equal(app.state.status, 'inactive');
});

test('spóźniona zgoda po zmianie karty nie zastępuje nowej blokady', async t => {
  const app = await scanner(t, { active: false });
  const acquire = app.request;
  let finish;
  app.request = () => new Promise(resolve => { finish = resolve; });
  await app.render(true);
  await app.fire('pointerup');
  assert.equal(app.state.status, 'pending');
  assert.equal(app.calls.length, 1);
  await app.visibility(false);
  app.request = acquire;
  await app.visibility(true);
  await React.act(async () => finish(acquire()));
  assert.ok(app.locks[1].released);
  assert.equal(app.locks[0].released, false);
  assert.equal(app.state.status, 'active');
  await app.render(false, 'other');
  assert.ok(app.locks[0].released);
});

test('wyłączenie obowiązuje po ponownym otwarciu, bez chwilowej blokady ekranu', async t => {
  const app = await scanner(t);
  await app.toggle();
  await app.render(true, 'reopened');
  assert.equal(app.state.enabled, false);
  assert.equal(app.calls.length, 1);
  await app.toggle();
  assert.equal(app.state.enabled, true);
  assert.equal(app.state.status, 'active');
  assert.equal(app.calls.length, 2);
});

test('odmowa przeglądarki pozwala ponowić próbę, także bez pamięci lokalnej', async t => {
  const app = await scanner(t, { active: false, blocked: true });
  const acquire = app.request;
  app.request = () => Promise.reject(new Error('denied'));
  await app.render(true);
  assert.equal(app.state.status, 'failed');
  assert.equal(app.timers.size, 0);
  app.request = acquire;
  await app.fire('keydown');
  assert.equal(app.state.status, 'active');
  await app.toggle();
  assert.ok(app.locks[0].released);
});

test('brak obsługi blokady nie wymusza żadnych obejść', async t => {
  const app = await scanner(t, { supported: false });
  assert.equal(app.state.status, 'unsupported');
  await app.fire('pointerup');
  assert.equal(app.calls.length, 0);
});
