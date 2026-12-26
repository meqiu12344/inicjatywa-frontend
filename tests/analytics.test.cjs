const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(source, globals = {}) {
  const filename = path.join(__dirname, '../src/lib', source);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, process: { env: {} }, ...globals }, { filename });
  return exports;
}

const commands = (window) => Array.from(window.dataLayer ?? [], (entry) => Array.from(entry));

function google(choice, env = {}, initial = {}) {
  const sources = new Map();
  const window = {
    ...initial,
    location: { hostname: 'inicjatywakatolicka.pl', pathname: '/szukaj', search: '', reload() {} },
    sessionStorage: { removeItem() {} },
  };
  const document = {
    cookie: '',
    getElementById: id => sources.get(id),
    createElement: () => ({}),
    head: { appendChild: node => sources.set(node.id, node.src) },
  };
  const analytics = load('analytics.ts', {
    process: { env: { NEXT_PUBLIC_APP_ENV: 'production', ...env } },
    require(name) {
      assert.equal(name, '@/lib/consent');
      return { readConsent: () => choice };
    },
    window, document,
  });
  return { window, sources, analytics, change: next => { choice = next; analytics.syncMarketingTags(); } };
}

test('brak decyzji i odmowa nie tworzą kolejki ani skryptów, również po kliknięciu reklamy', () => {
  for (const choice of [null, { analytics: false, marketing: false }]) {
    const { analytics, window, sources } = google(choice);
    analytics.syncMarketingTags();
    analytics.trackAdvertisement('advertisement_click', { id: '1', slotId: 'banner' });
    assert.equal(window.gtag, undefined);
    assert.equal(window.fbq, undefined);
    assert.equal(window.dataLayer, undefined);
    assert.equal(sources.size, 0);
  }
});

test('sama analityka uruchamia tylko GA4 i wysyła wyłącznie dozwolone parametry reklamy', () => {
  const { analytics, window, sources } = google({ analytics: true, marketing: false });
  analytics.syncMarketingTags();
  analytics.syncMarketingTags();
  analytics.trackAdvertisement('advertisement_click', {
    id: '42', slotId: 'ad-banner-1', campaignId: 'campaign-1', advertiserId: 'partner-1',
    advertiser_contact: 'private@example.com',
  });
  const calls = commands(window);
  assert.deepEqual(calls.map(c => c.slice(0, 2)), [
    ['consent', 'default'], ['consent', 'update'], ['js', calls[2][1]], ['config', 'G-Y2T7MLDZX1'],
    ['event', 'advertisement_click'],
  ]);
  assert.equal(calls[0][2].analytics_storage, 'denied');
  assert.equal(calls[1][2].analytics_storage, 'granted');
  assert.equal(calls[1][2].ad_storage, 'denied');
  assert.equal(window.fbq, undefined);
  assert.equal(sources.size, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[4][2])), {
    send_to: 'G-Y2T7MLDZX1', transport_type: 'beacon', ad_id: '42', ad_slot: 'ad-banner-1',
    ad_campaign_id: 'campaign-1', ad_advertiser_id: 'partner-1',
  });
});

test('sam marketing ładuje Ads i Meta, rozszerzenie o GA nie powiela konfiguracji', () => {
  const h = google({ analytics: false, marketing: true });
  h.analytics.syncMarketingTags();
  h.analytics.trackAdvertisement('advertisement_click', { id: '1', slotId: 'slot' });
  assert.match(h.sources.get('gtag-src'), /id=AW-/);
  assert.match(h.sources.get('meta-pixel'), /facebook\.net/);
  assert.deepEqual(commands(h.window).filter(c => c[0] === 'config').map(c => c[1]), ['AW-17728216196']);
  assert.equal(commands(h.window).filter(c => c[0] === 'event').length, 0);
  assert.equal(commands(h.window)[1][2].analytics_storage, 'denied');
  h.change({ analytics: true, marketing: true });
  h.analytics.syncMarketingTags();
  assert.equal(h.sources.size, 2);
  assert.deepEqual(commands(h.window).filter(c => c[0] === 'config').map(c => c[1]), ['AW-17728216196', 'G-Y2T7MLDZX1']);
  assert.equal(h.window.fbq.queue.length, 2);
});

