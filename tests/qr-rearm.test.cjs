const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const React = require('react');
const { act } = React;

const fileName = path.join(__dirname, '../src/components/QRScanner.tsx');
const script = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), {
  fileName, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;

async function reader(t) {
  const { window } = new JSDOM('<main></main>', { url: 'https://example.invalid/', pretendToBeVisual: true });
  const { document, navigator } = window;
  Object.assign(globalThis, { document, window, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = require('react-dom/client');
  const root = createRoot(document.querySelector('main'));
  const track = new window.EventTarget();
  const active = [], scans = [];
  let stopped = 0, tick = null, frame, mounted = true;
  track.stop = () => { stopped++; };
  navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }) };
  window.HTMLMediaElement.prototype.play = async () => {};
  window.HTMLCanvasElement.prototype.getContext = () => ({});
  const timer = { setTimeout(fn) { tick = fn; return 1; }, clearTimeout() { tick = null; } };
  const decoder = { FRAME_RATIO: .86, sampleWidths: [360, 256, 480, 224], readTicketFrame() {
    if (frame instanceof Error) throw frame;
    return frame;
  } };
  const exports = {};
  vm.runInNewContext(script, {
    document, navigator, window: timer, exports,
    require: name => name === '../lib/gate/qrReader' ? decoder : require(name),
  });
  const unmount = async () => {
    if (mounted) await act(() => root.unmount());
    mounted = false;
  };
  t.after(async () => { await unmount(); window.close(); });
  const render = (paused, ignore = false) => act(() => root.render(React.createElement(exports.default, {
    paused,
    onCameraActive: ready => active.push(ready),
    onScan: code => { if (ignore) return false; scans.push(code); },
  })));
  await render(false);
  const video = document.querySelector('video');
  Object.defineProperties(video, {
    videoWidth: { value: 1280 }, videoHeight: { value: 720 },
    readyState: { writable: true, value: 4 },
  });
  const feed = async (value, n = 1, frozen = false) => {
    frame = value;
    for (let i = 0; i < n; i++) {
      assert.ok(tick, 'camera loop should be running');
      if (!frozen) video.currentTime += .1;
      const callback = tick;
      tick = null;
      await act(() => callback());
    }
  };
  return {
    active, scans, video, render, feed, unmount,
    resume: async () => { await render(true); await render(false); },
    get running() { return tick !== null; },
    get stopped() { return stopped; },
  };
}

test('ten sam bilet w ramce nie wraca po pauzie, następny przechodzi od razu', async t => {
  const r = await reader(t);
  await r.feed('ticket-A');
  assert.equal(r.running, false);
  await r.resume();
  for (let i = 0; i < 4; i++) {
    await r.feed(null, 7);
    await r.feed(' ticket-A ');
  }
  assert.deepEqual(r.scans, ['ticket-A']);
  assert.match(document.body.textContent, /Odsuń zeskanowany bilet/);
  assert.doesNotMatch(document.body.textContent, /ticket-A/);
  assert.equal(window.localStorage.length + window.sessionStorage.length, 0);
  await r.feed('ticket-B');
  assert.deepEqual(r.scans, ['ticket-A', 'ticket-B']);
  assert.doesNotMatch(document.body.textContent, /Odsuń/);
});

test('brak obrazu, zatrzymana klatka i przerwa dekodera nie oznaczają odsunięcia biletu', async t => {
  const r = await reader(t);
  await r.feed('test');
  await r.resume();
  r.video.readyState = 1;
  await r.feed(null, 12);
  r.video.readyState = 4;
  await r.feed(null, 12, true);
  await r.feed(null, 5);
  await r.feed(new Error('obrót telefonu'));
  await r.feed(null, 5);
  await r.feed('test');
  assert.deepEqual(r.scans, ['test']);
  await r.feed(null, 8);
  assert.doesNotMatch(document.body.textContent, /Odsuń/);
  await r.feed('test');
  assert.deepEqual(r.scans, ['test', 'test']);
});

test('odrzucony callback nie zatrzymuje odczytu, awaria i wyjście zwalniają kamerę', async t => {
  const r = await reader(t);
  assert.equal(r.active.at(-1), true);
  await r.render(false, true);
  await r.feed('ignored');
  assert.ok(r.running);
  await r.render(false);
  await r.feed('ignored');
  assert.deepEqual(r.scans, ['ignored']);
  await r.resume();
  await r.feed(new Error('unavailable'), 3);
  assert.equal(r.active.at(-1), false);
  assert.equal(r.stopped, 1);
  assert.equal(r.running, false);
  await act(() => document.querySelector('button').click());
  assert.equal(r.active.at(-1), true);
  await r.unmount();
  assert.equal(r.active.at(-1), false);
  assert.equal(r.stopped, 2);
  assert.equal(r.running, false);
});
