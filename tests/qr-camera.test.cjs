const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');
const { buildSync } = require('esbuild');

// In-memory fixture. React and the decoder are real. No server, camera permission
// or ticket service is needed to exercise the video -> canvas -> scan path.
function fixture() {
  const { outputFiles } = buildSync({
    bundle: true, write: false, platform: 'browser', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    stdin: {
      resolveDir: path.resolve(__dirname, '..'),
      loader: 'tsx',
      contents: `
        import { createRoot } from 'react-dom/client';
        import QRCode from 'qrcode';
        import QRScanner from './src/components/QRScanner';
        import { ticketQrUrl, drawTicketQr } from './src/lib/ticketQr';
        import { readTicketFrame, sampleWidths } from './src/lib/gate/qrReader';

        window.checkScales = async ticket => {
          const legacy = await QRCode.toCanvas(ticket, {width: 320, margin: 4});
          const wallet = new Image();
          wallet.src = await ticketQrUrl(ticket);
          await wallet.decode();
          const file = document.createElement('canvas');
          file.width = file.height = 300;
          drawTicketQr(file.getContext('2d'), ticket, 0, 0, 300);
          const frame = document.createElement('canvas');
          const input = frame.getContext('2d');
          const sample = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
          const misses = [];
          for (const [kind, image] of Object.entries({legacy, wallet, file})) {
            for (const size of [192, 207, 224, 240, 250, 256, 276, 280, 288, 300, 320, 345, 360, 384, 400, 414, 480, 576, 640]) {
              const edge = Math.ceil(size / 0.74);
              frame.width = frame.height = edge;
              Object.assign(frame, {readyState: 4, videoWidth: edge, videoHeight: edge});
              input.fillStyle = '#ddd';
              input.fillRect(0, 0, edge, edge);
              const pos = Math.floor((edge - size) / 2);
              input.drawImage(image, pos, pos, size, size);
              let code;
              for (let attempt = 0; attempt < sampleWidths.length && !code; attempt++) {
                code = readTicketFrame(sample, frame, attempt);
              }
              if (code !== ticket) misses.push({kind, size});
            }
          }
          return misses;
        };

        window.startCamera = async ({ width, height, size, ticket }) => {
          const camera = document.createElement('canvas');
          camera.width = width;
          camera.height = height;
          const ctx = camera.getContext('2d');
          const tracks = [], scans = [];
          Object.defineProperty(navigator, 'mediaDevices', {
            value: { getUserMedia: async () => {
              const stream = camera.captureStream(20);
              tracks.push(...stream.getVideoTracks());
              return stream;
            } },
          });
          // Read a previously generated bitmap, then a current wallet or download.
          let qr = await QRCode.toCanvas(ticket, { width: size, margin: 4 });
          let frames = 0;
          const timer = setInterval(() => {
            ctx.fillStyle = '#808080';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(qr, (width - size) / 2, (height - size) / 2, size, size);
            frames++;
          }, 50);

          const root = createRoot(document.querySelector('main'));
          function render(paused) {
            root.render(<QRScanner paused={paused} onScan={text => {
              scans.push(text);
              render(true);
            }} />);
          }
          window.camera = {
            tracks, scans,
            async present(next) {
              if (width === height) {
                drawTicketQr(qr.getContext('2d'), next, 0, 0, size);
              } else {
                const image = new Image(size, size);
                image.src = await ticketQrUrl(next);
                await image.decode();
                qr = image;
              }
              frames = 0;
            },
            get frames() { return frames; },
            pause: () => render(true),
            resume: () => render(false),
            unmount() { root.unmount(); clearInterval(timer); },
          };
          render(false);
        };
      `,
    },
  });
  return outputFiles[0].text;
}

test('QR camera reads different frame sizes, pauses between tickets and releases the stream', async t => {
  if (!fs.existsSync(chromium.executablePath())) return t.skip('Install Playwright Chromium to run the camera fixture');
  const bundle = fixture();
  const browser = await chromium.launch({ executablePath: chromium.executablePath(), headless: true });
  t.after(() => browser.close());

  await t.test('legacy bitmap, wallet and download across 19 sizes', async t => {
    const page = await browser.newPage({ offline: true });
    t.after(() => page.close());
    await page.addScriptTag({ content: bundle });
    const ticket = 'ik-fixture.' + 'p3LHs2QfeWoDoT9r6dGAwjY7zv'.repeat(8);
    assert.deepEqual(await page.evaluate(text => window.checkScales(text), ticket), []);
  });

  for (const [width, height, size] of [[720, 1280, 414], [1280, 720, 320], [480, 480, 280]]) {
    await t.test(`${width}x${height}, QR ${size}px`, async t => {
      const page = await browser.newPage({ offline: true });
      t.after(() => page.close());
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setContent('<style>main,video{width:320px;height:320px}video{object-fit:cover}</style><main></main>');
      await page.addScriptTag({ content: bundle });

      const ticket = 'ik-fixture.' + 'p3LHs2QfeWoDoT9r6dGAwjY7zv'.repeat(8);
      const next = ticket + '.2';
      await page.evaluate(options => window.startCamera(options), { width, height, size, ticket });
      await page.waitForFunction(() => window.camera.scans.length > 0, null, { timeout: 8000 });
      if (width === height) {
        await page.evaluate(() => window.camera.resume());
        await page.waitForFunction(() => document.body.textContent.includes('Odsuń zeskanowany bilet'), null, { timeout: 5000 });
        const start = await page.evaluate(() => window.camera.frames);
        await page.waitForFunction(n => window.camera.frames >= n + 24, start, { timeout: 5000 });
        assert.deepEqual(await page.evaluate(() => window.camera.scans), [ticket]);
        await page.evaluate(() => window.camera.pause());
      }
      await page.evaluate(value => window.camera.present(value), next);
      await page.waitForFunction(() => window.camera.frames >= 10, null, { timeout: 3000 });
      assert.deepEqual(await page.evaluate(() => window.camera.scans), [ticket]);

      await page.evaluate(() => window.camera.resume());
      await page.waitForFunction(() => window.camera.scans.length >= 2, null, { timeout: 8000 });
      assert.deepEqual(await page.evaluate(() => window.camera.scans), [ticket, next]);
      await page.evaluate(() => window.camera.unmount());
      await page.waitForFunction(() => window.camera.tracks.length > 0 &&
        window.camera.tracks.every(track => track.readyState === 'ended'), null, { timeout: 3000 });
      assert.deepEqual(errors, []);
    });
  }
});