test('cofnięcie blokuje kolejne zdarzenia i usuwa aktywny kontekst strony', () => {
  const h = google({ analytics: true, marketing: true });
  let reloads = 0;
  h.window.location.reload = () => { reloads++; };
  h.analytics.syncMarketingTags();
  h.change({ analytics: false, marketing: false });
  h.analytics.trackAdvertisement('advertisement_click', { id: '1', slotId: 'banner' });
  assert.equal(h.window['ga-disable-G-Y2T7MLDZX1'], true);
  assert.equal(h.window.fbq.queue.at(-1)[1], 'revoke');
  assert.equal(commands(h.window).filter(c => c[0] === 'event').length, 0);
  assert.equal(reloads, 1);
});

test('ustawienia środowiska nadpisują identyfikator, puste identyfikatory kampanii są pomijane', () => {
  const { window, analytics } = google({ analytics: true, marketing: false },
    { NEXT_PUBLIC_GA_MEASUREMENT_ID: 'G-TEST12345' }, { dataLayer: [['existing']] });
  analytics.syncMarketingTags();
  analytics.trackAdvertisement('advertisement_impression', { id: '1', slotId: 'ad-popup-entry' });
  assert.equal(window.dataLayer[0][0], 'existing');
  const payload = commands(window).at(-1)[2];
  assert.equal(payload.send_to, 'G-TEST12345');
  assert.equal('ad_campaign_id' in payload, false);
  assert.equal('ad_advertiser_id' in payload, false);
});

test('SSR, test i prywatne linki nigdy nie ładują narzędzi marketingowych', () => {
  const choices = { analytics: true, marketing: true };
  for (const pathname of ['/bilety/skaner/12', '/newsletter/zarzadzaj/test', '/resetuj-haslo']) {
    const h = google(choices);
    h.window.location.pathname = pathname;
    h.analytics.syncMarketingTags();
    assert.equal(h.sources.size, 0);
  }
  const demo = google(choices, { NEXT_PUBLIC_APP_ENV: 'test' });
  demo.analytics.syncMarketingTags();
  assert.equal(demo.sources.size, 0);
  const api = load('analytics.ts', { require: () => ({ readConsent: () => null }) });
  assert.doesNotThrow(() => { api.syncMarketingTags(); api.trackAdvertisement('advertisement_click', { id: '1', slotId: 'ad' }); });
});

test('public advertisement data preserves campaign, advertiser and slot IDs', async () => {
  const response = {
    id: 42, title: 'Creative', image: 'https://example.com/banner.png', alt_text: 'Partner banner',
    click_url: 'https://example.com', status: 'active', ad_slot: 'ad-banner-1',
    campaign_id: 'campaign-1', advertiser_id: 'partner-1', created_at: '', updated_at: '',
  };
  const { adsApi } = load('api/ads.ts', {
    require: () => ({ apiClient: { get: async (url) => {
      assert.match(url, /slot=ad-banner-1/);
      return { data: [response] };
    } } }),
  });
  const ad = await adsApi.getAdForSlot('ad-banner-1');
  assert.equal(ad.id, '42');
  assert.equal(ad.slotId, 'ad-banner-1');
  assert.equal(ad.campaignId, 'campaign-1');
  assert.equal(ad.advertiserId, 'partner-1');
  assert.equal(ad.altText, 'Partner banner');
});

test('editing an advertisement saves trimmed IDs and supports clearing them', async () => {
  let body;
  const { adsApi } = load('api/ads.ts', {
    FormData,
    require: () => ({ apiClient: { patch: async (_url, data) => {
      body = data;
      return { data: { id: 42, title: 'Creative', status: 'active' } };
    } } }),
  });
  await adsApi.updateAd('42', { campaignId: ' campaign-1 ', advertiserId: ' partner-1 ' });
  assert.equal(body.get('campaign_id'), 'campaign-1');
  assert.equal(body.get('advertiser_id'), 'partner-1');
  await adsApi.updateAd('42', { campaignId: '', advertiserId: '' });
  assert.equal(body.has('campaign_id'), true);
  assert.equal(body.get('campaign_id'), '');
  assert.equal(body.get('advertiser_id'), '');
});

function eventTarget(extra = {}) {
  const listeners = new Map();
  return {
    ...extra,
    addEventListener(name, callback) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(callback);
    },
    removeEventListener(name, callback) { listeners.get(name)?.delete(callback); },
    emit(name) { for (const callback of listeners.get(name) || []) callback(); },
    listenerCount() { return [...listeners.values()].reduce((sum, set) => sum + set.size, 0); },
  };
}

function visibilityHarness({ loaded = true, supported = true } = {}) {
  const image = eventTarget({ complete: loaded, naturalWidth: loaded ? 800 : 0 });
  const document = eventTarget({ visibilityState: 'visible' });
  const timers = new Map();
  let clock = 0;
  let nextId = 0;
  let observer;
  let impressions = 0;
  class Observer {
    constructor(callback) { this.callback = callback; this.disconnected = false; observer = this; }
    observe() {}
    disconnect() { this.disconnected = true; }
    emit(ratio) {
      if (!this.disconnected) this.callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);
    }
  }
  const { observeAdImpression } = load('ad-visibility.ts', {
    document,
    ...(supported ? { IntersectionObserver: Observer } : {}),
    setTimeout(callback, delay) { const id = ++nextId; timers.set(id, { callback, at: clock + delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  const cleanup = observeAdImpression(image, () => { impressions++; });
  return {
    image, document, cleanup, timers,
    get impressions() { return impressions; },
    emit(ratio) { observer?.emit(ratio); },
    advance(duration) {
      const until = clock + duration;
      while (true) {
        const pending = [...timers.entries()].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!pending) break;
        clock = pending[1].at;
        timers.delete(pending[0]);
        pending[1].callback();
      }
      clock = until;
    },
  };
}

test('a loaded image must be at least half visible for a full second, only once', () => {
  const h = visibilityHarness();
  h.emit(0.49); h.advance(2000);
  assert.equal(h.impressions, 0);
  h.emit(0.5); h.advance(999);
  assert.equal(h.impressions, 0);
  h.advance(1);
  assert.equal(h.impressions, 1);
  h.emit(0); h.emit(1); h.advance(2000);
  assert.equal(h.impressions, 1);
  assert.equal(h.image.listenerCount() + h.document.listenerCount(), 0);
});

test('scrolling out of view restarts the full one second interval', () => {
  const h = visibilityHarness();
  h.emit(1); h.advance(900); h.emit(0.2); h.advance(2000);
  assert.equal(h.impressions, 0);
  h.emit(0.8); h.advance(999);
  assert.equal(h.impressions, 0);
  h.advance(1);
  assert.equal(h.impressions, 1);
});

test('a hidden tab cancels the interval and cannot accrue impressions', () => {
  const h = visibilityHarness();
  h.emit(1); h.advance(900);
  h.document.visibilityState = 'hidden'; h.document.emit('visibilitychange'); h.advance(2000);
  assert.equal(h.impressions, 0);
  h.document.visibilityState = 'visible'; h.document.emit('visibilitychange'); h.advance(999);
  assert.equal(h.impressions, 0);
  h.advance(1);
  assert.equal(h.impressions, 1);
});

test('an unloaded or broken image never counts as an impression', () => {
  const h = visibilityHarness({ loaded: false });
  h.emit(1); h.advance(2000);
  assert.equal(h.impressions, 0);
  h.image.emit('error'); h.advance(2000);
  assert.equal(h.impressions, 0);
  h.image.naturalWidth = 800; h.image.emit('load'); h.advance(1000);
  assert.equal(h.impressions, 1);
});

test('unmounting or closing the popup removes pending timers and listeners', () => {
  const h = visibilityHarness();
  h.emit(1); h.advance(900); h.cleanup(); h.advance(2000);
  assert.equal(h.impressions, 0);
  assert.equal(h.timers.size, 0);
  assert.equal(h.image.listenerCount() + h.document.listenerCount(), 0);
});

test('browsers without IntersectionObserver do not count unverified impressions', () => {
  const h = visibilityHarness({ supported: false });
  h.advance(2000);
  assert.equal(h.impressions, 0);
  assert.doesNotThrow(h.cleanup);
});
